import React, { useEffect, useState } from 'react';
import { supabase } from './supabase.js';

// Shows the dashboard only to a signed-in user who is on the dashboard.viewers allowlist.
export default function Gate({ children }) {
  const [state, setState] = useState('loading'); // loading | signedout | denied | ok
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    let active = true;
    const check = async session => {
      if (!session) return active && setState('signedout');
      const { data, error } = await supabase.rpc('is_viewer');
      if (!active) return;
      if (error) { setMsg(error.message); return setState('denied'); }
      setState(data ? 'ok' : 'denied');
      if (window.location.pathname !== '/') window.history.replaceState({}, '', '/');
    };
    supabase.auth.getSession().then(({ data }) => check(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => check(session));
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, []);

  const signIn = async () => {
    setMsg(null);
    const providerId = import.meta.env.VITE_SSO_PROVIDER_ID;
    const { error } = await supabase.auth.signInWithSSO({
      providerId, options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setMsg(error.message);
  };
  const signOut = () => supabase.auth.signOut();

  if (state === 'ok') return children;
  return (
    <div className="card" style={{ maxWidth: 420, margin: '15vh auto', textAlign: 'center' }}>
      <h2 style={{ fontSize: 18, color: 'var(--text)' }}>GTIS Metrics Dashboard</h2>
      {state === 'loading' && <p>Loading…</p>}
      {state === 'signedout' && <button onClick={signIn}>Sign in with SSO</button>}
      {state === 'denied' && (<>
        <p>Your account isn’t on the dashboard viewer list.</p>
        <button onClick={signOut}>Sign out</button>
      </>)}
      {msg && <p className="err">{msg}</p>}
    </div>
  );
}
