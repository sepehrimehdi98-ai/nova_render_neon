'use strict';

require('./load-env');

let pool, poolTarget;
function showcaseError(reason) {
  return Object.assign(new Error('Showcase database configuration refused: ' + reason), {code:'SHOWCASE_DATABASE_REFUSED'});
}
function verifiedUrl(value) {
  let parsed, database;
  try {
    parsed = new URL(value);
    database = decodeURIComponent(parsed.pathname.slice(1));
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !parsed.hostname ||
        !parsed.username || !database || database.includes('/') || parsed.hash) throw Error();
    // pg-connection-string can allow query parameters to override URI host/database.
    const allowed = new Set(['sslmode','ssl','sslcert','sslkey','sslrootcert','channel_binding']);
    for (const [key] of parsed.searchParams) if (!allowed.has(key)) throw Error();
  } catch { throw showcaseError('invalid PostgreSQL URL or unsupported URI option.'); }
  const host = parsed.hostname.toLowerCase().replace(/\.$/,'').replace(/-pooler(?=\.)/,'');
  return { parsed, identity: JSON.stringify([host, parsed.port || '5432', database]) };
}
function databaseTarget(env=process.env) {
  const active = env.NOVA_SHOWCASE_ACTIVE ?? 'false';
  if (!['true','false'].includes(active)) throw showcaseError('NOVA_SHOWCASE_ACTIVE must be true or false.');
  if (active === 'false') return {showcaseActive:false,url:env.DATABASE_URL};
  if (!env.DATABASE_URL || !env.NOVA_SHOWCASE_DATABASE_URL) throw showcaseError('both original and dedicated database URLs are required.');
  if (env.NOVA_DEMO_MODE === 'true') throw showcaseError('local demo authentication is incompatible with a persistent showcase.');
  const original=verifiedUrl(env.DATABASE_URL), showcase=verifiedUrl(env.NOVA_SHOWCASE_DATABASE_URL);
  if (original.identity === showcase.identity) throw showcaseError('the showcase must target a distinct database.');
  return {showcaseActive:true,url:showcase.parsed.toString()};
}
function guardedShowcasePool(raw) {
  let checked;
  function verify() {
    // Read-only, before even schema migration, bootstrap or worker activity.
    return checked ||= (async () => {
      try {
        const {rows}=await raw.query("SELECT d.details_json FROM nova_audit a JOIN nova_audit_details d ON d.audit_id=a.id WHERE a.action='showcase.seed' LIMIT 2");
        const marker=rows.length===1 && JSON.parse(rows[0].details_json);
        if (!marker || marker.synthetic!==true || marker.dataset!=='nova-showcase-v1') throw Error();
      } catch { throw showcaseError('dedicated synthetic seed marker could not be verified. No changes were made.'); }
    })();
  }
  return {
    options:raw.options,
    async query(...args){await verify();return raw.query(...args)},
    async connect(...args){await verify();return raw.connect(...args)},
    end(...args){return raw.end(...args)}
  };
}
function getPool() {
  const target=databaseTarget();
  if (pool) {
    if(target.url!==poolTarget.url || target.showcaseActive!==poolTarget.showcaseActive) throw showcaseError('database changed; restart the process.');
    return pool;
  }
  if (!target.url) {
    const error = new Error('DATABASE_URL is required for persistent backend storage.');
    error.code = 'DATABASE_NOT_CONFIGURED';
    throw error;
  }
  // Lazy loading lets the UI and offline tests run without opening a DB connection.
  const { Pool } = require('pg');
  const sslMode = process.env.DATABASE_SSL || 'require';
  if (!['require', 'verify-full', 'disable'].includes(sslMode)) {
    const error = new Error('DATABASE_SSL must be require, verify-full, or disable.');
    error.code = 'INVALID_DATABASE_SSL_MODE';
    throw error;
  }
  if ((process.env.NODE_ENV === 'production' || process.env.VERCEL) && sslMode === 'disable') {
    const error = new Error('DATABASE_SSL=disable is forbidden in production.');
    error.code = 'INSECURE_DATABASE_TRANSPORT';
    throw error;
  }
  const ca = process.env.DATABASE_CA_CERT;
  // pg connection-string SSL parameters can override the explicit TLS object.
  const connection = new URL(target.url);
  for (const key of ['sslmode','sslcert','sslkey','sslrootcert','ssl']) connection.searchParams.delete(key);
  const poolMax = Number(process.env.DATABASE_POOL_MAX || (process.env.VERCEL ? 1 : 5));
  if (!Number.isInteger(poolMax) || poolMax < 1 || poolMax > 50) throw Object.assign(new Error('DATABASE_POOL_MAX must be an integer from 1 to 50.'), {code:'INVALID_DATABASE_POOL_MAX'});
  const raw = new Pool({
    connectionString: connection.toString(),
    statement_timeout: 15000,
    query_timeout: 20000,
    idle_in_transaction_session_timeout: 20000,
    // Budget this limit across every web replica and background worker.
    max: poolMax,
    application_name: process.env.DATABASE_APPLICATION_NAME || 'nova',
    keepAlive: true,
    lock_timeout: 5000,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    ssl: sslMode === 'disable' ? false : { rejectUnauthorized: true, ...(ca ? { ca } : {}) }
  });
  raw.on('error', error => console.error('Unexpected PostgreSQL pool error:', /^[A-Z0-9_]{2,40}$/.test(error.code || '') ? error.code : 'DATABASE_UNAVAILABLE'));
  poolTarget=target;
  pool=target.showcaseActive?guardedShowcasePool(raw):raw;
  return pool;
}

async function query(text, values = []) {
  return getPool().query(text, values);
}

async function transaction(work) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { getPool, query, transaction, databaseTarget };
