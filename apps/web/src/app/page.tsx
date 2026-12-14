'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, loadToken, money, newKey, setToken, setUnauthorizedHandler } from '@/lib/api';
import { DemoAccess, DemoState, DemoStatus, ROLE_LABEL } from '@/components/DemoAccess';

type Tab = 'wallet' | 'payments' | 'disputes' | 'assistant' | 'ops';
const OPS_ROLES = ['operations_analyst', 'finance_admin', 'platform_admin'];

function Msg({ e, ok }: { e?: string; ok?: string }) {
  return (<>{e && <p className="err" role="alert">{e}</p>}{ok && <p className="okmsg" role="status">{ok}</p>}</>);
}
const errText = (e: unknown) => (e instanceof ApiError ? `${e.message}${e.requestId ? ` (ref ${e.requestId.slice(0, 8)})` : ''}` : 'Something went wrong');

export default function Home() {
  const [user, setUser] = useState<any>(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('wallet');
  const [expired, setExpired] = useState(false);
  const [switchErr, setSwitchErr] = useState('');
  const [demo, setDemo] = useState<DemoState>({ enabled: false, personas: [] });
  const [demoStatus, setDemoStatus] = useState<DemoStatus>('loading');
  const loadDemo = useCallback(() => {
    setDemoStatus('loading');
    api<DemoState>('/auth/demo')
      .then((d) => { setDemo(d); setDemoStatus('ready'); })
      .catch(() => setDemoStatus('error'));
  }, []);
  useEffect(() => { loadDemo(); }, [loadDemo]);

  const demoSignIn = async (persona: string) => {
    setSwitchErr('');
    const r = await api('/auth/demo-login', { method: 'POST', body: { persona } });
    setToken(r.accessToken);
    setExpired(false);
    setTab('wallet');
    setUser(r.user);
  };

  useEffect(() => {
    setUnauthorizedHandler(() => { setUser(null); setExpired(true); setTab('wallet'); });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    if (!loadToken()) { setReady(true); return; }
    api('/auth/me').then((r) => setUser(r.user)).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);

  if (!ready) return <main><p className="muted">Loading…</p></main>;
  if (!user) {
    return (
      <main>
        <Login
          onDone={(u) => { setExpired(false); setSwitchErr(''); setTab('wallet'); setUser(u); }}
          onClearExpired={() => setExpired(false)}
          expired={expired}
          demo={demo}
          demoStatus={demoStatus}
          onRetryDemo={loadDemo}
          onDemo={demoSignIn}
        />
      </main>
    );
  }

  const canOps = OPS_ROLES.includes(user.role);
  // Demo accounts are shared, so signing out only clears this browser instead of revoking everyone's session.
  const isDemo = String(user.email || '').endsWith('@fincore.demo');
  const tabs: [Tab, string][] = [
    ['wallet', 'Wallet'],
    ['payments', 'Payments'],
    ['disputes', 'Disputes'],
    ...(user.role === 'customer' ? [['assistant', 'Assistant'] as [Tab, string]] : []),
    ...(canOps ? [['ops', 'Operations'] as [Tab, string]] : []),
  ];

  const signOut = () => {
    // Fire best-effort server revocation (reads token synchronously before setToken(null)), then clear local session immediately.
    if (!isDemo) {
      api('/auth/logout-all', { method: 'POST' }).catch(() => undefined);
    }
    setToken(null);
    setExpired(false);
    setSwitchErr('');
    setTab('wallet');
    setUser(null);
  };

  return (
    <main>
      <div className="bar">
        <div><h1>FinCore</h1><span className="muted">{user.full_name || user.fullName} · <span className="pill">{ROLE_LABEL[user.role] || user.role}</span></span></div>
        <div className="bar-actions">
          {demo.enabled && isDemo && (
            <>
              <label htmlFor="switch" className="sr">Switch demo account</label>
              <select
                id="switch"
                className="switch"
                value=""
                onChange={(e) => {
                  const persona = e.target.value;
                  if (persona) demoSignIn(persona).catch((err) => setSwitchErr(errText(err)));
                }}
              >
                <option value="">Switch demo account…</option>
                {demo.personas.map((p) => (
                  <option key={p.key} value={p.key}>{p.name} · {ROLE_LABEL[p.role] || p.role}</option>
                ))}
              </select>
            </>
          )}
          <button type="button" className="ghost" onClick={signOut}>Sign out</button>
        </div>
      </div>
      <Msg e={switchErr} />
      <div className="banner" role="note">Simulated money only. This is a learning project: no real payment provider, no real funds.</div>
      <nav className="tabs" aria-label="Main navigation" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>
        ))}
      </nav>
      {tab === 'wallet' && <Wallet key={user.id} user={user} />}
      {tab === 'payments' && <Payments key={user.id} user={user} />}
      {tab === 'disputes' && <Disputes key={user.id} user={user} />}
      {tab === 'assistant' && user.role === 'customer' && <Assistant key={user.id} />}
      {tab === 'ops' && canOps && <Ops key={user.id} />}
    </main>
  );
}

function Login({ onDone, onClearExpired, expired, demo, demoStatus, onRetryDemo, onDemo }: {
  onDone: (u: any) => void;
  onClearExpired: () => void;
  expired?: boolean;
  demo: DemoState;
  demoStatus: DemoStatus;
  onRetryDemo: () => void;
  onDemo: (persona: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [f, setF] = useState({ email: '', password: '', fullName: '', code: '' });
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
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
        {mfaToken ? (
          <>
            <label htmlFor="code">6-digit code (simulated MFA)</label>
            <input id="code" inputMode="numeric" pattern="\d{6}" maxLength={6} value={f.code} onChange={set('code')} required />
          </>
        ) : (
          <>
            {mode === 'register' && (
              <>
                <label htmlFor="fullName">Full name</label>
                <input id="fullName" minLength={2} maxLength={100} value={f.fullName} onChange={set('fullName')} required />
              </>
            )}
            <label htmlFor="email">Email</label>
            <input id="email" type="email" value={f.email} onChange={set('email')} required autoComplete="username" />
            <label htmlFor="password">{mode === 'register' ? 'Password (minimum 10 characters)' : 'Password'}</label>
            <input
              id="password"
              type="password"
              value={f.password}
              onChange={set('password')}
              required
              minLength={mode === 'register' ? 10 : 1}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
          </>
        )}
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Please wait…' : mfaToken ? 'Verify' : mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      <Msg e={err || (expired ? 'Your session expired. Please sign in again.' : '')} />
      {mode === 'login' && !mfaToken && (
        <DemoAccess mode={mode} demo={demo} status={demoStatus} busy={busy} onSelect={tryDemo} onRetry={onRetryDemo} />
      )}
      {!mfaToken && (
        <p className="muted">
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setErr('');
              onClearExpired();
            }}
          >
            {mode === 'login' ? 'Create an account' : 'I already have an account'}
          </button>
        </p>
      )}
    </div>
  );
}

function useAccounts() {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const reload = useCallback(async () => {
    try { setAccounts((await api('/accounts?limit=100')).data); setErr(''); } catch (e) { setErr(errText(e)); }
  }, []);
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
  const [benMsg, setBenMsg] = useState<{ e?: string; ok?: string }>({});
  const [walletName, setWalletName] = useState('');
  const [ben, setBen] = useState({ accountId: '', nickname: '' });
  const [pw, setPw] = useState('');
  const [needStepUp, setNeedStepUp] = useState(false);
  const [busySend, setBusySend] = useState(false);
  const [busyBen, setBusyBen] = useState(false);
  const [busyWallet, setBusyWallet] = useState(false);
  const [statement, setStatement] = useState<any>(null);

  useEffect(() => {
    if (!mine.length) { if (sel) setSel(''); return; }
    if (!mine.some((a) => a.id === sel)) setSel(mine[0].id);
  }, [mine, sel]);

  const refresh = useCallback(async () => {
    try {
      const benReq = api('/beneficiaries').then((r) => setBens(r.data));
      const txReq = sel ? api(`/accounts/${sel}/transactions?limit=20`).then((r) => setTxs(r.data)) : Promise.resolve(setTxs([]));
      await Promise.all([benReq, txReq]);
    } catch { /* shown elsewhere */ }
  }, [sel]);
  useEffect(() => { refresh(); }, [refresh]);

  const createWallet = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg({}); setBusyWallet(true);
    try {
      const r = await api('/accounts', { method: 'POST', body: walletName.trim() ? { name: walletName.trim() } : {} });
      setWalletName('');
      setSel(r.account.id);
      setMsg({ ok: `Wallet "${r.account.name}" created.` });
      await reload();
    } catch (e) { setMsg({ e: errText(e) }); } finally { setBusyWallet(false); }
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg({}); setBusySend(true);
    try {
      let reauth: string | undefined;
      if (needStepUp) reauth = (await api('/auth/reauth', { method: 'POST', body: { password: pw } })).reauthToken;
      const r = await api('/transfers', {
        method: 'POST',
        key,
        reauth,
        body: { fromAccountId: sel, toAccountId: form.to, amount: form.amount, reference: form.reference || undefined },
      });
      setMsg({ ok: r.replayed ? 'This request was already processed; no money moved twice.' : 'Transfer completed (simulated).' });
      setKey(newKey()); setForm({ to: '', amount: '', reference: '' }); setPw(''); setNeedStepUp(false);
      await reload(); await refresh();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'STEP_UP_REQUIRED') {
        setNeedStepUp(true);
        setMsg({ e: 'Large transfer: please re-enter your password to confirm.' });
      } else {
        setMsg({ e: errText(e) });
      }
    } finally { setBusySend(false); }
  };

  const addBen = async (e: React.FormEvent) => {
    e.preventDefault(); setBenMsg({}); setBusyBen(true);
    try {
      await api('/beneficiaries', { method: 'POST', body: ben });
      setBen({ accountId: '', nickname: '' });
      await refresh();
      setBenMsg({ ok: 'Beneficiary saved.' });
    } catch (e) { setBenMsg({ e: errText(e) }); } finally { setBusyBen(false); }
  };

  const removeBen = async (id: string) => {
    setBenMsg({});
    try {
      await api(`/beneficiaries/${id}`, { method: 'DELETE' });
      await refresh();
      setBenMsg({ ok: 'Beneficiary removed.' });
    } catch (e) { setBenMsg({ e: errText(e) }); }
  };

  const viewStatement = async () => {
    if (!sel) return;
    setMsg({});
    try {
      const day = new Date().toISOString().slice(0, 10);
      const s = await api(`/accounts/${sel}/statement?from=2020-01-01&to=${day}`);
      setStatement(s);
    } catch (e) { setMsg({ e: errText(e) }); }
  };

  const wallet = mine.find((a) => a.id === sel);
  const otherWallets = mine.filter((a) => a.id !== sel);
  const hasRecipients = bens.length > 0 || otherWallets.length > 0;

  return (
    <>
      <Msg e={err} />
      <div className="grid">
        <section className="card" aria-label="Balance">
          <h2>Balance</h2>
          {mine.length > 1 && (
            <select aria-label="Choose wallet" value={sel} onChange={(e) => { setSel(e.target.value); setStatement(null); }}>
              {mine.map((a) => <option key={a.id} value={a.id}>{a.name} ({money(a.balance, a.currency)})</option>)}
            </select>
          )}
          <div className="balance">{wallet ? money(wallet.balance, wallet.currency) : '—'}</div>
          <div className="muted">Wallet ID (share to receive money): <code>{sel || 'No wallet yet'}</code></div>
          {mine.length < 5 && (
            <form onSubmit={createWallet} style={{ marginTop: 12 }}>
              <label htmlFor="wname">New wallet name (optional, max 5 wallets)</label>
              <input id="wname" maxLength={60} placeholder="e.g. Savings" value={walletName} onChange={(e) => setWalletName(e.target.value)} />
              <button type="submit" className="ghost" style={{ marginTop: 8 }} disabled={busyWallet}>
                {busyWallet ? 'Creating…' : 'Create wallet'}
              </button>
            </form>
          )}
        </section>
        <section className="card" aria-label="Send money">
          <h2>Send money</h2>
          <form onSubmit={send}>
            <label htmlFor="to">To (saved beneficiary or your own wallet)</label>
            <select id="to" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} required>
              <option value="">Choose…</option>
              {bens.map((b) => <option key={b.id} value={b.account_id}>{b.nickname}</option>)}
              {otherWallets.map((a) => <option key={a.id} value={a.id}>My {a.name}</option>)}
              {!hasRecipients && <option value="" disabled>No recipients yet — add a beneficiary or create a 2nd wallet</option>}
            </select>
            <label htmlFor="amount">Amount (up to 4 decimals)</label>
            <input
              id="amount"
              inputMode="decimal"
              pattern="\d{1,16}(\.\d{1,4})?"
              value={form.amount}
              onChange={(e) => { setForm({ ...form, amount: e.target.value }); if (needStepUp) setNeedStepUp(false); }}
              required
            />
            <label htmlFor="ref">Reference (optional)</label>
            <input id="ref" maxLength={140} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
            {needStepUp && (<><label htmlFor="pw">Confirm password</label><input id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required /></>)}
            <button type="submit" className="primary" disabled={!sel || !hasRecipients || busySend}>
              {busySend ? 'Sending…' : 'Send'}
            </button>
          </form>
          <p className="muted">Each attempt has an idempotency key, so a double click cannot send twice.</p>
          <Msg e={msg.e} ok={msg.ok} />
        </section>
      </div>
      <section className="card" aria-label="Beneficiaries">
        <h2>Beneficiaries</h2>
        <form onSubmit={addBen}>
          <div className="grid">
            <div><label htmlFor="bacc">Their wallet ID</label><input id="bacc" value={ben.accountId} onChange={(e) => setBen({ ...ben, accountId: e.target.value })} required /></div>
            <div><label htmlFor="bnick">Nickname</label><input id="bnick" value={ben.nickname} onChange={(e) => setBen({ ...ben, nickname: e.target.value })} required maxLength={80} /></div>
          </div>
          <button type="submit" className="ghost" style={{ marginTop: 8 }} disabled={busyBen}>
            {busyBen ? 'Saving…' : 'Save beneficiary'}
          </button>
        </form>
        <Msg e={benMsg.e} ok={benMsg.ok} />
        {bens.length ? (
          <div className="row-actions" style={{ marginTop: 8 }}>
            {bens.map((b) => (
              <span key={b.id} className="pill">
                {b.nickname}{' '}
                <button type="button" className="ghost" style={{ padding: '0 4px', border: 0 }} aria-label={`Remove ${b.nickname}`} onClick={() => removeBen(b.id)}>×</button>
              </span>
            ))}
          </div>
        ) : <p className="muted">No beneficiaries yet.</p>}
      </section>
      <section className="card" aria-label="Transaction history">
        <h2>Transaction history</h2>
        <div className="scroll"><table>
          <thead><tr><th>ID</th><th>When</th><th>Type</th><th>Status</th><th>Reference</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
          <tbody>
            {txs.map((t) => (<tr key={t.id}><td><code title={t.id}>{String(t.id).slice(0, 8)}</code></td><td>{new Date(t.created_at).toLocaleString()}</td><td>{t.kind}</td><td><span className="pill">{t.state}</span></td><td>{t.reference || ''}</td>
              <td className={t.direction} style={{ textAlign: 'right' }}>{t.direction === 'in' ? '+' : '-'}{money(t.amount, t.currency)}</td></tr>))}
            {!txs.length && <tr><td colSpan={6} className="muted">No transactions yet.</td></tr>}
          </tbody>
        </table></div>
        {sel && (
          <p className="muted">
            <button type="button" className="ghost" onClick={viewStatement}>View statement summary</button>
          </p>
        )}
        {statement && (
          <div className="card" style={{ marginTop: 8 }}>
            <strong>Statement ({statement.period.from} to {statement.period.to})</strong>:{' '}
            Opening {money(statement.openingBalance, statement.account.currency)} · Closing {money(statement.closingBalance, statement.account.currency)} · {statement.lines.length} entries{' '}
            <button type="button" className="ghost" onClick={() => setStatement(null)}>Hide</button>
          </div>
        )}
      </section>
    </>
  );
}

function Payments({ user }: { user: any }) {
  const { accounts, reload, err } = useAccounts();
  const wallets = accounts
    .filter((a) => a.kind === 'wallet')
    .sort((a, b) => Number(b.owner_user_id === user.id) - Number(a.owner_user_id === user.id));
  const [acc, setAcc] = useState('');
  const [amt, setAmt] = useState('');
  const [intent, setIntent] = useState<any>(null);
  const [msg, setMsg] = useState<{ e?: string; ok?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!wallets.length) { if (acc) setAcc(''); return; }
    if (!wallets.some((w) => w.id === acc)) setAcc(wallets[0].id);
  }, [wallets, acc]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg({}); setBusy(true);
    try {
      setIntent((await api('/payment-intents', { method: 'POST', body: { accountId: acc, amount: amt } })).paymentIntent);
      setMsg({ ok: 'Payment intent created (simulated).' });
    } catch (e) { setMsg({ e: errText(e) }); } finally { setBusy(false); }
  };

  const simulate = async (event: string, eventId?: string) => {
    setMsg({}); setBusy(true);
    try {
      const r = await api(`/dev/payment-intents/${intent.id}/simulate`, { method: 'POST', body: { event, eventId } });
      setMsg({ ok: `${event}: ${r.duplicate ? 'duplicate ignored (replay protection)' : r.outcome}` });
      setIntent((await api(`/payment-intents/${intent.id}`)).paymentIntent ?? intent);
      await reload();
    } catch (e) { setMsg({ e: errText(e) }); } finally { setBusy(false); }
  };

  return (
    <section className="card">
      <h2>Add money (simulated payment)</h2>
      <Msg e={err} />
      <form onSubmit={create}>
        <label htmlFor="pacc">Wallet</label>
        <select id="pacc" value={acc} onChange={(e) => setAcc(e.target.value)} required>
          {wallets.length ? (
            wallets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}{a.owner_user_id === user.id ? '' : ` · ${String(a.id).slice(0, 8)}`} ({money(a.balance, a.currency)})
              </option>
            ))
          ) : (
            <option value="">No wallets available — create one in the Wallet tab</option>
          )}
        </select>
        <label htmlFor="pamt">Amount (up to 4 decimals)</label>
        <input id="pamt" inputMode="decimal" pattern="\d{1,16}(\.\d{1,4})?" value={amt} onChange={(e) => setAmt(e.target.value)} required />
        <button type="submit" className="primary" disabled={!acc || busy}>{busy ? 'Creating…' : 'Create payment intent'}</button>
      </form>
      {intent && (<div style={{ marginTop: 12 }}>
        <p>Intent <code>{intent.provider_ref}</code> · status <span className="pill">{intent.status}</span> · {money(intent.amount, intent.currency)}</p>
        <p className="muted">Demo provider controls. They send a correctly signed webhook (HMAC) to the server.</p>
        <button type="button" className="ghost" disabled={busy} onClick={() => simulate('payment.succeeded', `evt_demo_${intent.id.slice(0, 8)}`)}>Provider: payment succeeded</button>{' '}
        <button type="button" className="ghost" disabled={busy} onClick={() => simulate('payment.succeeded', `evt_demo_${intent.id.slice(0, 8)}`)}>Replay the same event</button>{' '}
        <button type="button" className="ghost" disabled={busy} onClick={() => simulate('settlement.failed')}>Provider: settlement failed</button>
      </div>)}
      <Msg e={msg.e} ok={msg.ok} />
    </section>
  );
}

function Disputes({ user }: { user: any }) {
  const [rows, setRows] = useState<any[]>([]);
  const [transfers, setTransfers] = useState<any[]>([]);
  const [f, setF] = useState({ transactionId: '', reason: '' });
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState<{ e?: string; ok?: string }>({});
  const [busy, setBusy] = useState(false);
  const canDecide = ['finance_admin', 'platform_admin'].includes(user.role);
  const canReview = ['support_agent', 'finance_admin', 'platform_admin'].includes(user.role);

  const load = useCallback(async () => {
    try { setRows((await api('/disputes')).data); } catch (e) { setMsg({ e: errText(e) }); }
    if (user.role === 'customer') {
      try {
        const accs = (await api('/accounts?limit=100')).data.filter((a: any) => a.owner_user_id === user.id && a.kind === 'wallet');
        const lists = await Promise.all(accs.map((a: any) => api(`/accounts/${a.id}/transactions?limit=50`).then((r) => r.data).catch(() => [])));
        const seen = new Set<string>();
        const txList: any[] = [];
        for (const t of lists.flat()) {
          if (t.kind === 'transfer' && !seen.has(t.id)) { seen.add(t.id); txList.push(t); }
        }
        setTransfers(txList);
      } catch { /* optional helper */ }
    }
  }, [user.id, user.role]);
  useEffect(() => { load(); }, [load]);

  const decide = async (id: string, status: 'investigating' | 'resolved_refund' | 'rejected') => {
    setMsg({}); setBusy(true);
    try {
      let reauth: string | undefined;
      if (status === 'resolved_refund') {
        if (!pw) { setMsg({ e: 'A refund needs your password again (step-up check). Type it in the box above the table.' }); return; }
        reauth = (await api('/auth/reauth', { method: 'POST', body: { password: pw } })).reauthToken;
      }
      await api(`/disputes/${id}`, { method: 'PATCH', body: { status, note: 'Updated from the dashboard' }, reauth });
      if (status === 'resolved_refund') setPw('');
      setMsg({ ok: status === 'resolved_refund' ? 'Refund approved. The money was returned through a new ledger entry.' : `Dispute marked ${status}.` });
      await load();
    } catch (e) { setMsg({ e: errText(e) }); } finally { setBusy(false); }
  };

  const open = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg({}); setBusy(true);
    try {
      await api('/disputes', { method: 'POST', body: f });
      setF({ transactionId: '', reason: '' });
      setMsg({ ok: 'Dispute opened. Staff will review it.' });
      await load();
    } catch (e) { setMsg({ e: errText(e) }); } finally { setBusy(false); }
  };

  return (
    <>
      {user.role === 'customer' && (
        <section className="card">
          <h2>Dispute a transaction</h2>
          <form onSubmit={open}>
            {transfers.length > 0 && (
              <>
                <label htmlFor="dtx-pick">Pick a recent transfer</label>
                <select id="dtx-pick" value={f.transactionId} onChange={(e) => setF({ ...f, transactionId: e.target.value })}>
                  <option value="">Choose a transfer (or paste ID below)…</option>
                  {transfers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {String(t.id).slice(0, 8)} · {money(t.amount, t.currency)} · {t.reference || t.state}
                    </option>
                  ))}
                </select>
              </>
            )}
            <label htmlFor="dtx">Transaction ID (from your history)</label>
            <input id="dtx" value={f.transactionId} onChange={(e) => setF({ ...f, transactionId: e.target.value })} required />
            <label htmlFor="drs">What went wrong?</label>
            <textarea id="drs" rows={3} minLength={5} maxLength={500} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} required />
            <button type="submit" className="primary" disabled={busy}>{busy ? 'Opening…' : 'Open dispute'}</button>
          </form>
        </section>
      )}
      <section className="card"><h2>Disputes</h2><Msg e={msg.e} ok={msg.ok} />
        {canDecide && (<div><label htmlFor="dpw">Your password (only needed to approve a refund, a step-up security check)</label><input id="dpw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>)}
        <div className="scroll"><table><thead><tr><th>Opened</th><th>Transaction</th><th>Status</th><th>Reason</th>{user.role !== 'customer' && <th>Actions</th>}</tr></thead><tbody>
          {rows.map((d) => (<tr key={d.id}><td>{new Date(d.created_at).toLocaleDateString()}</td><td><code>{String(d.transaction_id).slice(0, 8)}</code></td><td><span className="pill">{d.status}</span></td><td>{d.reason}</td>
            {user.role !== 'customer' && (<td>{['open', 'investigating'].includes(d.status) && canReview ? (<span className="row-actions">
              {d.status === 'open' && <button type="button" className="ghost" disabled={busy} onClick={() => decide(d.id, 'investigating')}>Investigate</button>}
              {canDecide && <button type="button" className="ghost" disabled={busy} onClick={() => decide(d.id, 'resolved_refund')}>Refund</button>}
              {canDecide && <button type="button" className="ghost" disabled={busy} onClick={() => decide(d.id, 'rejected')}>Reject</button>}
            </span>) : <span className="muted">-</span>}</td>)}
          </tr>))}
          {!rows.length && <tr><td colSpan={user.role !== 'customer' ? 5 : 4} className="muted">No disputes.</td></tr>}
        </tbody></table></div>
        {user.role !== 'customer' && !canDecide && <p className="muted">Only finance admins and platform admins can approve a refund or reject a dispute.</p>}
      </section>
    </>
  );
}

function Assistant() {
  const [text, setText] = useState('');
  const [log, setLog] = useState<{ who: 'you' | 'ai'; text: string; proposal?: any }[]>([]);
  const [err, setErr] = useState(''); const [pw, setPw] = useState(''); const [busy, setBusy] = useState(false);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    const m = text;
    try {
      const r = await api('/ai/chat', { method: 'POST', body: { message: m } });
      setText('');
      setLog((l) => [...l, { who: 'you', text: m }, { who: 'ai', text: r.answer, proposal: r.proposal }]);
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };

  const decide = async (id: string, approve: boolean) => {
    setErr(''); setBusy(true);
    try {
      if (approve) {
        const t = (await api('/auth/reauth', { method: 'POST', body: { password: pw } })).reauthToken;
        await api(`/ai/proposals/${id}/approve`, { method: 'POST', reauth: t });
      } else {
        await api(`/ai/proposals/${id}/reject`, { method: 'POST' });
      }
      setLog((l) => l.map((x) => (x.proposal?.id === id ? { ...x, proposal: { ...x.proposal, status: approve ? 'executed' : 'rejected' } } : x)));
      setPw('');
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };

  return (
    <section className="card">
      <h2>Assistant</h2>
      <p className="muted">AI-generated answers from a deterministic mock model. It can read your balance and transactions, and propose a transfer. It can never move money: you must approve.</p>
      {log.map((m, i) => (<div key={i} style={{ margin: '8px 0' }}><strong>{m.who === 'you' ? 'You' : 'Assistant (AI-generated)'}:</strong> {m.text}
        {m.proposal && (<div className="card" style={{ marginTop: 6 }}>Proposal: send {m.proposal.arguments.amount} · status <span className="pill">{m.proposal.status}</span>
          {m.proposal.status === 'pending' && (<div><label htmlFor={`pw${i}`}>Confirm password to approve</label><input id={`pw${i}`} type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
            <button type="button" className="primary" onClick={() => decide(m.proposal.id, true)} disabled={!pw || busy}>Approve</button>{' '}
            <button type="button" className="ghost" onClick={() => decide(m.proposal.id, false)} disabled={busy}>Reject</button></div>)}</div>)}
      </div>))}
      <form onSubmit={ask}><label htmlFor="ask">Ask (try “what is my balance?” or “send 50 to Bob”)</label><input id="ask" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} required /><button type="submit" className="primary" disabled={busy}>{busy ? 'Asking…' : 'Ask'}</button></form>
      <Msg e={err} />
    </section>
  );
}

function Ops() {
  const [health, setHealth] = useState<any>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [msg, setMsg] = useState<{ e?: string; ok?: string }>({});

  const load = useCallback(async () => {
    try {
      const [al, au, he] = await Promise.all([
        api('/risk-alerts'),
        api('/audit-log?limit=10'),
        api('/admin/ledger-health'),
      ]);
      setAlerts(al.data); setAudit(au.data); setHealth(he);
    } catch (e) { setMsg({ e: errText(e) }); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const reviewAlert = async (id: string, status: 'reviewed' | 'dismissed') => {
    setMsg({});
    try {
      await api(`/risk-alerts/${id}`, { method: 'PATCH', body: { status } });
      setMsg({ ok: `Alert marked ${status}.` });
      await load();
    } catch (e) { setMsg({ e: errText(e) }); }
  };

  return (
    <>
      <Msg e={msg.e} ok={msg.ok} />
      <section className="card"><h2>Ledger health</h2>{health ? <p>Entries balanced: <strong>{String(health.entriesBalanced)}</strong> · Accounts drifted from ledger: <strong>{health.accountsDriftedFromLedger}</strong> · Overall: <strong className={health.healthy ? 'in' : 'out'}>{health.healthy ? 'healthy' : 'PROBLEM'}</strong></p> : <p className="muted">Loading…</p>}</section>
      <section className="card"><h2>Risk alerts (for human review)</h2><div className="scroll"><table><thead><tr><th>Rule</th><th>Detail</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        {alerts.map((a) => (<tr key={a.id}><td>{a.rule}</td><td>{a.detail}</td><td><span className="pill">{a.status}</span></td>
          <td>{a.status === 'open' ? (<span className="row-actions">
            <button type="button" className="ghost" onClick={() => reviewAlert(a.id, 'reviewed')}>Review</button>
            <button type="button" className="ghost" onClick={() => reviewAlert(a.id, 'dismissed')}>Dismiss</button>
          </span>) : <span className="muted">-</span>}</td>
        </tr>))}
        {!alerts.length && <tr><td colSpan={4} className="muted">No alerts.</td></tr>}</tbody></table></div></section>
      <section className="card"><h2>Recent audit log</h2><div className="scroll"><table><thead><tr><th>When</th><th>Action</th><th>Entity</th></tr></thead><tbody>
        {audit.map((a) => <tr key={a.id}><td>{new Date(a.created_at).toLocaleString()}</td><td>{a.action}</td><td>{a.entity_type}</td></tr>)}
        {!audit.length && <tr><td colSpan={3} className="muted">No audit entries.</td></tr>}</tbody></table></div></section>
    </>
  );
}
