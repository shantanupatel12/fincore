'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, loadToken, money, newKey, setToken, setUnauthorizedHandler } from '@/lib/api';

type Tab = 'wallet' | 'payments' | 'disputes' | 'assistant' | 'ops';
const ROLE_LABEL: Record<string, string> = { customer: 'Customer', support_agent: 'Support agent', operations_analyst: 'Operations analyst', finance_admin: 'Finance admin', platform_admin: 'Platform admin' };
type Demo = { enabled: boolean; personas: { key: string; role: string; name: string; blurb: string }[] };
const STAFF = ['support_agent', 'operations_analyst', 'finance_admin', 'platform_admin'];

function Msg({ e, ok }: { e?: string; ok?: string }) {
  return (<>{e && <p className="err" role="alert">{e}</p>}{ok && <p className="okmsg" role="status">{ok}</p>}</>);
}
const errText = (e: unknown) => (e instanceof ApiError ? `${e.message}${e.requestId ? ` (ref ${e.requestId.slice(0, 8)})` : ''}` : 'Something went wrong');

export default function Home() {
  const [user, setUser] = useState<any>(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('wallet');
  const [expired, setExpired] = useState(false);
  const [demo, setDemo] = useState<Demo>({ enabled: false, personas: [] });
  useEffect(() => { api('/auth/demo').then(setDemo).catch(() => { /* demo login is optional */ }); }, []);
  const demoSignIn = async (persona: string) => {
    const r = await api('/auth/demo-login', { method: 'POST', body: { persona } });
    setToken(r.accessToken); setExpired(false); setUser(r.user); setTab('wallet');
  };

  useEffect(() => {
    setUnauthorizedHandler(() => { setUser(null); setExpired(true); });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    if (!loadToken()) { setReady(true); return; }
    api('/auth/me').then((r) => setUser(r.user)).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);

  if (!ready) return <main><p className="muted">Loading…</p></main>;
  if (!user) return <main><Login onDone={(u) => { setExpired(false); setUser(u); }} expired={expired} demo={demo} onDemo={demoSignIn} /></main>;
  const staff = STAFF.includes(user.role);
  // Demo accounts are shared, so signing out only clears this browser instead of revoking everyone's session.
  const isDemo = String(user.email || '').endsWith('@fincore.demo');
  const tabs: [Tab, string][] = [['wallet', 'Wallet'], ['payments', 'Payments'], ['disputes', 'Disputes'], ...(user.role === 'customer' ? [['assistant', 'Assistant'] as [Tab, string]] : []), ...(staff ? [['ops', 'Operations'] as [Tab, string]] : [])];
  return (
    <main>
      <div className="bar">
        <div><h1>FinCore</h1><span className="muted">{user.full_name || user.fullName} · <span className="pill">{ROLE_LABEL[user.role] || user.role}</span></span></div>
        <div className="bar-actions">
          {demo.enabled && isDemo && (<><label htmlFor="switch" className="sr">Switch demo account</label>
            <select id="switch" className="switch" value="" onChange={(e) => { if (e.target.value) demoSignIn(e.target.value).catch(() => undefined); }}>
              <option value="">Switch demo account…</option>
              {demo.personas.map((p) => <option key={p.key} value={p.key}>{p.name} · {ROLE_LABEL[p.role] || p.role}</option>)}
            </select></>)}
          <button className="ghost" onClick={async () => { if (!isDemo) { try { await api('/auth/logout-all', { method: 'POST' }); } catch { /* ignore */ } } setToken(null); setUser(null); }}>Sign out</button>
        </div>
      </div>
      <div className="banner" role="note">Simulated money only. This is a learning project: no real payment provider, no real funds.</div>
      <nav className="tabs" aria-label="Main navigation" role="tablist">
        {tabs.map(([k, label]) => (<button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>))}
      </nav>
      {tab === 'wallet' && <Wallet user={user} />}
      {tab === 'payments' && <Payments />}
      {tab === 'disputes' && <Disputes user={user} />}
      {tab === 'assistant' && <Assistant />}
      {tab === 'ops' && staff && <Ops />}
    </main>
  );
}

function Login({ onDone, expired, demo, onDemo }: { onDone: (u: any) => void; expired?: boolean; demo: Demo; onDemo: (persona: string) => Promise<void> }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [f, setF] = useState({ email: '', password: '', fullName: '', code: '' });
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const tryDemo = async (persona: string) => {
    setErr(''); setBusy(true);
    try { await onDemo(persona); } catch (e) { setErr(errText(e)); setBusy(false); }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (mfaToken) {
        const r = await api('/auth/mfa/verify', { method: 'POST', body: { mfaToken, code: f.code } });
        setToken(r.accessToken); onDone(r.user); return;
      }
      if (mode === 'register') await api('/auth/register', { method: 'POST', body: { email: f.email, fullName: f.fullName, password: f.password } });
      const r = await api('/auth/login', { method: 'POST', body: { email: f.email, password: f.password } });
      if (r.mfaRequired) { setMfaToken(r.mfaToken); return; }
      setToken(r.accessToken); onDone(r.user);
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <div className="card" style={{ maxWidth: 620, margin: '5vh auto' }}>
      <h1>FinCore</h1>
      <p className="muted">Simulated wallet. {mode === 'login' ? 'Sign in' : 'Create an account'}.</p>
      <form onSubmit={submit}>
        {mfaToken ? (<><label htmlFor="code">6-digit code (simulated MFA)</label><input id="code" inputMode="numeric" value={f.code} onChange={set('code')} required /></>) : (<>
          {mode === 'register' && (<><label htmlFor="fullName">Full name</label><input id="fullName" value={f.fullName} onChange={set('fullName')} required /></>)}
          <label htmlFor="email">Email</label><input id="email" type="email" value={f.email} onChange={set('email')} required autoComplete="username" />
          <label htmlFor="password">Password (minimum 10 characters)</label><input id="password" type="password" value={f.password} onChange={set('password')} required minLength={10} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </>)}
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : mfaToken ? 'Verify' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
      </form>
      <Msg e={err || (expired ? 'Your session expired. Please sign in again.' : '')} />
      {demo.enabled && !mfaToken && (
        <div className="demo">
          <h2>Try a demo account</h2>
          <p className="muted">One click, no password. Simulated money only. {busy ? 'Signing in… the free server can take up to 50 seconds to wake up.' : 'Pick a role to see what it can do.'}</p>
          <div className="demo-grid">
            {demo.personas.map((p) => (
              <button key={p.key} type="button" className="ghost demo-btn" disabled={busy} onClick={() => tryDemo(p.key)}>
                <strong>{p.name}</strong><span className="pill">{ROLE_LABEL[p.role] || p.role}</span><span className="muted">{p.blurb}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {!mfaToken && <p className="muted"><button className="ghost" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>{mode === 'login' ? 'Create an account' : 'I already have an account'}</button></p>}
    </div>
  );
}

function useAccounts() {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const reload = useCallback(async () => { try { setAccounts((await api('/accounts')).data); setErr(''); } catch (e) { setErr(errText(e)); } }, []);
  useEffect(() => { reload(); }, [reload]);
  return { accounts, reload, err };
}

function Wallet({ user }: { user: any }) {
  const { accounts, reload, err } = useAccounts();
  const mine = accounts.filter((a) => a.owner_user_id === user.id && a.kind === 'wallet');
  const [sel, setSel] = useState('');
  const [txs, setTxs] = useState<any[]>([]);
  const [bens, setBens] = useState<any[]>([]);
  const [form, setForm] = useState({ to: '', amount: '', reference: '' });
  const [key, setKey] = useState(newKey());
  const [msg, setMsg] = useState<{ e?: string; ok?: string }>({});
  const [ben, setBen] = useState({ accountId: '', nickname: '' });
  const [pw, setPw] = useState('');
  const [needStepUp, setNeedStepUp] = useState(false);

  useEffect(() => { if (!sel && mine[0]) setSel(mine[0].id); }, [mine, sel]);
  const refresh = useCallback(async () => {
    if (!sel) return;
    try { setTxs((await api(`/accounts/${sel}/transactions?limit=20`)).data); setBens((await api('/beneficiaries')).data); } catch { /* shown elsewhere */ }
  }, [sel]);
  useEffect(() => { refresh(); }, [refresh]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg({});
    try {
      let reauth: string | undefined;
      if (needStepUp) reauth = (await api('/auth/reauth', { method: 'POST', body: { password: pw } })).reauthToken;
      const r = await api('/transfers', { method: 'POST', key, reauth, body: { fromAccountId: sel, toAccountId: form.to, amount: form.amount, reference: form.reference || undefined } });
      setMsg({ ok: r.replayed ? 'This request was already processed; no money moved twice.' : 'Transfer completed (simulated).' });
      setKey(newKey()); setForm({ to: '', amount: '', reference: '' }); setPw(''); setNeedStepUp(false);
      reload(); refresh();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'STEP_UP_REQUIRED') { setNeedStepUp(true); setMsg({ e: 'Large transfer: please re-enter your password to confirm.' }); }
      else setMsg({ e: errText(e) });
    }
  };
  const addBen = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api('/beneficiaries', { method: 'POST', body: ben }); setBen({ accountId: '', nickname: '' }); refresh(); setMsg({ ok: 'Beneficiary saved.' }); } catch (e) { setMsg({ e: errText(e) }); }
  };
  const wallet = mine.find((a) => a.id === sel);
  return (
    <>
      <Msg e={err} />
      <div className="grid">
        <section className="card" aria-label="Balance">
          <h2>Balance</h2>
          {mine.length > 1 && <select aria-label="Choose wallet" value={sel} onChange={(e) => setSel(e.target.value)}>{mine.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
          <div className="balance">{wallet ? money(wallet.balance, wallet.currency) : '—'}</div>
          <div className="muted">Wallet ID (share to receive money): <code>{sel || '—'}</code></div>
        </section>
        <section className="card" aria-label="Send money">
          <h2>Send money</h2>
          <form onSubmit={send}>
            <label htmlFor="to">To (saved beneficiary or your own wallet)</label>
            <select id="to" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} required>
              <option value="">Choose…</option>
              {bens.map((b) => <option key={b.id} value={b.account_id}>{b.nickname}</option>)}
              {mine.filter((a) => a.id !== sel).map((a) => <option key={a.id} value={a.id}>My {a.name}</option>)}
            </select>
            <label htmlFor="amount">Amount (up to 4 decimals)</label>
            <input id="amount" inputMode="decimal" pattern="\d{1,16}(\.\d{1,4})?" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
            <label htmlFor="ref">Reference (optional)</label>
            <input id="ref" maxLength={140} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
            {needStepUp && (<><label htmlFor="pw">Confirm password</label><input id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required /></>)}
            <button className="primary" disabled={!sel}>Send</button>
          </form>
          <p className="muted">Each attempt has an idempotency key, so a double click cannot send twice.</p>
          <Msg e={msg.e} ok={msg.ok} />
        </section>
      </div>
      <section className="card" aria-label="Beneficiaries">
        <h2>Beneficiaries</h2>
        <form onSubmit={addBen} className="grid">
          <div><label htmlFor="bacc">Their wallet ID</label><input id="bacc" value={ben.accountId} onChange={(e) => setBen({ ...ben, accountId: e.target.value })} required /></div>
          <div><label htmlFor="bnick">Nickname</label><input id="bnick" value={ben.nickname} onChange={(e) => setBen({ ...ben, nickname: e.target.value })} required maxLength={80} /></div>
        </form>
        <button className="ghost" style={{ marginTop: 8 }} onClick={addBen as any}>Save beneficiary</button>
        <p className="muted">{bens.length ? bens.map((b) => b.nickname).join(', ') : 'No beneficiaries yet.'}</p>
      </section>
      <section className="card" aria-label="Transaction history">
        <h2>Transaction history</h2>
        <div className="scroll"><table>
          <thead><tr><th>When</th><th>Type</th><th>Status</th><th>Reference</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
          <tbody>
            {txs.map((t) => (<tr key={t.id}><td>{new Date(t.created_at).toLocaleString()}</td><td>{t.kind}</td><td><span className="pill">{t.state}</span></td><td>{t.reference || ''}</td>
              <td className={t.direction} style={{ textAlign: 'right' }}>{t.direction === 'in' ? '+' : '-'}{money(t.amount, t.currency)}</td></tr>))}
            {!txs.length && <tr><td colSpan={5} className="muted">No transactions yet.</td></tr>}
          </tbody>
        </table></div>
        {sel && <p className="muted"><a href="#" onClick={async (e) => { e.preventDefault(); const day = new Date().toISOString().slice(0, 10); const s = await api(`/accounts/${sel}/statement?from=2020-01-01&to=${day}`); alert(`Opening ${s.openingBalance}, closing ${s.closingBalance}`); }}>View statement summary</a></p>}
      </section>
    </>
  );
}

function Payments() {
  const { accounts, err } = useAccounts();
  const wallets = accounts.filter((a) => a.kind === 'wallet');
  const [acc, setAcc] = useState(''); const [amt, setAmt] = useState('');
  const [intent, setIntent] = useState<any>(null);
  const [msg, setMsg] = useState<{ e?: string; ok?: string }>({});
  useEffect(() => { if (!acc && wallets[0]) setAcc(wallets[0].id); }, [wallets, acc]);
  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg({});
    try { setIntent((await api('/payment-intents', { method: 'POST', body: { accountId: acc, amount: amt } })).paymentIntent); setMsg({ ok: 'Payment intent created (simulated).' }); } catch (e) { setMsg({ e: errText(e) }); }
  };
  const simulate = async (event: string, eventId?: string) => {
    try {
      const r = await api(`/dev/payment-intents/${intent.id}/simulate`, { method: 'POST', body: { event, eventId } });
      setMsg({ ok: `${event}: ${r.duplicate ? 'duplicate ignored (replay protection)' : r.outcome}` });
      setIntent((await api(`/payment-intents/${intent.id}`)).paymentIntent ?? intent);
    } catch (e) { setMsg({ e: errText(e) }); }
  };
  return (
    <section className="card">
      <h2>Add money (simulated payment)</h2>
      <Msg e={err} />
      <form onSubmit={create}>
        <label htmlFor="pacc">Wallet</label>
        <select id="pacc" value={acc} onChange={(e) => setAcc(e.target.value)}>{wallets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <label htmlFor="pamt">Amount</label><input id="pamt" value={amt} onChange={(e) => setAmt(e.target.value)} required />
        <button className="primary">Create payment intent</button>
      </form>
      {intent && (<div style={{ marginTop: 12 }}>
        <p>Intent <code>{intent.provider_ref}</code> · status <span className="pill">{intent.status}</span> · {money(intent.amount, intent.currency)}</p>
        <p className="muted">Demo provider controls. They send a correctly signed webhook (HMAC) to the server.</p>
        <button className="ghost" onClick={() => simulate('payment.succeeded', `evt_demo_${intent.id.slice(0, 8)}`)}>Provider: payment succeeded</button>{' '}
        <button className="ghost" onClick={() => simulate('payment.succeeded', `evt_demo_${intent.id.slice(0, 8)}`)}>Replay the same event</button>{' '}
        <button className="ghost" onClick={() => simulate('settlement.failed')}>Provider: settlement failed</button>
      </div>)}
      <Msg e={msg.e} ok={msg.ok} />
    </section>
  );
}

function Disputes({ user }: { user: any }) {
  const [rows, setRows] = useState<any[]>([]);
  const [f, setF] = useState({ transactionId: '', reason: '' });
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState<{ e?: string; ok?: string }>({});
  const canDecide = ['finance_admin', 'platform_admin'].includes(user.role);
  const canReview = ['support_agent', 'finance_admin', 'platform_admin'].includes(user.role);
  const decide = async (id: string, status: 'investigating' | 'resolved_refund' | 'rejected') => {
    setMsg({});
    try {
      let reauth: string | undefined;
      if (status === 'resolved_refund') {
        if (!pw) { setMsg({ e: 'A refund needs your password again (step-up check). Type it in the box above the table.' }); return; }
        reauth = (await api('/auth/reauth', { method: 'POST', body: { password: pw } })).reauthToken;
      }
      await api(`/disputes/${id}`, { method: 'PATCH', body: { status, note: 'Updated from the dashboard' }, reauth });
      setMsg({ ok: status === 'resolved_refund' ? 'Refund approved. The money was returned through a new ledger entry.' : `Dispute marked ${status}.` });
      load();
    } catch (e) { setMsg({ e: errText(e) }); }
  };
  const load = useCallback(async () => { try { setRows((await api('/disputes')).data); } catch (e) { setMsg({ e: errText(e) }); } }, []);
  useEffect(() => { load(); }, [load]);
  const open = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg({});
    try { await api('/disputes', { method: 'POST', body: f }); setF({ transactionId: '', reason: '' }); setMsg({ ok: 'Dispute opened. Staff will review it.' }); load(); } catch (e) { setMsg({ e: errText(e) }); }
  };
  return (
    <>
      {user.role === 'customer' && (<section className="card"><h2>Dispute a transaction</h2>
        <form onSubmit={open}>
          <label htmlFor="dtx">Transaction ID (from your history)</label><input id="dtx" value={f.transactionId} onChange={(e) => setF({ ...f, transactionId: e.target.value })} required />
          <label htmlFor="drs">What went wrong?</label><textarea id="drs" rows={3} minLength={5} maxLength={500} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} required />
          <button className="primary">Open dispute</button>
        </form></section>)}
      <section className="card"><h2>Disputes</h2><Msg e={msg.e} ok={msg.ok} />
        {canDecide && (<div><label htmlFor="dpw">Your password (only needed to approve a refund, a step-up security check)</label><input id="dpw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>)}
        <div className="scroll"><table><thead><tr><th>Opened</th><th>Transaction</th><th>Status</th><th>Reason</th>{user.role !== 'customer' && <th>Actions</th>}</tr></thead><tbody>
          {rows.map((d) => (<tr key={d.id}><td>{new Date(d.created_at).toLocaleDateString()}</td><td><code>{String(d.transaction_id).slice(0, 8)}</code></td><td><span className="pill">{d.status}</span></td><td>{d.reason}</td>
            {user.role !== 'customer' && (<td>{['open', 'investigating'].includes(d.status) && canReview ? (<span className="row-actions">
              {d.status === 'open' && <button className="ghost" onClick={() => decide(d.id, 'investigating')}>Investigate</button>}
              {canDecide && <button className="ghost" onClick={() => decide(d.id, 'resolved_refund')}>Refund</button>}
              {canDecide && <button className="ghost" onClick={() => decide(d.id, 'rejected')}>Reject</button>}
            </span>) : <span className="muted">-</span>}</td>)}
          </tr>))}
          {!rows.length && <tr><td colSpan={5} className="muted">No disputes.</td></tr>}
        </tbody></table></div>
        {user.role !== 'customer' && !canDecide && <p className="muted">Only finance admins and platform admins can approve a refund or reject a dispute.</p>}
      </section>
    </>
  );
}

function Assistant() {
  const [text, setText] = useState('');
  const [log, setLog] = useState<{ who: 'you' | 'ai'; text: string; proposal?: any }[]>([]);
  const [err, setErr] = useState(''); const [pw, setPw] = useState('');
  const ask = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); const m = text; setText('');
    setLog((l) => [...l, { who: 'you', text: m }]);
    try { const r = await api('/ai/chat', { method: 'POST', body: { message: m } }); setLog((l) => [...l, { who: 'ai', text: r.answer, proposal: r.proposal }]); }
    catch (e) { setErr(errText(e)); }
  };
  const decide = async (id: string, approve: boolean) => {
    setErr('');
    try {
      if (approve) { const t = (await api('/auth/reauth', { method: 'POST', body: { password: pw } })).reauthToken; await api(`/ai/proposals/${id}/approve`, { method: 'POST', reauth: t }); }
      else await api(`/ai/proposals/${id}/reject`, { method: 'POST' });
      setLog((l) => l.map((x) => (x.proposal?.id === id ? { ...x, proposal: { ...x.proposal, status: approve ? 'executed' : 'rejected' } } : x))); setPw('');
    } catch (e) { setErr(errText(e)); }
  };
  return (
    <section className="card">
      <h2>Assistant</h2>
      <p className="muted">AI-generated answers from a deterministic mock model. It can read your balance and transactions, and propose a transfer. It can never move money: you must approve.</p>
      {log.map((m, i) => (<div key={i} style={{ margin: '8px 0' }}><strong>{m.who === 'you' ? 'You' : 'Assistant (AI-generated)'}:</strong> {m.text}
        {m.proposal && (<div className="card" style={{ marginTop: 6 }}>Proposal: send {m.proposal.arguments.amount} · status <span className="pill">{m.proposal.status}</span>
          {m.proposal.status === 'pending' && (<div><label htmlFor={`pw${i}`}>Confirm password to approve</label><input id={`pw${i}`} type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
            <button className="primary" onClick={() => decide(m.proposal.id, true)} disabled={!pw}>Approve</button>{' '}<button className="ghost" onClick={() => decide(m.proposal.id, false)}>Reject</button></div>)}</div>)}
      </div>))}
      <form onSubmit={ask}><label htmlFor="ask">Ask (try “what is my balance?” or “send 50 to Bob”)</label><input id="ask" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} required /><button className="primary">Ask</button></form>
      <Msg e={err} />
    </section>
  );
}

function Ops() {
  const [health, setHealth] = useState<any>(null); const [alerts, setAlerts] = useState<any[]>([]); const [audit, setAudit] = useState<any[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => { (async () => {
    try { setAlerts((await api('/risk-alerts')).data); setAudit((await api('/audit-log?limit=10')).data); setHealth(await api('/admin/ledger-health')); } catch (e) { setErr(errText(e)); }
  })(); }, []);
  return (
    <>
      <Msg e={err} />
      <section className="card"><h2>Ledger health</h2>{health ? <p>Entries balanced: <strong>{String(health.entriesBalanced)}</strong> · Accounts drifted from ledger: <strong>{health.accountsDriftedFromLedger}</strong> · Overall: <strong className={health.healthy ? 'in' : 'out'}>{health.healthy ? 'healthy' : 'PROBLEM'}</strong></p> : <p className="muted">Loading…</p>}</section>
      <section className="card"><h2>Risk alerts (for human review)</h2><div className="scroll"><table><thead><tr><th>Rule</th><th>Detail</th><th>Status</th></tr></thead><tbody>
        {alerts.map((a) => <tr key={a.id}><td>{a.rule}</td><td>{a.detail}</td><td><span className="pill">{a.status}</span></td></tr>)}{!alerts.length && <tr><td colSpan={3} className="muted">No alerts.</td></tr>}</tbody></table></div></section>
      <section className="card"><h2>Recent audit log</h2><div className="scroll"><table><thead><tr><th>When</th><th>Action</th><th>Entity</th></tr></thead><tbody>
        {audit.map((a) => <tr key={a.id}><td>{new Date(a.created_at).toLocaleString()}</td><td>{a.action}</td><td>{a.entity_type}</td></tr>)}</tbody></table></div></section>
    </>
  );
}
