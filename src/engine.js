'use strict';

const crypto = require('node:crypto');
const { CONFIG } = require('./config');
const { within } = require('./time');

function number(value, fallback = 0) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function round(value, digits = 4) { const factor = 10 ** digits; return Math.round(number(value) * factor) / factor; }

function createAccount(bootstrap = {}, config = CONFIG) {
  const positions = (bootstrap.positions || []).map(position => ({
    symbol: String(position.symbol).toUpperCase(),
    shares: Math.floor(number(position.shares)),
    averagePrice: number(position.averagePrice),
    lastPrice: number(position.lastPrice, position.averagePrice),
    strategy: position.strategy || 'SWING',
    openedAt: position.openedAt || bootstrap.asOf || new Date().toISOString(),
    seeded: true,
    addOnCount: number(position.addOnCount),
    partialTaken: Boolean(position.partialTaken),
    highestPrice: number(position.highestPrice, position.lastPrice || position.averagePrice)
  })).filter(position => config.universe.includes(position.symbol) && position.shares >= 1 && position.averagePrice > 0);
  const cash = number(bootstrap.cash);
  const positionsValue = positions.reduce((sum, position) => sum + position.shares * position.lastPrice, 0);
  const initialEquity = number(bootstrap.initialEquity, cash + positionsValue);
  if (initialEquity <= 0) throw new Error('Bootstrap account requires positive cash or positions');
  return {
    schemaVersion: 1,
    systemId: config.systemId,
    simulationOnly: true,
    initializedAt: bootstrap.asOf || new Date().toISOString(),
    initialEquity,
    cash,
    positions,
    orders: [],
    trades: [],
    daily: [],
    peakEquity: initialEquity,
    equity: initialEquity,
    realizedPnl: 0,
    lastProcessedFrame: null
  };
}

function positionValue(position) { return number(position.shares) * number(position.lastPrice, position.averagePrice); }

function markAccount(account, prices = {}) {
  for (const position of account.positions) {
    const price = number(prices[position.symbol], position.lastPrice || position.averagePrice);
    position.lastPrice = price;
    position.highestPrice = Math.max(number(position.highestPrice, position.averagePrice), price);
  }
  account.equity = round(account.cash + account.positions.reduce((sum, position) => sum + positionValue(position), 0), 2);
  account.peakEquity = Math.max(number(account.peakEquity, account.initialEquity), account.equity);
  return account.equity;
}

function strategyExposure(account, strategy) {
  return account.positions.filter(position => position.strategy === strategy).reduce((sum, position) => sum + positionValue(position), 0);
}

function leveragedExposure(account, config = CONFIG) {
  return account.positions.filter(position => config.leveragedSymbols.includes(position.symbol)).reduce((sum, position) => sum + positionValue(position), 0);
}

function recentReturn(account, days) {
  const rows = (account.daily || []).slice(-days);
  if (!rows.length) return 0;
  const baseline = number(rows[0].startEquity, account.initialEquity);
  return baseline ? account.equity / baseline - 1 : 0;
}

function riskState(account, config = CONFIG) {
  return {
    dailyStopped: recentReturn(account, 1) <= config.risk.dailyStopPct,
    weeklyStopped: recentReturn(account, 5) <= config.risk.weeklyStopPct,
    cashReserve: account.equity * config.risk.minCashPct,
    drawdown: account.peakEquity ? account.equity / account.peakEquity - 1 : 0
  };
}

function exitDecision(position, candidate, marketTime, config = CONFIG) {
  const price = number(candidate?.price, position.lastPrice);
  const pnlPct = position.averagePrice ? price / position.averagePrice - 1 : 0;
  if (position.strategy === 'DAY_TRADE') {
    if (pnlPct <= config.strategy.dayTradeStopPct) return { exit: true, reason: '當沖停損' };
    if (pnlPct >= config.strategy.dayTradeTargetPct) return { exit: true, reason: '當沖停利' };
    if (marketTime >= config.session.forceDayTradeExit) return { exit: true, reason: '15:50 ET強制平倉' };
  }
  if (position.strategy === 'SHORT_TERM') {
    if (pnlPct <= config.strategy.shortTermStopPct) return { exit: true, reason: '短線停損' };
    if (pnlPct >= config.strategy.shortTermTargetPct) return { exit: true, reason: '短線停利' };
    if (number(position.holdingDays) >= config.strategy.shortTermMaxDays) return { exit: true, reason: '短線持有期滿' };
  }
  if (position.strategy === 'SWING') {
    const atr14 = number(candidate?.metrics?.atr14);
    const atrStop = atr14 ? position.averagePrice - 2 * atr14 : position.averagePrice * (1 + config.strategy.swingMaxStopPct);
    const stop = Math.max(position.averagePrice * (1 + config.strategy.swingMaxStopPct), atrStop);
    if (price <= stop) return { exit: true, reason: '波段停損' };
    if (!position.partialTaken && pnlPct >= config.strategy.swingPartialTargetPct) return { exit: true, partial: true, reason: '波段獲利8%先賣一半' };
    const ma20 = number(candidate?.metrics?.ma20);
    if (position.partialTaken && (price <= position.highestPrice * (1 - config.strategy.swingTrailingPct) || (ma20 && price < ma20))) {
      return { exit: true, reason: '波段移動停利' };
    }
  }
  if (candidate && (candidate.grade === 'BLOCKED' || candidate.eventRiskBlocked)) return { exit: true, reason: '訊號阻擋或重大事件風險' };
  return { exit: false, reason: '' };
}

function entryBudget(account, candidate, config = CONFIG) {
  const risk = riskState(account, config);
  if (risk.dailyStopped || risk.weeklyStopped || candidate.grade !== 'A') return { budget: 0, reason: '風控停止或未達A級' };
  const position = account.positions.find(item => item.symbol === candidate.symbol);
  if (position) {
    const profitable = candidate.price >= position.averagePrice * (1 + config.strategy.addOnProfitPct);
    if (position.strategy !== 'SWING' || position.addOnCount >= 1 || !profitable || !candidate.metrics?.obv?.bullish) {
      return { budget: 0, reason: '已有持倉且不符合一次獲利加碼' };
    }
  }
  const equity = account.equity;
  const price = number(candidate.price);
  const reserveAvailable = Math.max(0, account.cash - risk.cashReserve);
  const perSymbolCap = config.leveragedSymbols.includes(candidate.symbol)
    ? config.risk.maxLeveragedSymbolPct
    : config.coreSymbols.includes(candidate.symbol) ? config.risk.maxCoreSymbolPct : config.risk.maxWatchSymbolPct;
  const currentValue = position ? positionValue(position) : 0;
  let capAvailable = Math.max(0, equity * perSymbolCap - currentValue);
  if (config.leveragedSymbols.includes(candidate.symbol)) {
    capAvailable = Math.min(capAvailable, Math.max(0, equity * config.risk.maxLeveragedTotalPct - leveragedExposure(account, config)));
  }
  if (candidate.strategy === 'DAY_TRADE') capAvailable = Math.min(capAvailable, Math.max(0, equity * config.risk.maxDayTradePct - strategyExposure(account, 'DAY_TRADE')));
  if (candidate.strategy === 'SHORT_TERM') capAvailable = Math.min(capAvailable, Math.max(0, equity * config.risk.maxShortTermPct - strategyExposure(account, 'SHORT_TERM')));
  const stopPct = candidate.strategy === 'DAY_TRADE' ? Math.abs(config.strategy.dayTradeStopPct)
    : candidate.strategy === 'SHORT_TERM' ? Math.abs(config.strategy.shortTermStopPct)
      : Math.min(Math.abs(config.strategy.swingMaxStopPct), Math.max(0.01, 2 * number(candidate.metrics?.atr14) / price));
  const riskBudget = stopPct ? equity * config.risk.maxTradeRiskPct / stopPct : 0;
  const budget = Math.max(0, Math.min(reserveAvailable, capAvailable, riskBudget));
  return { budget, reason: budget >= price ? '' : '整股資金或部位空間不足' };
}

function orderKey(input) { return [input.side, input.symbol, input.strategy, input.signalTimestamp, input.reason].join('|'); }

function createOrder(input, account) {
  const idempotencyKey = orderKey(input);
  if (account.orders.some(order => order.idempotencyKey === idempotencyKey)) return null;
  const order = {
    id: crypto.randomUUID(),
    idempotencyKey,
    status: 'PENDING_NEXT_BAR',
    createdAt: new Date().toISOString(),
    ...input
  };
  account.orders.push(order);
  return order;
}

function fillPrice(side, bar, symbol, config = CONFIG) {
  const open = number(bar?.open);
  const high = number(bar?.high, open);
  const low = number(bar?.low, open);
  if (!(open > 0 && high >= low)) return null;
  const slip = config.leveragedSymbols.includes(symbol) ? config.execution.leveragedSlippagePct : config.execution.standardSlippagePct;
  return round(side === 'BUY' ? Math.min(high, open * (1 + slip)) : Math.max(low, open * (1 - slip)), 4);
}

function executeOrder(account, order, bar, timestamp, config = CONFIG) {
  if (order.status !== 'PENDING_NEXT_BAR' || new Date(timestamp) <= new Date(order.signalTimestamp)) return false;
  const price = fillPrice(order.side, bar, order.symbol, config);
  if (!price) return false;
  const position = account.positions.find(item => item.symbol === order.symbol);
  if (order.side === 'BUY') {
    const cost = price * order.shares;
    if (cost > account.cash) { order.status = 'REJECTED'; order.rejectReason = '現金不足'; return false; }
    if (position) {
      const totalShares = position.shares + order.shares;
      position.averagePrice = (position.averagePrice * position.shares + cost) / totalShares;
      position.shares = totalShares;
      position.addOnCount += 1;
      position.lastPrice = price;
    } else {
      account.positions.push({ symbol: order.symbol, shares: order.shares, averagePrice: price, lastPrice: price, highestPrice: price, strategy: order.strategy, openedAt: timestamp, seeded: false, addOnCount: 0, partialTaken: false });
    }
    account.cash -= cost;
  } else {
    if (!position || position.shares < order.shares) { order.status = 'REJECTED'; order.rejectReason = '持股不足'; return false; }
    const proceeds = price * order.shares;
    const realized = (price - position.averagePrice) * order.shares;
    account.cash += proceeds;
    account.realizedPnl += realized;
    position.shares -= order.shares;
    if (order.partial) position.partialTaken = true;
    if (!position.shares) account.positions = account.positions.filter(item => item !== position);
  }
  order.status = 'FILLED';
  order.filledAt = timestamp;
  order.fillPrice = round(price);
  account.trades.push({ id: order.id, timestamp, side: order.side, symbol: order.symbol, shares: order.shares, price: round(price), strategy: order.strategy, reason: order.reason, simulationOnly: true });
  return true;
}

class SimulationEngine {
  constructor(options = {}) {
    this.config = options.config || CONFIG;
    this.account = options.account || createAccount(options.bootstrap, this.config);
  }

  processFrame(frame) {
    if (!frame?.timestamp || !frame.marketDate || !frame.marketTime) throw new Error('Frame requires timestamp, marketDate and marketTime');
    if (this.account.lastProcessedFrame && frame.timestamp <= this.account.lastProcessedFrame) return this.dashboard(frame.candidates || [], frame.errors || {});
    const candidates = frame.candidates || [];
    const candidateBySymbol = Object.fromEntries(candidates.map(candidate => [candidate.symbol, candidate]));
    const bars = frame.bars || {};
    const prices = Object.fromEntries(Object.entries(bars).map(([symbol, bar]) => [symbol, number(bar.close || bar.open)]));
    markAccount(this.account, prices);

    for (const order of this.account.orders) executeOrder(this.account, order, bars[order.symbol], frame.timestamp, this.config);
    markAccount(this.account, prices);

    for (const position of [...this.account.positions]) {
      const candidate = candidateBySymbol[position.symbol];
      const decision = exitDecision(position, candidate, frame.marketTime, this.config);
      if (!decision.exit || this.account.orders.some(order => order.symbol === position.symbol && order.side === 'SELL' && order.status === 'PENDING_NEXT_BAR')) continue;
      const shares = decision.partial ? Math.max(1, Math.floor(position.shares / 2)) : position.shares;
      createOrder({ side: 'SELL', symbol: position.symbol, shares, strategy: position.strategy, signalTimestamp: frame.timestamp, reason: decision.reason, partial: Boolean(decision.partial) }, this.account);
    }

    const entryWindow = within(frame.marketTime, this.config.session.entryStart, this.config.session.dayTradeEntryCutoff);
    if (entryWindow) {
      for (const candidate of candidates.filter(item => item.grade === 'A').sort((a, b) => b.score - a.score)) {
        if (this.account.orders.some(order => order.symbol === candidate.symbol && order.status === 'PENDING_NEXT_BAR')) continue;
        const allocation = entryBudget(this.account, candidate, this.config);
        const shares = Math.floor(allocation.budget / number(candidate.price));
        if (shares < 1) continue;
        createOrder({ side: 'BUY', symbol: candidate.symbol, shares, strategy: candidate.strategy, signalTimestamp: frame.timestamp, reason: `${candidate.grade}級 ${candidate.score}分` }, this.account);
      }
    }

    markAccount(this.account, prices);
    this.account.lastProcessedFrame = frame.timestamp;
    const lastDaily = this.account.daily.at(-1);
    if (!lastDaily || lastDaily.date !== frame.marketDate) this.account.daily.push({ date: frame.marketDate, startEquity: this.account.equity, equity: this.account.equity });
    else lastDaily.equity = this.account.equity;
    return this.dashboard(candidates, frame.errors || {}, frame);
  }

  dashboard(candidates = [], errors = {}, frame = {}) {
    const risk = riskState(this.account, this.config);
    return {
      schemaVersion: 1,
      systemId: this.config.systemId,
      simulationOnly: true,
      generatedAt: frame.timestamp || new Date().toISOString(),
      marketDate: frame.marketDate || null,
      marketTime: frame.marketTime || null,
      displayTimezone: this.config.displayTimezone,
      marketTimezone: this.config.marketTimezone,
      dataStatus: Object.keys(errors).length ? 'PARTIAL' : 'COMPLETE',
      errors,
      candidates,
      account: {
        initialEquity: this.account.initialEquity,
        cash: round(this.account.cash, 2),
        equity: round(this.account.equity, 2),
        realizedPnl: round(this.account.realizedPnl, 2),
        totalReturn: this.account.initialEquity ? this.account.equity / this.account.initialEquity - 1 : 0,
        maxDrawdown: risk.drawdown,
        positions: structuredClone(this.account.positions),
        trades: structuredClone(this.account.trades),
        orders: structuredClone(this.account.orders),
        daily: structuredClone(this.account.daily),
        risk: { ...risk, leveragedWeight: this.account.equity ? leveragedExposure(this.account, this.config) / this.account.equity : 0 }
      }
    };
  }
}

module.exports = { SimulationEngine, createAccount, createOrder, entryBudget, executeOrder, exitDecision, fillPrice, leveragedExposure, markAccount, riskState, strategyExposure };
