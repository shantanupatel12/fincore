// Creates demo users (one per role), wallets and some history. Safe to run again.
// The demo password comes from SEED_DEMO_PASSWORD (12+ chars). It is never printed and never stored in git.
import { getPool, closePool, withTx } from '../src/lib/db.js';
import { hashPassword } from '../src/lib/password.js';
import { ensureSystemAccounts, postEntry, transfer } from '../src/ledger/engine.js';
import { migrate } from './migrate.js';

const password = process.env.SEED_DEMO_PASSWORD;
if (!password || password.length < 12) {
  console.error('Set SEED_DEMO_PASSWORD (at least 12 characters) in your environment or .env first.');
  process.exit(1);
}

const DEMO = [
  ['customer', 'alice@fincore.demo', 'Alice Customer'],
  ['customer', 'bob@fincore.demo', 'Bob Customer'],
  ['support_agent', 'support@fincore.demo', 'Sam Support'],
  ['operations_analyst', 'ops@fincore.demo', 'Olivia Ops'],
  ['finance_admin', 'finance@fincore.demo', 'Fiona Finance'],
  ['platform_admin', 'admin@fincore.demo', 'Adam Admin'],
];

const pool = getPool();
try {
  await migrate();
  const hash = hashPassword(password);
  const ids = {};
  for (const [role, email, name] of DEMO) {
    const { rows } = await pool.query(
      `INSERT INTO users(email, full_name, password_hash, role) VALUES ($1,$2,$3,$4)
       ON CONFLICT (email) DO UPDATE SET password_hash=EXCLUDED.password_hash, role=EXCLUDED.role, token_version=users.token_version+1
       RETURNING id`, [email, name, hash, role]);
    ids[email] = rows[0].id;
  }
  await withTx((c) => ensureSystemAccounts(c));
  const external = (await pool.query("SELECT id FROM accounts WHERE kind='external' AND currency='INR'")).rows[0].id;

  const wallets = {};
  for (const email of ['alice@fincore.demo', 'bob@fincore.demo']) {
    const { rows } = await pool.query("SELECT id FROM accounts WHERE owner_user_id=$1 AND kind='wallet' ORDER BY created_at LIMIT 1", [ids[email]]);
    wallets[email] = rows[0]?.id
      ?? (await pool.query("INSERT INTO accounts(owner_user_id, kind, name, currency) VALUES ($1,'wallet','Main wallet','INR') RETURNING id", [ids[email]])).rows[0].id;
  }
  const { rows: bal } = await pool.query("SELECT count(*)::int AS n FROM ledger_entries WHERE account_id=$1", [wallets['alice@fincore.demo']]);
  if (bal[0].n === 0) {
    await withTx((c) => postEntry(c, { kind: 'deposit', fromId: external, toId: wallets['alice@fincore.demo'], amount: '5000.0000', actor: null, reference: 'Demo opening deposit' }));
    await pool.query('INSERT INTO beneficiaries(owner_user_id, account_id, nickname) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [ids['alice@fincore.demo'], wallets['bob@fincore.demo'], 'Bob']);
    for (const amt of ['250.0000', '99.5000', '40.2500']) {
      await transfer({ actor: { id: ids['alice@fincore.demo'], role: 'customer' }, fromAccountId: wallets['alice@fincore.demo'], toAccountId: wallets['bob@fincore.demo'], amount: amt, reference: 'Demo transfer', idempotencyKey: `seed-${amt}-v1` });
    }
  }
  console.log(`Seeded ${DEMO.length} demo accounts (alice, bob, support, ops, finance, admin @fincore.demo) with demo wallets and history.`);
} catch (err) {
  console.error('Seed failed:', err.message || err);
  process.exitCode = 1;
} finally { await closePool(); }
