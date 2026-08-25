'use strict';

const { CONFIG } = require('./config');
const { analyzeObv, atr, clamp, emaSeries, macd, rsi, sma, vwap } = require('./indicators');

function percentChange(bars, periods = 20) {
  if (!Array.isArray(bars) || bars.length <= periods) return null;
  const current = Number(bars.at(-1).close);
  const prior = Number(bars.at(-(periods + 1)).close);
  return current / prior - 1;
}

function timeframeScore(bars, maxScore) {
  if (!Array.isArray(bars) || bars.length < 50) return { score: 0, complete: false, reasons: ['K線不足'] };
  const closes = bars.map(row => Number(row.close));
  const current = closes.at(-1);
  const ma20 = sma(closes, 20);
  const ma50 = sma(closes, 50);
  const ema9 = emaSeries(closes, 9).at(-1);
  const ema20 = emaSeries(closes, 20).at(-1);
  const momentum = macd(closes);
  const rsi14 = rsi(closes);
  const atr14 = atr(bars);
  const currentVwap = vwap(bars.slice(-78));
  let ratio = 0;
  const reasons = [];
  if (current > ma20) { ratio += 0.22; reasons.push('站上MA20'); }
  if (current > ma50) { ratio += 0.18; reasons.push('站上MA50'); }
  if (ema9 >= ema20) { ratio += 0.15; reasons.push('EMA9高於EMA20'); }
  if (momentum.histogram >= 0) { ratio += 0.15; reasons.push('MACD動能偏多'); }
  if (rsi14 >= 50 && rsi14 <= 75) { ratio += 0.12; reasons.push('RSI多方區'); }
  if (currentVwap && current >= currentVwap) { ratio += 0.10; reasons.push('高於VWAP'); }
  if (atr14 && atr14 / current >= 0.006) { ratio += 0.08; reasons.push('波動足夠'); }
  return { score: Math.round(clamp(ratio, 0, 1) * maxScore), complete: true, reasons, metrics: { ma20, ma50, ema9, ema20, macd: momentum, rsi14, atr14, vwap: currentVwap } };
}

function gradeFor(score, blocked, config = CONFIG) {
  if (blocked) return 'BLOCKED';
  if (score >= config.scoreThresholds.A) return 'A';
  if (score >= config.scoreThresholds.B) return 'B';
  if (score >= config.scoreThresholds.C) return 'C';
  return 'BLOCKED';
}

function scoreCandidate(input, config = CONFIG) {
  const strategy = input.strategy || 'SWING';
  const fastBars = strategy === 'DAY_TRADE' ? input.bars5m : input.bars15m;
  const slowBars = strategy === 'SWING' ? input.weeklyBars : input.dailyBars;
  const fast = timeframeScore(fastBars, 20);
  const slow = timeframeScore(slowBars, 15);
  const dailyBars = input.dailyBars || [];
  const obv = analyzeObv(dailyBars, 42, 20);
  const volumes = dailyBars.map(row => Number(row.volume || 0));
  const averageVolume = sma(volumes, 20);
  const volumeRatio = averageVolume ? Number(volumes.at(-1)) / averageVolume : 0;
  let volumeObv = 0;
  if (volumeRatio >= 1) volumeObv += 5;
  if (volumeRatio >= 1.5) volumeObv += 5;
  if (obv.aboveMa42) volumeObv += 4;
  if (obv.rising) volumeObv += 3;
  if (obv.breakoutConfirmed) volumeObv += 3;
  if (obv.topDivergence) volumeObv = Math.max(0, volumeObv - 5);

  const ownReturn = percentChange(dailyBars, 20);
  const benchmarkReturn = percentChange(input.benchmarkDailyBars, 20);
  const sectorReturn = percentChange(input.sectorDailyBars || input.benchmarkDailyBars, 20);
  let relativeStrength = 0;
  if (ownReturn != null && benchmarkReturn != null && ownReturn > benchmarkReturn) relativeStrength += 10;
  if (ownReturn != null && sectorReturn != null && ownReturn >= sectorReturn) relativeStrength += 5;
  if (benchmarkReturn != null && benchmarkReturn > 0) relativeStrength += 5;

  const closes = dailyBars.map(row => Number(row.close));
  const ma20 = sma(closes, 20);
  const ma50 = sma(closes, 50);
  const trendQuality = ma20 && ma50 && closes.at(-1) > ma20 && ma20 >= ma50 ? 10 : ma20 && closes.at(-1) > ma20 ? 5 : 0;
  const latestBar = dailyBars.at(-1) || {};
  const averageDollarVolume = averageVolume ? averageVolume * Number(latestBar.close || 0) : 0;
  const liquidity = averageDollarVolume >= 100_000_000 ? 10 : averageDollarVolume >= 20_000_000 ? 7 : averageDollarVolume >= 5_000_000 ? 4 : 0;
  const quality = input.qualityEligible === false ? 0 : 5;
  const components = { technical: fast.score + slow.score, volumeObv, relativeStrength, trendQuality, liquidity, quality };
  const score = Object.values(components).reduce((sum, value) => sum + value, 0);
  const blockedReasons = [...(input.blockedReasons || [])];
  if (!fast.complete || !slow.complete || dailyBars.length < 60) blockedReasons.push('技術資料不足');
  if (!input.quoteFresh) blockedReasons.push('行情過期或缺漏');
  if (input.eventRiskBlocked) blockedReasons.push('重大事件風險');
  if (!Number.isFinite(Number(latestBar.close))) blockedReasons.push('價格無效');
  return {
    symbol: input.symbol,
    strategy,
    score,
    grade: gradeFor(score, blockedReasons.length > 0, config),
    components,
    blockedReasons: [...new Set(blockedReasons)],
    reasons: [...fast.reasons, ...slow.reasons],
    price: Number(latestBar.close || 0),
    quoteTimestamp: input.quoteTimestamp || input.bars5m?.at(-1)?.timestamp || latestBar.timestamp,
    metrics: { ...fast.metrics, slow: slow.metrics, volumeRatio, averageDollarVolume, obv, ownReturn, benchmarkReturn, sectorReturn }
  };
}

module.exports = { gradeFor, percentChange, scoreCandidate, timeframeScore };
