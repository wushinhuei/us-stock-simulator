'use strict';

const http = require('node:http');
const { CONFIG } = require('./config');

function json(response, status, payload) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(JSON.stringify(payload));
}

function createServer(options = {}) {
  if (!options.repository) throw new Error('repository is required');
  return http.createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (request.method !== 'GET') return json(response, 405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
    if (pathname === '/health') return json(response, 200, { ok: true, service: 'us-stock-simulator-api', systemId: CONFIG.systemId, simulationOnly: true, notifications: false, brokerage: false });
    if (pathname !== '/' && pathname !== '/dashboard') return json(response, 404, { ok: false, error: 'NOT_FOUND' });
    try {
      const dashboard = await options.repository.readDashboard();
      return json(response, 200, { ...dashboard, apiReadAt: new Date().toISOString() });
    } catch (error) {
      return json(response, 503, { ok: false, error: 'DASHBOARD_NOT_READY', simulationOnly: true });
    }
  });
}

function startApi(repository, port = Number(process.env.PORT || 8080)) {
  const server = createServer({ repository });
  server.listen(port, '0.0.0.0', () => console.log(JSON.stringify({ event: 'api-ready', port, systemId: CONFIG.systemId })));
  return server;
}

module.exports = { createServer, startApi };
