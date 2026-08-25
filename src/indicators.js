'use strict';

function finite(values) { return (values || []).map(Number).filter(Number.isFinite); }
function last(values) { return values && values.length ? values[values.length - 1] : null; }
function clamp(value, min, max) { return Math.max(min, Math.min(max, Number(value) || 0)); }

function sma(values, period) {
  const rows = finite(values);
  if (rows.length < period) return null;
  return rows.slice(-period).reduce((sum, value) => sum + value, 0) / period;
}

function emaSeries(values, period) {
  const rows = finite(values);
  if (!rows.length) return [];
  const factor = 2 / (period + 1);
  const output = [rows[0]];
  for (let index = 1; index < rows.length; index += 1) {
    output.push(rows[index] * factor + output[index - 1] * (1 - factor));
  }
  return output;
}

function macd(values) {
  const rows = finite(values);
  if (rows.length < 35) return { value: null, signal: null, histogram: null };
  const fast = emaSeries(rows, 12);
  const slow = emaSeries(rows, 26);
  const line = rows.map((_, index) => fast[index] - slow[index]);
  const signalSeries = emaSeries(line, 9);
  return { value: last(line), signal: last(signalSeries), histogram: last(line) - last(signalSeries) };
}

function rsi(values, period = 14) {
  const rows = finite(values);
  if (rows.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let index = rows.length - period; index < rows.length; index += 1) {
    const change = rows[index] - rows[index - 1];
    if (change >= 0) gains += change;
    else losses -= change;
  }
  return losses ? 100 - 100 / (1 + gains / losses) : 100;
}

function atr(bars, period = 14) {
  if (!Array.isArray(bars) || bars.length <= period) return null;
  const ranges = [];
  for (let index = 1; index < bars.length; index += 1) {
    const high = Number(bars[index].high);
    const low = Number(bars[index].low);
    const previous = Number(bars[index - 1].close);
    ranges.push(Math.max(high - low, Math.abs(high - previous), Math.abs(low - previous)));
  }
  return sma(ranges, period);
}

function obvSeries(bars) {
  if (!Array.isArray(bars) || !bars.length) return [];
  const output = [0];
  for (let index = 1; index < bars.length; index += 1) {
    const close = Number(bars[index].close);
    const prior = Number(bars[index - 1].close);
    const volume = Number(bars[index].volume || 0);
    output.push(output[index - 1] + (close > prior ? volume : close < prior ? -volume : 0));
  }
  return output;
}

function analyzeObv(bars, maPeriod = 42, breakoutPeriod = 20) {
  const values = obvSeries(bars);
  const current = last(values);
  const ma42 = sma(values, maPeriod);
  const priorMa42 = values.length > maPeriod ? sma(values.slice(0, -1), maPeriod) : null;
  const priorBars = (bars || []).slice(-(breakoutPeriod + 1), -1);
  const priorPriceHigh = priorBars.length ? Math.max(...priorBars.map(row => Number(row.close))) : null;
  const priorObvHigh = values.length > breakoutPeriod ? Math.max(...values.slice(-(breakoutPeriod + 1), -1)) : null;
  const priceBreakout = priorPriceHigh != null && Number(last(bars).close) > priorPriceHigh;
  const obvBreakout = priorObvHigh != null && current > priorObvHigh;
  const rising = values.length >= 6 && current > values[values.length - 6];
  return {
    value: current,
    ma42,
    aboveMa42: ma42 != null && current > ma42,
    risingMa42: ma42 != null && priorMa42 != null && ma42 >= priorMa42,
    rising,
    priceBreakout,
    obvBreakout,
    breakoutConfirmed: priceBreakout && obvBreakout,
    bullish: ma42 != null && current > ma42 && rising,
    topDivergence: priceBreakout && !obvBreakout
  };
}

function vwap(bars) {
  let volume = 0;
  let value = 0;
  for (const bar of bars || []) {
    const rowVolume = Number(bar.volume || 0);
    const typical = (Number(bar.high) + Number(bar.low) + Number(bar.close)) / 3;
    volume += rowVolume;
    value += typical * rowVolume;
  }
  return volume ? value / volume : null;
}

module.exports = { analyzeObv, atr, clamp, emaSeries, macd, obvSeries, rsi, sma, vwap };
