'use strict';

const fs = require('node:fs/promises');
const { SimulationEngine, createAccount } = require('../src/engine');

async function main() {
  const file = process.env.US_SIM_BACKTEST_FILE;
  if (!file) throw new Error('US_SIM_BACKTEST_FILE is required and must contain at least one year of ordered frames');
  const payload = JSON.parse(await fs.readFile(file, 'utf8'));
  if (!Array.isArray(payload.frames) || payload.frames.length < 252) throw new Error('Backtest requires at least 252 ordered market frames');
  const account = createAccount(payload.bootstrap);
  const engine = new SimulationEngine({ account });
  for (const frame of [...payload.frames].sort((a, b) => a.timestamp.localeCompare(b.timestamp))) engine.processFrame(frame);
  const dashboard = engine.dashboard(payload.frames.at(-1).candidates || [], {}, payload.frames.at(-1));
  console.log(JSON.stringify({
    event: 'us-simulator-backtest-complete',
    frames: payload.frames.length,
    initialEquity: dashboard.account.initialEquity,
    finalEquity: dashboard.account.equity,
    totalReturn: dashboard.account.totalReturn,
    maxDrawdown: dashboard.account.maxDrawdown,
    trades: dashboard.account.trades.length
  }, null, 2));
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
