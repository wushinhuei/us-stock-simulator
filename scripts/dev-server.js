'use strict';

const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { CONFIG } = require('../src/config');

const webRoot = path.resolve(__dirname, '..', 'web');
const port = Number(process.env.PORT || 4173);

function sampleDashboard() {
  const positions = [
    { symbol: 'SPY', strategy: 'SWING', shares: 5, averagePrice: 500, lastPrice: 505 },
    { symbol: 'QQQ', strategy: 'SWING', shares: 3, averagePrice: 450, lastPrice: 456 },
    { symbol: 'XLK', strategy: 'SWING', shares: 4, averagePrice: 200, lastPrice: 198 }
  ];
  return {
    schemaVersion: 1, systemId: CONFIG.systemId, simulationOnly: true, generatedAt: new Date().toISOString(),
    marketDate: '2026-08-25', marketTime: '10:35', dataStatus: 'COMPLETE', errors: {},
    candidates: [
      { symbol: 'NVDA', strategy: 'DAY_TRADE', grade: 'A', score: 88, price: 184.12, components: { technical: 31, volumeObv: 17, relativeStrength: 18, trendQuality: 10, liquidity: 10, quality: 5 } },
      { symbol: 'QQQ', strategy: 'SWING', grade: 'A', score: 83, price: 612.44, components: { technical: 29, volumeObv: 16, relativeStrength: 17, trendQuality: 9, liquidity: 10, quality: 5 } }
    ],
    account: {
      initialEquity: 10000, cash: 5315, equity: 10085, realizedPnl: 25, totalReturn: 0.0085, maxDrawdown: -0.012,
      positions,
      trades: [{ timestamp: '2026-08-25T14:35:00Z', side: 'BUY', symbol: 'NVDA', strategy: 'DAY_TRADE', shares: 4, price: 184.30, reason: 'A級 88分' }],
      daily: Array.from({ length: 12 }, (_, index) => ({ date: `2026-08-${String(14 + index).padStart(2, '0')}`, equity: 10000 + index * 8 + Math.sin(index) * 30 })),
      risk: { leveragedWeight: 0 }
    }
  };
}

const contentTypes = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8' };
const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://127.0.0.1:${port}`);
  if (request.method !== 'GET') { response.writeHead(405); return response.end(); }
  if (url.pathname === '/dashboard') { response.writeHead(200, { 'Content-Type':'application/json; charset=utf-8' }); return response.end(JSON.stringify(sampleDashboard())); }
  if (url.pathname === '/health') { response.writeHead(200, { 'Content-Type':'application/json; charset=utf-8' }); return response.end(JSON.stringify({ ok:true, service:'us-stock-simulator-dev', simulationOnly:true })); }
  if (url.pathname === '/config.js') { response.writeHead(200, { 'Content-Type':'text/javascript; charset=utf-8' }); return response.end(`window.US_SIM_CONFIG=Object.freeze({apiUrl:'http://127.0.0.1:${port}',refreshMs:60000});`); }
  const requested = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\//, '');
  const file = path.resolve(webRoot, requested);
  if (!file.startsWith(webRoot)) { response.writeHead(403); return response.end(); }
  try {
    const body = await fs.readFile(file);
    response.writeHead(200, { 'Content-Type': contentTypes[path.extname(file)] || 'application/octet-stream' });
    response.end(body);
  } catch { response.writeHead(404); response.end(); }
});

server.listen(port, '127.0.0.1', () => console.log(`US simulator dev server http://127.0.0.1:${port}`));
