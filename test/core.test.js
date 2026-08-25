'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');

const { CONFIG, UNIVERSE } = require('../src/config');
const { SimulationEngine, createAccount, entryBudget, fillPrice } = require('../src/engine');
const { analyzeObv, macd } = require('../src/indicators');
const { createServer } = require('../src/api');
const { MemoryRepository, ROOT_COLLECTION } = require('../src/repository');
const { scoreCandidate } = require('../src/scoring');
const { marketDecision, zonedTime } = require('../src/time');
const { initializeBootstrap } = require('../src/main');
const { fetchChart } = require('../src/yahoo');

function bars(count, start = 50, step = 0.35, intervalMs = 86_400_000) {
  return Array.from({ length: count }, (_, index) => {
    const close = start + index * step;
    const volume = index === count - 1 ? 3_000_000 : 1_000_000 + index * 1000;
    return { timestamp: new Date(Date.UTC(2025, 0, 1) + index * intervalMs).toISOString(), open: close - 0.1, high: close + 0.4, low: close - 0.4, close, volume };
  });
}

function strongCandidate(symbol = 'SPY', strategy = 'DAY_TRADE') {
  return { symbol, strategy, grade: 'A', score: 90, price: 100, metrics: { atr14: 1, ma20: 98, obv: { bullish: true } } };
}

test('system identity, universe and Firstrade simulation costs are fixed', () => {
  assert.equal(CONFIG.systemId, 'us-stock-simulator-v1');
  assert.equal(CONFIG.simulationOnly, true);
  assert.equal(CONFIG.execution.commissionRate, 0);
  assert.equal(CONFIG.execution.taxRate, 0);
  assert.deepEqual(CONFIG.leveragedSymbols, ['INTW', 'LOFF', 'SK']);
  assert.equal(CONFIG.risk.maxLeveragedTotalPct, 0.10);
  assert.equal(UNIVERSE.length, 20);
});

test('OBV42 and MACD identify a strong rising series', () => {
  const rows = bars(80);
  const obv = analyzeObv(rows, 42, 20);
  assert.equal(obv.aboveMa42, true);
  assert.equal(obv.rising, true);
  assert.equal(obv.bullish, true);
  assert.ok(macd(rows.map(row => row.close)).histogram >= 0);
});

test('100-point scorer creates A grade and blocks stale data', () => {
  const daily = bars(260);
  const intraday = bars(80, 90, 0.05, 300_000);
  const input = { symbol: 'NVDA', strategy: 'DAY_TRADE', bars5m: intraday, bars15m: intraday, dailyBars: daily, weeklyBars: bars(60), benchmarkDailyBars: bars(260, 45, 0.1), sectorDailyBars: bars(260, 48, 0.15), quoteFresh: true, qualityEligible: true };
  const result = scoreCandidate(input);
  assert.equal(Object.values(result.components).reduce((sum, value) => sum + value, 0), result.score);
  assert.ok(result.score <= 100);
  assert.equal(result.grade, 'A');
  assert.equal(scoreCandidate({ ...input, quoteFresh: false }).grade, 'BLOCKED');
});

test('New York market clock handles standard and daylight saving time', () => {
  assert.equal(zonedTime(new Date('2026-01-05T14:30:00Z'), CONFIG.marketTimezone), '09:30');
  assert.equal(zonedTime(new Date('2026-03-09T13:30:00Z'), CONFIG.marketTimezone), '09:30');
  assert.equal(marketDecision(new Date('2026-03-09T13:29:00Z'), CONFIG).allowed, false);
  assert.equal(marketDecision(new Date('2026-03-09T13:30:00Z'), CONFIG).allowed, true);
  assert.equal(marketDecision(new Date('2026-03-09T15:00:00Z'), CONFIG, ['2026-03-09']).reason, 'MARKET_CLOSED');
});

test('bootstrap accepts only fixed-universe whole-share positions', () => {
  const account = createAccount({ cash: 5000, asOf: '2026-08-25T20:00:00Z', positions: [
    { symbol: 'SPYM', shares: 2.9, averagePrice: 90, lastPrice: 91 },
    { symbol: 'UNKNOWN', shares: 10, averagePrice: 10 }
  ] });
  assert.equal(account.positions.length, 1);
  assert.equal(account.positions[0].shares, 2);
  assert.equal(account.systemId, CONFIG.systemId);
});

test('bootstrap mode initializes dashboard without orders and is idempotent', async () => {
  const repository = new MemoryRepository();
  const bootstrap = {
    asOf: '2026-08-25T20:00:00Z',
    cash: 3177.16,
    initialEquity: 8326.96,
    positions: [{ symbol: 'SPYM', shares: 35, averagePrice: 89.64129, lastPrice: 90.02, strategy: 'SWING' }]
  };
  const now = new Date('2026-08-26T00:30:00Z');
  const first = await initializeBootstrap({ repository, bootstrap, now });
  const second = await initializeBootstrap({ repository, bootstrap: { cash: 1 }, now: new Date('2026-08-26T00:35:00Z') });
  assert.equal(first.dataStatus, 'BOOTSTRAP');
  assert.equal(first.account.cash, 3177.16);
  assert.equal(first.account.positions[0].shares, 35);
  assert.equal(first.account.orders.length, 0);
  assert.equal(second.account.cash, 3177.16);
  assert.equal((await repository.loadState()).account.initialEquity, 8326.96);
});

test('leveraged 10% cap blocks additions without forcing seeded sales', () => {
  const account = createAccount({ cash: 9000, initialEquity: 10000, positions: [{ symbol: 'SK', shares: 50, averagePrice: 20, lastPrice: 20 }] });
  const allocation = entryBudget(account, strongCandidate('INTW', 'SWING'));
  assert.equal(allocation.budget, 0);
  const engine = new SimulationEngine({ account });
  engine.processFrame({ timestamp: '2026-08-25T14:00:00Z', marketDate: '2026-08-25', marketTime: '10:00', candidates: [], bars: { SK: { open: 20, high: 20, low: 20, close: 20 } } });
  assert.equal(engine.account.positions[0].shares, 50);
});

test('orders fill only on a later bar with slippage and no fee or tax', () => {
  const engine = new SimulationEngine({ bootstrap: { cash: 10000 } });
  const candidate = strongCandidate();
  engine.processFrame({ timestamp: '2026-08-25T14:00:00Z', marketDate: '2026-08-25', marketTime: '10:00', candidates: [candidate], bars: { SPY: { open: 100, high: 101, low: 99, close: 100 } } });
  assert.equal(engine.account.trades.length, 0);
  assert.equal(engine.account.orders.length, 1);
  engine.processFrame({ timestamp: '2026-08-25T14:05:00Z', marketDate: '2026-08-25', marketTime: '10:05', candidates: [candidate], bars: { SPY: { open: 100, high: 101, low: 99, close: 100 } } });
  assert.equal(engine.account.trades.length, 1);
  assert.equal(engine.account.trades[0].price, 100.1);
  assert.equal(engine.account.cash, 8999);
  assert.equal(engine.account.orders.length, 1);
});

test('leveraged symbols use 0.15 percent slippage', () => {
  assert.equal(fillPrice('BUY', { open: 20, high: 21, low: 19 }, 'SK'), 20.03);
  assert.equal(fillPrice('SELL', { open: 20, high: 21, low: 19 }, 'SK'), 19.97);
});

test('duplicate frames cannot duplicate an order or trade', () => {
  const engine = new SimulationEngine({ bootstrap: { cash: 10000 } });
  const frame = { timestamp: '2026-08-25T14:00:00Z', marketDate: '2026-08-25', marketTime: '10:00', candidates: [strongCandidate()], bars: { SPY: { open: 100, high: 101, low: 99, close: 100 } } };
  engine.processFrame(frame);
  engine.processFrame(frame);
  assert.equal(engine.account.orders.length, 1);
  assert.equal(engine.account.trades.length, 0);
});

test('Yahoo fallback isolates the first host failure', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) return { ok: false, status: 429 };
    return { ok: true, json: async () => ({ chart: { result: [{ timestamp: [], indicators: { quote: [{}] } }], error: null } }) };
  };
  const result = await fetchChart('SPY', '1d', '5m', { fetchImpl, ttlMs: 0 });
  assert.ok(result);
  assert.equal(calls, 2);
});

test('public API is read-only', async t => {
  const repository = new MemoryRepository();
  await repository.publishDashboard({ systemId: CONFIG.systemId, simulationOnly: true, account: {} });
  const server = createServer({ repository }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/health`)).status, 200);
  assert.equal((await fetch(`${base}/dashboard`)).status, 200);
  assert.equal((await fetch(`${base}/dashboard`, { method: 'POST' })).status, 405);
  assert.equal((await fetch(`${base}/write`)).status, 404);
});

test('runtime source contains no production project, LINE, Gmail or broker integration', () => {
  const sourceDir = path.join(__dirname, '..', 'src');
  const source = fs.readdirSync(sourceDir).filter(file => file.endsWith('.js')).map(file => fs.readFileSync(path.join(sourceDir, file), 'utf8')).join('\n');
  const forbiddenProjectId = ['1VwxVZW2aFQbLCWKCnLRttdtu4pBD3sO8', 'gwXfHrM6xC6Tl-J3vjavETCY'].join('');
  assert.equal(source.includes(forbiddenProjectId), false);
  assert.equal(/LINE_(CHANNEL|TOKEN|USER)/.test(source), false);
  assert.equal(/MailApp|GmailApp|Alpaca|InteractiveBrokers|\bibkr\b|placeOrder|submitOrder/i.test(source), false);
  assert.equal(ROOT_COLLECTION, 'us_simulator_v1');
});
