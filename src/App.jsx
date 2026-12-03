import React, { useEffect, useMemo, useState } from 'react';
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer,
} from 'recharts';
import { supabase } from './supabase.js';

const iso = d => d.toISOString().slice(0, 10);
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const fmt = v => v == null ? '–' : Math.round(v).toLocaleString();
const fmt1 = v => v == null ? '–' : Number(v).toFixed(1);

// Page through results (Supabase caps a response at 1000 rows by default).
async function fetchAll(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

const METRICS = [
  'accounts_personal', 'accounts_personal_by_type', 'accounts_other_by_type',
  'accounts_by_login_type', 'storage_tb', 'inbound_daily', 'unsupported_os_users',
];
const OPEN = ['new', 'open', 'waiting', 'paused'];
const STATUS_LABEL = { new: 'New', open: 'Open', waiting: 'Waiting', paused: 'Paused' };

const COLORS = {
  blue: '#005CB9', cyan: '#00A7E1', violet: '#93358D', orange: '#FF6B00', green: '#509E2F', yellow: '#FFB71B',
};
const SERIES_COLORS = [COLORS.blue, COLORS.cyan, COLORS.violet, COLORS.orange, COLORS.green, COLORS.yellow];
const withFill = (list, palette = SERIES_COLORS) => list.map((d, i) => ({ ...d, fill: palette[i % palette.length] }));

// ---- small chart building blocks, each wired for real hover (value + %) ----

function StackTooltip({ active, payload, label, unit = '' }) {
  if (!active || !payload?.length) return null;
  const total = payload.reduce((a, p) => a + Number(p.value || 0), 0) || 1;
  return (
    <div className="tt">
      {label != null && <div className="tt-label">{label}</div>}
      {payload.slice().reverse().map(p => (
        <div className="tt-row" key={p.dataKey}>
          <span className="tt-swatch" style={{ background: p.color }} />
          <span className="tt-name">{p.name}</span>
          <span className="tt-val">{Number(p.value).toLocaleString()}{unit} <b>({Math.round((p.value / total) * 100)}%)</b></span>
        </div>
      ))}
    </div>
  );
}

function rankedTooltip(total, unit = '') {
  return function RankedTooltip({ active, payload }) {
    if (!active || !payload?.length) return null;
    const p = payload[0];
    const pct = total ? Math.round((p.value / total) * 100) : 0;
    return (
      <div className="tt">
        <div className="tt-row">
          <span className="tt-swatch" style={{ background: p.payload.fill || COLORS.blue }} />
          <span className="tt-name">{p.payload.name}</span>
          <span className="tt-val">{Number(p.value).toLocaleString()}{unit} <b>({pct}%)</b></span>
        </div>
      </div>
    );
  };
}

function donutTooltip(total, unit = '') {
  return function DonutTooltip({ active, payload }) {
    if (!active || !payload?.length) return null;
    const p = payload[0];
    const pct = total ? Math.round((p.value / total) * 100) : 0;
    return (
      <div className="tt">
        <div className="tt-row">
          <span className="tt-swatch" style={{ background: p.payload.fill }} />
          <span className="tt-name">{p.name}</span>
          <span className="tt-val">{Number(p.value).toLocaleString()}{unit} <b>({pct}%)</b></span>
        </div>
      </div>
    );
  };
}

function sparkTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return <div className="tt"><div className="tt-row"><span className="tt-val">{label}: {Number(payload[0].value).toLocaleString()}</span></div></div>;
}

function Sparkline({ data, color }) {
  const gid = `spark-${color.replace('#', '')}`;
  return (
    <ResponsiveContainer width="100%" height={32}>
      <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.35} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Tooltip content={sparkTooltip} />
        <Area type="monotone" dataKey="value" stroke={color} fill={`url(#${gid})`} strokeWidth={2} dot={false} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function StackedArea({ data, keys, colors = SERIES_COLORS, height = 200, unit = '' }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
        <XAxis dataKey="as_of" tick={{ fontSize: 11 }} minTickGap={24} />
        <YAxis tick={{ fontSize: 11 }} width={40} />
        <Tooltip content={p => <StackTooltip {...p} unit={unit} />} />
        {keys.map((k, i) => (
          <Area key={k} type="monotone" dataKey={k} stackId="1" stroke={colors[i % colors.length]}
                fill={colors[i % colors.length]} fillOpacity={0.85} strokeWidth={1} isAnimationActive={false} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

function MultiLine({ data, keys, colors = SERIES_COLORS, height = 200, unit = '' }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
        <XAxis dataKey="as_of" tick={{ fontSize: 11 }} minTickGap={24} />
        <YAxis tick={{ fontSize: 11 }} width={40} />
        <Tooltip content={p => <StackTooltip {...p} unit={unit} />} />
        {keys.map((k, i) => (
          <Line key={k} type="monotone" dataKey={k} stroke={colors[i % colors.length]} strokeWidth={2} dot={false} isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

function RankedBars({ data, height, total, unit = '', onBarClick, clickable }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" horizontal={false} />
        <XAxis type="number" tick={{ fontSize: 11 }} />
        <YAxis type="category" dataKey="name" tick={{ fontSize: 12 }} width={170} />
        <Tooltip content={rankedTooltip(total, unit)} cursor={{ fill: 'rgba(0,92,185,0.06)' }} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]}
             onClick={onBarClick}
             style={{ cursor: clickable ? 'pointer' : 'default' }}>
          {data.map((d, i) => <Cell key={i} fill={d.fill || COLORS.blue} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function Donut({ data, colors = SERIES_COLORS, size = 150, centerValue, centerLabel }) {
  const total = data.reduce((a, d) => a + Number(d.value || 0), 0) || 1;
  const filled = withFill(data, colors);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
      <div style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
        <ResponsiveContainer width={size} height={size}>
          <PieChart>
            <Tooltip content={donutTooltip(total, ' TB')} />
            <Pie data={filled} dataKey="value" nameKey="name" innerRadius={size * 0.32} outerRadius={size * 0.47}
                 paddingAngle={1} stroke="#fff" strokeWidth={2} isAnimationActive={false}>
              {filled.map((d, i) => <Cell key={d.name} fill={d.fill} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <div className="donut-center-value">{centerValue}</div>
          <div className="donut-center-label">{centerLabel}</div>
        </div>
      </div>
      <div className="legend-col">
        {filled.map(d => (
          <div className="legend-row" key={d.name}>
            <span className="legend-name"><span className="legend-dot" style={{ background: d.fill }} />{d.name}</span>
            <span className="legend-val">{Number(d.value).toLocaleString()} <span className="legend-pct">· {Math.round((d.value / total) * 100)}%</span></span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Legend2({ items }) {
  return (
    <div className="legend-row-wrap">
      {items.map(it => (
        <div className="legend-chip" key={it.label}>
          <span className="legend-dot" style={{ background: it.color }} />{it.label}
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [from, setFrom] = useState(daysAgo(90));
  const [to, setTo] = useState(iso(new Date()));
  const [rows, setRows] = useState([]);
  const [ouRows, setOuRows] = useState([]);
  const [sco, setSco] = useState([]);
  const [error, setError] = useState(null);
  const [drill, setDrill] = useState([]); // [] -> areas, [area] -> orgs, [area, org] -> OUs

  useEffect(() => {
    (async () => {
      try {
        setError(null);
        const [m, ou, s] = await Promise.all([
          fetchAll(() => supabase.from('workspace_metric_daily').select('as_of,metric,dim,value')
            .in('metric', METRICS).gte('as_of', from).lte('as_of', to).order('as_of')),
          fetchAll(() => supabase.from('workspace_metric_daily').select('as_of,dim,value')
            .eq('metric', 'accounts_by_ou').gte('as_of', from).lte('as_of', to).order('as_of')),
          fetchAll(() => supabase.from('sco_ou').select('*')),
        ]);
        setRows(m); setOuRows(ou); setSco(s);
      } catch (e) { setError(e.message || String(e)); }
    })();
  }, [from, to]);

  // pivot rows of one metric into [{as_of, <dim>: value, ...}]
  const series = metric => {
    const by = {};
    rows.filter(r => r.metric === metric).forEach(r => {
      (by[r.as_of] ||= { as_of: r.as_of })[r.dim || 'value'] = Number(r.value);
    });
    return Object.values(by);
  };
  const latest = (metric, dim = '') => {
    const r = rows.filter(x => x.metric === metric && x.dim === dim);
    return r.length ? Number(r[r.length - 1].value) : null;
  };
  const first = (metric, dim = '') => {
    const r = rows.filter(x => x.metric === metric && x.dim === dim);
    return r.length ? Number(r[0].value) : null;
  };
  const pctDelta = (f, l) => (f == null || l == null || f === 0) ? null : Math.round(((l - f) / f) * 1000) / 10;

  // Drill-down: latest day of accounts_by_ou in range, grouped by the current level.
  const drillData = useMemo(() => {
    if (!ouRows.length) return [];
    const last = ouRows[ouRows.length - 1].as_of;
    const lookup = Object.fromEntries(sco.map(s => [s.ou_code, s]));
    const key = r => {
      const s = lookup[r.dim] || {};
      const area = s.area || 'Unmapped', org = (s.organization || r.dim).trim();
      if (drill.length === 0) return area;
      if (area !== drill[0]) return null;
      if (drill.length === 1) return org;
      return org === drill[1] ? r.dim : null;
    };
    const acc = {};
    ouRows.filter(r => r.as_of === last).forEach(r => {
      const k = key(r); if (k != null) acc[k] = (acc[k] || 0) + Number(r.value);
    });
    return Object.entries(acc).map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [ouRows, sco, drill]);
  const scopeTotal = drillData.reduce((a, b) => a + b.value, 0);
  const scopeLabel = drill.length ? drill.join(' › ') : 'All areas';

  // OU codes implied by the current drill-down (null = no filter). Drives licenses + helpdesk.
  const selectedOus = useMemo(() => {
    if (drill.length === 0) return null;
    const list = sco
      .filter(s => s.area === drill[0] &&
        (drill.length < 2 || (s.organization || s.ou_code).trim() === drill[1]))
      .map(s => s.ou_code);
    return list.length ? list : ['__none__'];
  }, [sco, drill]);

  const [lic, setLic] = useState({ series: [], latest: [] });
  const [hd, setHd] = useState({ series: [], byDesk: [] });
  useEffect(() => {
    (async () => {
      try {
        const a = { p_ous: selectedOus };
        const res = await Promise.all([
          supabase.rpc('license_series', { p_from: from, p_to: to, p_top: 8, ...a }),
          supabase.rpc('license_latest', { p_to: to, ...a }),
          supabase.rpc('helpdesk_series', { p_from: from, p_to: to, ...a }),
          supabase.rpc('helpdesk_by_desk', { p_to: to, ...a }),
        ]);
        const bad = res.find(r => r.error);
        if (bad) throw bad.error;
        setLic({ series: res[0].data, latest: res[1].data });
        setHd({ series: res[2].data, byDesk: res[3].data });
      } catch (e) { setError(e.message || String(e)); }
    })();
  }, [from, to, selectedOus]);

  if (error) return <div className="err">Could not load data: {error}</div>;

  const pivot = (list, keyField, valField) => {
    const by = {};
    list.forEach(r => { (by[r.as_of] ||= { as_of: r.as_of })[r[keyField]] = Number(r[valField]); });
    return Object.values(by);
  };
  const scope = drill.length ? ` — ${drill.join(' › ')}` : '';
  const licNames = [...new Set(lic.series.map(r => r.license_name))];
  const licTotal = lic.latest.reduce((a, r) => a + Number(r.active_count), 0);
  const openRows = hd.byDesk.filter(r => OPEN.includes(r.status));
  const openNow = openRows.reduce((a, r) => a + Number(r.ticket_count), 0);
  const deskOpen = Object.entries(openRows.reduce((m, r) => {
    m[r.desk_slug || '(none)'] = (m[r.desk_slug || '(none)'] || 0) + Number(r.ticket_count); return m;
  }, {})).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);

  // per-day totals for KPI sparklines (licenses: approximated from the top-8 series; tickets: exact)
  const licDailyTotals = useMemo(() => {
    const by = {};
    lic.series.forEach(r => { by[r.as_of] = (by[r.as_of] || 0) + Number(r.active_count); });
    return Object.entries(by).sort(([a], [b]) => a < b ? -1 : 1).map(([as_of, value]) => ({ as_of, value }));
  }, [lic.series]);
  const ticketDailyTotals = useMemo(() => {
    const by = {};
    hd.series.filter(r => OPEN.includes(r.status)).forEach(r => { by[r.as_of] = (by[r.as_of] || 0) + Number(r.ticket_count); });
    return Object.entries(by).sort(([a], [b]) => a < b ? -1 : 1).map(([as_of, value]) => ({ as_of, value }));
  }, [hd.series]);

  const acctSeries = series('accounts_personal');
  const storageSeriesAll = series('storage_tb');
  const storageTotalSeries = storageSeriesAll.map(r => ({ as_of: r.as_of, value: r.Total }));
  const acctTypeSeries = series('accounts_personal_by_type');
  const mailSeries = series('inbound_daily');
  const ticketTrendData = pivot(hd.series.filter(r => OPEN.includes(r.status)), 'status', 'ticket_count');
  const licSeriesPivot = pivot(lic.series, 'license_name', 'active_count');
  const storageLatestData = ['Email', 'Drive', 'Shared Drive', 'Photos'].map(name => ({ name, value: latest('storage_tb', name) ?? 0 }));

  const kpiDefs = [
    { key: 'accounts', label: 'Personal accounts', color: COLORS.blue, data: acctSeries,
      value: latest('accounts_personal'), base: first('accounts_personal') },
    { key: 'storage', label: 'Total storage (TB)', color: COLORS.cyan, data: storageTotalSeries,
      value: latest('storage_tb', 'Total'), base: first('storage_tb', 'Total'), decimals: 1 },
    { key: 'licenses', label: 'Active licenses', color: COLORS.violet, data: licDailyTotals,
      value: licTotal, base: licDailyTotals[0]?.value ?? null },
    { key: 'tickets', label: 'Open tickets', color: COLORS.orange, data: ticketDailyTotals,
      value: openNow, base: ticketDailyTotals[0]?.value ?? null },
  ];
  const kpis = kpiDefs.map(k => {
    const delta = pctDelta(k.base, k.value);
    return {
      ...k, delta, dir: delta == null ? null : (delta >= 0 ? 'up' : 'down'),
      valueLabel: k.value == null ? '–' : (k.decimals ? fmt1(k.value) : fmt(k.value)),
    };
  });

  const activeRangeDays = [7, 30, 90, 365].find(n => from === daysAgo(n) && to === iso(new Date()));
  const rangeLabel = activeRangeDays ? `${activeRangeDays}d` : 'custom range';

  const drillBarsData = withFill(drillData);
  const licBarsData = withFill(lic.latest.slice(0, 15).map(r => ({ name: r.license_name, value: Number(r.active_count) })));
  const deskBarsData = withFill(deskOpen);

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <div className="dash-header-row">
          <div className="dash-title"><h1>Workspace Dashboard</h1></div>
          <div className="dash-controls">
            <nav className="crumbs">
              <button onClick={() => setDrill([])}>All areas</button>
              {drill.map((d, i) => <span key={i}>› <button onClick={() => setDrill(drill.slice(0, i + 1))}>{d}</button></span>)}
            </nav>
            <div className="range-pills">
              {[7, 30, 90, 365].map(n => (
                <button key={n} className={activeRangeDays === n ? 'active' : ''}
                        onClick={() => { setFrom(daysAgo(n)); setTo(iso(new Date())); }}>{n}d</button>
              ))}
            </div>
            <div className="custom-range">
              <input type="date" value={from} onChange={e => setFrom(e.target.value)} aria-label="Range start" />
              <span>–</span>
              <input type="date" value={to} onChange={e => setTo(e.target.value)} aria-label="Range end" />
            </div>
          </div>
        </div>
        <nav className="subnav">
          <a href="#accounts">Accounts</a>
          <a href="#storage">Storage &amp; mail</a>
          <a href="#licenses">Licenses</a>
          <a href="#helpdesk">Helpdesk</a>
        </nav>
      </header>

      <main className="dash-main">
        <section className="kpi-grid">
          {kpis.map(k => (
            <div className="kpi-tile" key={k.key}>
              <div className="kpi-label">{k.label}</div>
              <div className="kpi-value-row">
                <div className="kpi-value">{k.valueLabel}</div>
                {k.delta != null && <div className={`kpi-delta ${k.dir}`}>{k.delta > 0 ? '+' : ''}{k.delta}%</div>}
              </div>
              <div role="img" aria-label={`${k.label} trend over the selected range`}>
                <Sparkline data={k.data} color={k.color} />
              </div>
              <div className="kpi-sub">vs start of range · scope: {scopeLabel}</div>
            </div>
          ))}
        </section>

        <section id="accounts" className="dash-section">
          <div className="panel-row">
            <div className="panel">
              <div className="panel-head">
                <h2>Accounts by SCO</h2>
                <span className="panel-note">{scopeTotal.toLocaleString()} in scope</span>
              </div>
              <p className="panel-sub">Click a bar to drill in · currently viewing {scopeLabel}</p>
              <RankedBars data={drillBarsData} height={Math.max(220, drillData.length * 30)} total={scopeTotal}
                          clickable={drill.length < 2}
                          onBarClick={d => drill.length < 2 && setDrill([...drill, d.name])} />
            </div>
            <div className="panel">
              <h2>Personal accounts by type — {rangeLabel} trend (stacked)</h2>
              <StackedArea data={acctTypeSeries} keys={['Member', 'Employee', 'Volunteer', 'Contingent']} height={220} />
              <Legend2 items={['Member', 'Employee', 'Volunteer', 'Contingent'].map((l, i) => ({ label: l, color: SERIES_COLORS[i] }))} />
            </div>
          </div>
        </section>

        <section id="storage" className="dash-section">
          <h2 className="section-title">Storage &amp; mail</h2>
          <div className="panel-row">
            <div className="panel">
              <h3>Storage by service (latest)</h3>
              <Donut data={storageLatestData} centerValue={fmt1(latest('storage_tb', 'Total'))} centerLabel="TB total" />
            </div>
            <div className="panel wide">
              <h3>Storage (TB) — {rangeLabel} trend (stacked)</h3>
              <StackedArea data={storageSeriesAll} keys={['Email', 'Drive', 'Shared Drive', 'Photos']} height={160} unit=" TB" />
            </div>
            <div className="panel wide">
              <h3>Inbound mail — {rangeLabel} trend (stacked)</h3>
              <StackedArea data={mailSeries} keys={['Delivered', 'Rejected', 'Spam']} colors={[COLORS.blue, COLORS.green, COLORS.yellow]} height={160} />
              <Legend2 items={[
                { label: 'Delivered', color: COLORS.blue }, { label: 'Rejected', color: COLORS.green }, { label: 'Spam', color: COLORS.yellow },
              ]} />
            </div>
          </div>
        </section>

        <section id="licenses" className="dash-section">
          <h2 className="section-title">Licenses{scope}</h2>
          <div className="panel-row">
            <div className="panel">
              <h3>Active licenses by catalog item (latest)</h3>
              <RankedBars data={licBarsData} height={Math.max(220, Math.min(15, lic.latest.length) * 26)} total={licTotal} />
            </div>
            <div className="panel">
              <h3>Active licenses, top 8 — {rangeLabel} trend</h3>
              <MultiLine data={licSeriesPivot} keys={licNames} height={200} />
              <Legend2 items={licNames.map((l, i) => ({ label: l, color: SERIES_COLORS[i % SERIES_COLORS.length] }))} />
            </div>
          </div>
        </section>

        <section id="helpdesk" className="dash-section">
          <h2 className="section-title">Helpdesk{scope}</h2>
          <div className="panel-row">
            <div className="panel">
              <h3>Open tickets by desk (latest)</h3>
              <RankedBars data={deskBarsData} height={Math.max(160, deskOpen.length * 30)} total={openNow} />
            </div>
            <div className="panel">
              <h3>Open tickets by status — {rangeLabel} trend (stacked)</h3>
              <StackedArea data={ticketTrendData} keys={OPEN} height={200} />
              <Legend2 items={OPEN.map((s, i) => ({ label: STATUS_LABEL[s], color: SERIES_COLORS[i] }))} />
            </div>
          </div>
        </section>

        <section className="dash-section">
          <h2 className="section-title">Other metrics</h2>
          <div className="panel-row">
            <div className="panel">
              <h3>Login type</h3>
              <MultiLine data={series('accounts_by_login_type')} keys={['IDP LogIn', 'Google LogIn']} colors={[COLORS.blue, COLORS.cyan]} height={180} />
            </div>
            <div className="panel">
              <h3>Unsupported OS users</h3>
              <MultiLine data={series('unsupported_os_users')} keys={['Android', 'iOS', 'Mac', 'Windows']} height={180} />
            </div>
          </div>
        </section>

        <div className="footnote">Data refreshes nightly at 05:10 UTC from Google Workspace, the license manager and the helpdesk.</div>
      </main>
    </div>
  );
}
