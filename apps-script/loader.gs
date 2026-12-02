/**
 * Pushes the aggregates on the "DashBoard" tab to Supabase.
 * Add as an Apps Script bound to the spreadsheet, then add a daily time trigger
 * that runs loadDashboard() after your existing daily update.
 *
 * Script properties (Project settings > Script properties):
 *   SUPABASE_URL          e.g. https://lxomebvymgolbzgkxqgu.supabase.co 
 *   SUPABASE_SERVICE_KEY  service-role key (never put this in the dashboard front end)
 *
 * Values are found by LABEL, not fixed cell address, so moving blocks around is fine
 * as long as the labels and column letters below stay the same.
 */
const SHEET = 'DashBoard';
const C = { acct: 1, storage: 4, inbound: 8, sco: 12 }; // 0-based: B, E, I, M

function loadDashboard() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  const ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(SHEET);
  const v = sh.getDataRange().getDisplayValues();
  const num = s => { const n = parseFloat(String(s).replace(/,/g, '')); return isNaN(n) ? null : n; };
  const rows = [];
  const add = (as_of, metric, dim, value) => {
    if (as_of && value !== null) rows.push({ as_of, metric, dim: dim || '', value });
  };

  // As-of dates from the block headers (row 2) and the OS block header in column I.
  const dateIn = s => {
    const m = String(s).match(/(\d{1,2})-([A-Za-z]{3})-(\d{4})/);
    if (!m) return null;
    const mon = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[2]) / 3 + 1;
    return `${m[3]}-${String(mon).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  };
  const acctDate = dateIn(v[1][C.acct]);
  const storageDate = dateIn(v[1][C.storage]);
  const validCells = v.map(r => dateIn(r[C.inbound])).filter((d, i) => d && /Valid as of/.test(v[i][C.inbound]));
  const inboundDate = validCells[0] || dateIn(v[1][C.inbound]);
  const osDate = validCells[1] || inboundDate;

  // value next to a label in a column, searching from a start row
  const find = (col, label, from = 0) => {
    for (let r = from; r < v.length; r++) if (v[r][col].trim() === label) return r;
    return -1;
  };
  const put = (date, metric, col, label, valCol, dim, from = 0) => {
    const r = find(col, label, from);
    if (r >= 0) add(date, metric, dim === undefined ? label : dim, num(v[r][valCol]));
  };

  // Accounts. "Personal" = Member+Employee+Volunteer+Contingent (checked: sums match).
  put(acctDate, 'accounts_personal', C.acct, 'Personal Accounts', C.acct + 1, '');
  ['Member', 'Employee', 'Volunteer', 'Contingent'].forEach(l =>
    put(acctDate, 'accounts_personal_by_type', C.acct, l, C.acct + 1));
  ['Functional', 'Delegated', 'Service (not in MA)', 'Admin', 'Machine', 'Other'].forEach(l =>
    put(acctDate, 'accounts_other_by_type', C.acct, l, C.acct + 1));
  put(acctDate, 'sensitive_domains', C.acct, 'Sensitive Domains', C.acct + 1, '');
  put(acctDate, 'google_groups', C.acct, 'Google Groups', C.acct + 1, '');
  ['IDP LogIn', 'Google LogIn'].forEach(l =>
    put(acctDate, 'accounts_by_login_type', C.acct, l, C.acct + 1));

  // Storage (TB)
  ['Email', 'Drive', 'Photos', 'Shared Drive', 'Total'].forEach(l =>
    put(storageDate, 'storage_tb', C.storage, l, C.storage + 1));

  // Inbound mail: daily (col J) and month-to-date (col K)
  ['Delivered', 'Rerouted', 'Rejected', 'Not Spam', 'Spam', 'Admin quarantine', 'Release from quarantine']
    .forEach(l => {
      put(inboundDate, 'inbound_daily', C.inbound, l, C.inbound + 1);
      put(inboundDate, 'inbound_month_to_date', C.inbound, l, C.inbound + 2);
    });

  // Unsupported OS block: labels sit under the "OS Version" header
  const osStart = find(C.inbound, 'OS Version');
  ['Android', 'Chrome', 'iOS', 'iPad', 'Linux', 'Mac', 'Windows', 'Total Number'].forEach(l =>
    put(osDate, 'unsupported_os_users', C.inbound, l, C.inbound + 1, l, osStart));

  // Accounts by OU + SCO lookup (columns M:Q under the "SCO Type" header)
  const scoHdr = find(C.sco, 'SCO Type');
  const sco = [];
  for (let r = scoHdr + 1; r < v.length && v[r][C.sco].trim(); r++) {
    const [type, org, area, ou, n] = v[r].slice(C.sco, C.sco + 5).map(s => s.trim());
    if (!ou) continue;
    sco.push({ ou_code: ou, sco_type: type, organization: org, area });
    add(acctDate, 'accounts_by_ou', ou, num(n));
  }

  upsert('sco_ou', 'ou_code', sco);
  upsert('workspace_metric_daily', 'as_of,metric,dim', rows);
  Logger.log(`Loaded ${rows.length} metric rows, ${sco.length} OU rows`);
}

function upsert(table, conflict, payload) {
  if (!payload.length) return;
  const p = PropertiesService.getScriptProperties();
  const base = p.getProperty('SUPABASE_URL'), key = p.getProperty('SUPABASE_SERVICE_KEY');
  const res = UrlFetchApp.fetch(`${base}/rest/v1/${table}?on_conflict=${conflict}`, {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Profile': 'dashboard',
               Prefer: 'resolution=merge-duplicates' },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() >= 300) throw new Error(`${table}: ${res.getResponseCode()} ${res.getContentText()}`);
}
