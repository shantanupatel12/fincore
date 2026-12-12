// Gives every test run a clean schema, then applies all migrations.
import pg from 'pg';
import { migrate } from '../scripts/migrate.js';

export default async function setup() {
  const url = process.env.DATABASE_URL || 'postgres://postgres@localhost:5433/fincore_test';
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await client.end();
  await migrate(url);
}
