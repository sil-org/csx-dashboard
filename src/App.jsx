import React, { useEffect, useMemo, useState } from 'react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  ResponsiveContainer, Legend,
} from 'recharts';
import { supabase } from './supabase.js';

const iso = d => d.toISOString().slice(0, 10);
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };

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

  const OPEN = ['new', 'open', 'waiting', 'paused'];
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
  const hBar = (data, h) => (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" margin={{ left: 60 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
        <XAxis type="number" tick={{ fontSize: 11 }} />
        <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={190} />
        <Tooltip /><Bar dataKey="value" fill="var(--accent)" />
      </BarChart>
    </ResponsiveContainer>
  );

  const lines = (data, keys) => (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
        <XAxis dataKey="as_of" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
        <Tooltip />{keys.length > 1 && <Legend />}
        {keys.map((k, i) => <Line key={k} dataKey={k} dot={false} strokeWidth={2}
          stroke={['#2563eb', '#d97706', '#059669', '#9333ea', '#dc2626', '#0891b2', '#be185d', '#65a30d'][i % 8]} />)}
      </LineChart>
    </ResponsiveContainer>
  );

  return (
    <>
      <header>
        <h1>Workspace Dashboard</h1>
        <label>From<input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label>To<input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
        {[7, 30, 90, 365].map(n =>
          <button key={n} onClick={() => { setFrom(daysAgo(n)); setTo(iso(new Date())); }}>{n}d</button>)}
      </header>
      <main>
        <div className="card"><h2>Personal accounts (latest)</h2>
          <div className="big">{latest('accounts_personal')?.toLocaleString() ?? '–'}</div></div>
        <div className="card"><h2>Total storage, TB (latest)</h2>
          <div className="big">{latest('storage_tb', 'Total')?.toLocaleString() ?? '–'}</div></div>

        <div className="card wide">
          <h2>Accounts by SCO — click a bar to drill down</h2>
          <div className="crumbs">
            <button onClick={() => setDrill([])}>All areas</button>
            {drill.map((d, i) => <span key={i}>› <button onClick={() => setDrill(drill.slice(0, i + 1))}>{d}</button></span>)}
          </div>
          <ResponsiveContainer width="100%" height={Math.max(220, drillData.length * 26)}>
            <BarChart data={drillData} layout="vertical" margin={{ left: 80 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={170} />
              <Tooltip />
              <Bar dataKey="value" fill="var(--accent)"
                onClick={d => drill.length < 2 && setDrill([...drill, d.name])}
                cursor={drill.length < 2 ? 'pointer' : 'default'} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card"><h2>Active licenses (latest){scope}</h2>
          <div className="big">{licTotal.toLocaleString()}</div></div>
        <div className="card"><h2>Open tickets (latest){scope}</h2>
          <div className="big">{openNow.toLocaleString()}</div></div>
        <div className="card wide"><h2>Active licenses per day, top 8 catalog items{scope}</h2>
          {lines(pivot(lic.series, 'license_name', 'active_count'), licNames)}</div>
        <div className="card"><h2>Active licenses by catalog item (latest){scope}</h2>
          {hBar(lic.latest.slice(0, 15).map(r => ({ name: r.license_name, value: Number(r.active_count) })),
                Math.max(220, Math.min(15, lic.latest.length) * 26))}</div>
        <div className="card"><h2>Open tickets per day{scope}</h2>
          {lines(pivot(hd.series.filter(r => OPEN.includes(r.status)), 'status', 'ticket_count'), OPEN)}</div>
        <div className="card"><h2>Open tickets by desk (latest){scope}</h2>
          {hBar(deskOpen, Math.max(160, deskOpen.length * 30))}</div>

        <div className="card"><h2>Personal accounts by type</h2>
          {lines(series('accounts_personal_by_type'), ['Member', 'Employee', 'Volunteer', 'Contingent'])}</div>
        <div className="card"><h2>Storage (TB)</h2>
          {lines(series('storage_tb'), ['Email', 'Drive', 'Photos', 'Shared Drive'])}</div>
        <div className="card"><h2>Inbound mail (daily)</h2>
          {lines(series('inbound_daily'), ['Delivered', 'Rejected', 'Spam'])}</div>
        <div className="card"><h2>Login type</h2>
          {lines(series('accounts_by_login_type'), ['IDP LogIn', 'Google LogIn'])}</div>
        <div className="card"><h2>Unsupported OS users</h2>
          {lines(series('unsupported_os_users'), ['Android', 'iOS', 'Mac', 'Windows'])}</div>
      </main>
    </>
  );
}
