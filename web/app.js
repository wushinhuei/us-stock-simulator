'use strict';

const config = window.US_SIM_CONFIG || {};
const money = value => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value || 0));
const pct = value => `${(Number(value || 0) * 100).toFixed(2)}%`;
const text = (id, value) => { document.getElementById(id).textContent = value; };
const gainClass = value => Number(value) >= 0 ? 'gain' : 'loss';

function emptyRow(columns, message) { return `<tr><td class="empty" colspan="${columns}">${message}</td></tr>`; }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>'"]/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char])); }

function render(payload) {
  const account = payload.account || {};
  text('equity', money(account.equity));
  text('cash', money(account.cash));
  text('return', pct(account.totalReturn));
  text('drawdown', pct(account.maxDrawdown));
  text('leverage', pct(account.risk?.leveragedWeight));
  text('dataStatus', payload.dataStatus || 'UNKNOWN');
  text('updatedAt', payload.generatedAt ? new Date(payload.generatedAt).toLocaleString('zh-TW') : '—');
  text('marketTime', payload.marketDate ? `${payload.marketDate} ${payload.marketTime} ET` : '休市');
  document.getElementById('return').className = gainClass(account.totalReturn);
  document.getElementById('drawdown').className = gainClass(account.maxDrawdown);

  const positions = account.positions || [];
  document.getElementById('positions').innerHTML = positions.length ? positions.map(position => {
    const value = Number(position.shares) * Number(position.lastPrice || position.averagePrice);
    const pnl = (Number(position.lastPrice || position.averagePrice) - Number(position.averagePrice)) * Number(position.shares);
    return `<tr><td><strong>${escapeHtml(position.symbol)}</strong></td><td>${escapeHtml(position.strategy)}</td><td>${position.shares}</td><td>${money(position.averagePrice)}</td><td>${money(position.lastPrice)}</td><td>${money(value)}</td><td class="${gainClass(pnl)}">${money(pnl)}</td></tr>`;
  }).join('') : emptyRow(7, '目前沒有模擬持倉');

  const candidates = (payload.candidates || []).filter(candidate => candidate.grade === 'A').sort((a, b) => b.score - a.score);
  document.getElementById('candidates').innerHTML = candidates.length ? candidates.map(candidate => `<article class="card"><header><strong>${escapeHtml(candidate.symbol)}</strong><span class="grade">A · ${candidate.score}</span></header><p>${escapeHtml(candidate.strategy)} · ${money(candidate.price)}</p><div class="signals"><span>技術 ${candidate.components?.technical ?? 0}/35</span><span>OBV量價 ${candidate.components?.volumeObv ?? 0}/20</span><span>相對強度 ${candidate.components?.relativeStrength ?? 0}/20</span><span>趨勢 ${candidate.components?.trendQuality ?? 0}/10</span><span>流動性 ${candidate.components?.liquidity ?? 0}/10</span><span>品質 ${candidate.components?.quality ?? 0}/5</span></div></article>`).join('') : '<div class="empty">目前沒有A級候選標的</div>';

  const today = payload.marketDate;
  const trades = (account.trades || []).filter(trade => !today || String(trade.timestamp).startsWith(today));
  document.getElementById('trades').innerHTML = trades.length ? trades.map(trade => `<tr><td>${new Date(trade.timestamp).toLocaleTimeString('zh-TW')}</td><td class="${trade.side === 'BUY' ? 'gain' : 'loss'}">${trade.side === 'BUY' ? '買進' : '賣出'}</td><td>${escapeHtml(trade.symbol)}</td><td>${escapeHtml(trade.strategy)}</td><td>${trade.shares}</td><td>${money(trade.price)}</td><td>${escapeHtml(trade.reason)}</td></tr>`).join('') : emptyRow(7, '今日尚無模擬交易');

  const daily = account.daily || [];
  const values = daily.map(row => Number(row.equity || 0));
  const min = Math.min(...values, account.initialEquity || 0);
  const max = Math.max(...values, account.initialEquity || 1);
  document.getElementById('curve').innerHTML = daily.length ? daily.map(row => {
    const height = 25 + ((Number(row.equity) - min) / Math.max(1, max - min)) * 145;
    return `<div style="height:${height}px" data-label="${escapeHtml(row.date)} ${money(row.equity)}"></div>`;
  }).join('') : '<div class="empty">尚無每日資產資料</div>';
}

async function refresh() {
  const button = document.getElementById('refreshButton');
  button.disabled = true;
  try {
    if (!config.apiUrl) throw new Error('尚未設定獨立模擬 API');
    const response = await fetch(`${config.apiUrl.replace(/\/$/, '')}/dashboard`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`API ${response.status}`);
    const payload = await response.json();
    if (payload.systemId !== 'us-stock-simulator-v1' || payload.simulationOnly !== true) throw new Error('資料來源不是獨立模擬系統');
    render(payload);
  } catch (error) {
    text('dataStatus', `未連線：${error.message}`);
  } finally { button.disabled = false; }
}

document.getElementById('refreshButton').addEventListener('click', refresh);
refresh();
setInterval(refresh, Number(config.refreshMs || 60_000));
