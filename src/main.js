'use strict';

const fs = require('node:fs/promises');
const { CONFIG } = require('./config');
const { SimulationEngine, createAccount } = require('./engine');
const { repositoryFromEnvironment } = require('./repository');
const { scoreCandidate } = require('./scoring');
const { marketDecision, zonedDate, zonedTime } = require('./time');
const { fetchUniverse } = require('./yahoo');

const SECTOR_PROXY = Object.freeze({
  SCHG: 'QQQ', INTW: 'XLK', SK: 'SMH', NVDA: 'SMH', AVGO: 'SMH',
  MSFT: 'XLK', AAPL: 'XLK', AMZN: 'QQQ', GOOGL: 'QQQ', META: 'QQQ'
});

async function loadBootstrap(file = process.env.US_SIM_BOOTSTRAP_FILE || 'bootstrap-account.json') {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') throw new Error('BOOTSTRAP_REQUIRED: create private bootstrap-account.json from a freshly confirmed account snapshot');
    throw error;
  }
}

function isQuoteFresh(bundle, now, config = CONFIG) {
  const timestamp = bundle?.bars5m?.at(-1)?.timestamp;
  return Boolean(timestamp && now.getTime() - new Date(timestamp).getTime() <= config.execution.maxQuoteAgeMs);
}

function selectCandidate(symbol, bundle, allBundles, position, now, config = CONFIG) {
  const strategies = position ? [position.strategy] : ['DAY_TRADE', 'SHORT_TERM', 'SWING'];
  const benchmark = allBundles[config.benchmark]?.dailyBars || [];
  const sector = allBundles[SECTOR_PROXY[symbol]]?.dailyBars || benchmark;
  const options = strategies.map(strategy => scoreCandidate({
    symbol,
    strategy,
    ...bundle,
    benchmarkDailyBars: benchmark,
    sectorDailyBars: sector,
    quoteTimestamp: bundle.bars5m?.at(-1)?.timestamp,
    quoteFresh: isQuoteFresh(bundle, now, config),
    qualityEligible: config.universe.includes(symbol),
    eventRiskBlocked: false
  }, config));
  return options.sort((a, b) => b.score - a.score)[0];
}

async function runTick(options = {}) {
  const config = options.config || CONFIG;
  const now = options.now || new Date();
  const closedDates = options.closedDates || [];
  const decision = marketDecision(now, config, closedDates);
  if (!decision.allowed) return { skipped: true, reason: decision.reason, generatedAt: now.toISOString(), ...decision };
  const repository = options.repository || repositoryFromEnvironment();
  const saved = await repository.loadState();
  const account = saved.account || createAccount(options.bootstrap || await loadBootstrap(), config);
  const engine = new SimulationEngine({ account, config });
  const universeResult = options.universeResult || await fetchUniverse(config.universe, { config });
  const candidates = [];
  for (const symbol of config.universe) {
    const bundle = universeResult.results[symbol];
    if (!bundle) continue;
    const position = engine.account.positions.find(item => item.symbol === symbol);
    candidates.push(selectCandidate(symbol, bundle, universeResult.results, position, now, config));
  }
  const bars = Object.fromEntries(Object.entries(universeResult.results).map(([symbol, bundle]) => [symbol, bundle.bars5m.at(-1) || bundle.dailyBars.at(-1)]));
  const dashboard = engine.processFrame({
    timestamp: now.toISOString(),
    marketDate: decision.marketDate,
    marketTime: decision.marketTime,
    candidates,
    bars,
    errors: universeResult.errors
  });
  await repository.saveState({ account: engine.account, lastRun: now.toISOString() });
  await repository.publishDashboard(dashboard);
  return dashboard;
}

async function initializeBootstrap(options = {}) {
  const config = options.config || CONFIG;
  const repository = options.repository || repositoryFromEnvironment();
  const now = options.now || new Date();
  const saved = await repository.loadState();
  const account = saved.account || createAccount(options.bootstrap || await loadBootstrap(), config);
  const engine = new SimulationEngine({ account, config });
  const dashboard = engine.dashboard([], {}, { timestamp: now.toISOString() });
  dashboard.dataStatus = 'BOOTSTRAP';
  await repository.saveState({
    ...saved,
    account: engine.account,
    lastRun: saved.lastRun || null,
    bootstrapInitializedAt: saved.bootstrapInitializedAt || now.toISOString()
  });
  await repository.publishDashboard(dashboard);
  return dashboard;
}

async function main() {
  const mode = process.env.RUN_MODE || 'tick';
  const repository = repositoryFromEnvironment();
  if (mode === 'api') return require('./api').startApi(repository);
  if (mode === 'bootstrap') {
    const result = await initializeBootstrap({ repository });
    console.log(JSON.stringify({ event: 'bootstrap-complete', generatedAt: result.generatedAt, dataStatus: result.dataStatus }));
    return result;
  }
  if (mode === 'tick') {
    const result = await runTick({ repository });
    console.log(JSON.stringify({ event: result.skipped ? 'tick-skipped' : 'tick-complete', reason: result.reason, generatedAt: result.generatedAt, dataStatus: result.dataStatus }));
    return result;
  }
  throw new Error(`Unsupported RUN_MODE: ${mode}`);
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });

module.exports = { SECTOR_PROXY, initializeBootstrap, isQuoteFresh, loadBootstrap, runTick, selectCandidate, zonedDate, zonedTime };
