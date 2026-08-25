/**
 * Independent read-only proxy for us-stock-simulator.
 * No triggers, LINE, Gmail, brokerage calls, portfolio writes or links to the
 * existing production ETF alert project are permitted in this project.
 */
const US_SIM_API_PROPERTY = 'US_SIM_DASHBOARD_URL';
const US_SIM_SYSTEM_ID = 'us-stock-simulator-v1';

function doGet(e) {
  const action = String((e && e.parameter && e.parameter.action) || 'dashboard');
  if (action === 'health') return jsonOutput_({ ok: true, service: 'us-stock-simulator-apps-script-proxy', simulationOnly: true, notifications: false });
  if (action !== 'dashboard') return jsonOutput_({ ok: false, error: 'READ_ONLY_ENDPOINT' });
  try {
    const payload = readDashboard_();
    return jsonOutput_(payload);
  } catch (error) {
    return jsonOutput_({ ok: false, error: String(error), simulationOnly: true });
  }
}

function readDashboard_() {
  const url = PropertiesService.getScriptProperties().getProperty(US_SIM_API_PROPERTY);
  if (!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app\/?$/i.test(String(url || ''))) {
    throw new Error('US_SIM_DASHBOARD_URL is not configured');
  }
  const response = UrlFetchApp.fetch(String(url).replace(/\/$/, '') + '/dashboard', { muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) throw new Error('Dashboard HTTP ' + response.getResponseCode());
  const payload = JSON.parse(response.getContentText());
  if (payload.systemId !== US_SIM_SYSTEM_ID || payload.simulationOnly !== true) throw new Error('Unexpected dashboard source');
  return payload;
}

function jsonOutput_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
