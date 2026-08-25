'use strict';

const CORE_SYMBOLS = Object.freeze(['SPYM', 'SCHG', 'INTW', 'LOFF', 'SK']);
const LEVERAGED_SYMBOLS = Object.freeze(['INTW', 'LOFF', 'SK']);
const ETF_WATCHLIST = Object.freeze(['SPY', 'QQQ', 'IWM', 'SMH', 'XLK', 'XLF', 'XLE', 'XLV']);
const STOCK_WATCHLIST = Object.freeze(['NVDA', 'MSFT', 'AAPL', 'AMZN', 'GOOGL', 'META', 'AVGO']);
const UNIVERSE = Object.freeze([...new Set([...CORE_SYMBOLS, ...ETF_WATCHLIST, ...STOCK_WATCHLIST])]);

const CONFIG = Object.freeze({
  systemId: 'us-stock-simulator-v1',
  simulationOnly: true,
  marketTimezone: 'America/New_York',
  displayTimezone: 'Asia/Taipei',
  benchmark: 'SPY',
  coreSymbols: CORE_SYMBOLS,
  leveragedSymbols: LEVERAGED_SYMBOLS,
  etfSymbols: Object.freeze([...new Set([...CORE_SYMBOLS, ...ETF_WATCHLIST])]),
  stockSymbols: STOCK_WATCHLIST,
  universe: UNIVERSE,
  session: Object.freeze({
    open: '09:30',
    entryStart: '09:45',
    dayTradeEntryCutoff: '15:30',
    forceDayTradeExit: '15:50',
    close: '16:00'
  }),
  scoreThresholds: Object.freeze({ A: 80, B: 65, C: 50 }),
  risk: Object.freeze({
    minCashPct: 0.30,
    maxLeveragedTotalPct: 0.10,
    maxLeveragedSymbolPct: 0.05,
    maxCoreSymbolPct: 0.35,
    maxWatchSymbolPct: 0.10,
    maxTradeRiskPct: 0.015,
    maxDayTradePct: 0.10,
    maxShortTermPct: 0.10,
    dailyStopPct: -0.02,
    weeklyStopPct: -0.05
  }),
  execution: Object.freeze({
    commissionRate: 0,
    taxRate: 0,
    standardSlippagePct: 0.001,
    leveragedSlippagePct: 0.0015,
    maxQuoteAgeMs: 10 * 60 * 1000,
    wholeSharesOnly: true,
    partialFills: false
  }),
  strategy: Object.freeze({
    dayTradeStopPct: -0.01,
    dayTradeTargetPct: 0.015,
    shortTermStopPct: -0.02,
    shortTermTargetPct: 0.03,
    shortTermMaxDays: 3,
    swingMaxStopPct: -0.06,
    swingPartialTargetPct: 0.08,
    swingTrailingPct: 0.04,
    addOnProfitPct: 0.02
  }),
  yahoo: Object.freeze({
    hosts: Object.freeze(['query1.finance.yahoo.com', 'query2.finance.yahoo.com']),
    timeoutMs: 8000,
    intradayRange: '5d',
    intradayInterval: '5m',
    dailyRange: '1y',
    dailyInterval: '1d',
    concurrency: 4
  })
});

module.exports = { CONFIG, CORE_SYMBOLS, ETF_WATCHLIST, LEVERAGED_SYMBOLS, STOCK_WATCHLIST, UNIVERSE };
