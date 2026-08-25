'use strict';

const { CONFIG } = require('./config');

const memoryCache = new Map();

function chartUrl(host, symbol, range, interval) {
  return `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}&events=div%2Csplits&includePrePost=false`;
}

async function fetchChart(symbol, range, interval, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const config = options.config || CONFIG;
  const ttlMs = options.ttlMs == null ? (interval === '1d' ? 6 * 60 * 60 * 1000 : 60 * 1000) : options.ttlMs;
  const cacheKey = `${symbol}|${range}|${interval}`;
  const cached = memoryCache.get(cacheKey);
  if (cached && Date.now() - cached.savedAt < ttlMs) return structuredClone(cached.value);

  let lastError;
  for (let attempt = 0; attempt < config.yahoo.hosts.length; attempt += 1) {
    const host = config.yahoo.hosts[attempt];
    try {
      const response = await fetchImpl(chartUrl(host, symbol, range, interval), {
        cache: 'no-store',
        headers: {
          'User-Agent': 'us-stock-simulator/1.0',
          'Cache-Control': 'no-cache, no-store, max-age=0',
          Pragma: 'no-cache'
        },
        signal: AbortSignal.timeout(config.yahoo.timeoutMs)
      });
      if (!response.ok) throw new Error(`Yahoo HTTP ${response.status}`);
      const json = await response.json();
      if (json.chart?.error || !json.chart?.result?.[0]) throw new Error(JSON.stringify(json.chart?.error || 'missing result'));
      const value = json.chart.result[0];
      memoryCache.set(cacheKey, { savedAt: Date.now(), value: structuredClone(value) });
      return value;
    } catch (error) {
      lastError = error;
      if (attempt + 1 < config.yahoo.hosts.length) {
        await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
      }
    }
  }
  throw new Error(`${symbol} Yahoo chart failed: ${String(lastError)}`);
}

function chartBars(result) {
  const quote = result?.indicators?.quote?.[0] || {};
  return (result?.timestamp || []).map((timestamp, index) => ({
    timestamp: new Date(Number(timestamp) * 1000).toISOString(),
    open: Number(quote.open?.[index]),
    high: Number(quote.high?.[index]),
    low: Number(quote.low?.[index]),
    close: Number(quote.close?.[index]),
    volume: Number(quote.volume?.[index] || 0)
  })).filter(row => [row.open, row.high, row.low, row.close].every(Number.isFinite));
}

function aggregateBars(bars, bucketMs) {
  const groups = new Map();
  for (const bar of bars || []) {
    const time = new Date(bar.timestamp).getTime();
    if (!Number.isFinite(time)) continue;
    const bucket = Math.floor(time / bucketMs) * bucketMs;
    const current = groups.get(bucket);
    if (!current) groups.set(bucket, { ...bar, timestamp: new Date(bucket).toISOString() });
    else {
      current.high = Math.max(current.high, bar.high);
      current.low = Math.min(current.low, bar.low);
      current.close = bar.close;
      current.volume += Number(bar.volume || 0);
    }
  }
  return [...groups.values()].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

function weeklyBars(dailyBars) {
  const groups = new Map();
  for (const bar of dailyBars || []) {
    const date = new Date(bar.timestamp);
    const day = date.getUTCDay() || 7;
    const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - day + 1));
    const key = monday.toISOString().slice(0, 10);
    const current = groups.get(key);
    if (!current) groups.set(key, { ...bar, timestamp: `${key}T00:00:00.000Z` });
    else {
      current.high = Math.max(current.high, bar.high);
      current.low = Math.min(current.low, bar.low);
      current.close = bar.close;
      current.volume += Number(bar.volume || 0);
    }
  }
  return [...groups.values()].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

async function fetchTechnicalBars(symbol, options = {}) {
  const config = options.config || CONFIG;
  const [intraday, daily] = await Promise.all([
    fetchChart(symbol, config.yahoo.intradayRange, config.yahoo.intradayInterval, options),
    fetchChart(symbol, config.yahoo.dailyRange, config.yahoo.dailyInterval, options)
  ]);
  const bars5m = chartBars(intraday);
  const dailyBars = chartBars(daily);
  return {
    symbol,
    bars5m,
    bars15m: aggregateBars(bars5m, 15 * 60 * 1000),
    dailyBars,
    weeklyBars: weeklyBars(dailyBars),
    currency: intraday.meta?.currency || daily.meta?.currency || 'USD',
    provider: 'Yahoo Finance Chart API',
    fetchedAt: new Date().toISOString()
  };
}

async function fetchUniverse(symbols, options = {}) {
  const config = options.config || CONFIG;
  const queue = [...new Set(symbols || [])];
  const results = {};
  const errors = {};
  async function worker() {
    while (queue.length) {
      const symbol = queue.shift();
      try { results[symbol] = await fetchTechnicalBars(symbol, options); }
      catch (error) { errors[symbol] = String(error); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(config.yahoo.concurrency, queue.length || 1) }, worker));
  return { results, errors, fetchedAt: new Date().toISOString() };
}

function clearCache() { memoryCache.clear(); }

module.exports = { aggregateBars, chartBars, chartUrl, clearCache, fetchChart, fetchTechnicalBars, fetchUniverse, weeklyBars };
