import {DatabaseSync} from 'node:sqlite';

const schema = `
CREATE TABLE IF NOT EXISTS request_limits(bucket TEXT PRIMARY KEY,hits INTEGER NOT NULL,expires BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS limits_expiry ON request_limits(expires);
CREATE TABLE IF NOT EXISTS signup_forms(id TEXT PRIMARY KEY,expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,salt TEXT,hash BYTEA,profile TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS guest_expiry(owner TEXT PRIMARY KEY REFERENCES users ON DELETE CASCADE,expires BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS guest_expiry_time ON guest_expiry(expires);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,owner TEXT REFERENCES users,expires BIGINT);
CREATE TABLE IF NOT EXISTS carts(owner TEXT PRIMARY KEY REFERENCES users,lines TEXT,version INTEGER);
CREATE TABLE IF NOT EXISTS previews(hash TEXT PRIMARY KEY,owner TEXT REFERENCES users,version INTEGER,expires BIGINT,stage INTEGER);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,owner TEXT REFERENCES users,snapshot TEXT,placed BIGINT,cancelled INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS orders_history ON orders(owner,placed DESC,id DESC);
CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner);
CREATE INDEX IF NOT EXISTS previews_owner ON previews(owner);
`;

export function sqlite(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys=ON;'+schema);
  const queries = {
    get:(sql,...args)=>db.prepare(sql).get(...args),
    run:(sql,...args)=>db.prepare(sql).run(...args),
    all:(sql,...args)=>db.prepare(sql).all(...args),
    lock:''
  };
  // Do not interleave asynchronous handlers on the same transaction.
  let queue = Promise.resolve();
  function transaction(fn) {
    const work = queue.then(async()=>{
      db.exec('BEGIN IMMEDIATE');
      try {
        const result=await fn(queries);
        db.exec('COMMIT');
        return result;
      } catch(e) { db.exec('ROLLBACK'); throw e }
    });
    queue=work.catch(()=>{});
    return work;
  }
  return {transaction,close:()=>db.close()};
}

export async function postgres(connectionString) {
  const {Pool}=await import('pg');
  const pool=new Pool({connectionString,max:5,connectionTimeoutMillis:10000});
  pool.on('error',()=>console.error('Database connection dropped'));
  await pool.query(schema);
  async function transaction(fn) {
    const client=await pool.connect();
    // Only static SQL in commerce.mjs uses '?' for bound parameters.
    function query(sql,args) {
      let index=0;
      return client.query(sql.replace(/\?/g,()=>'$'+(++index)),args);
    }
    try {
      await client.query('BEGIN');
      const result=await fn({
        get:async(sql,...args)=>(await query(sql,args)).rows[0],
        run:async(sql,...args)=>({changes:(await query(sql,args)).rowCount}),
        all:async(sql,...args)=>(await query(sql,args)).rows,
        lock:' FOR UPDATE OF users'
      });
      await client.query('COMMIT');
      return result;
    } catch(e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {client.release()}
  }
  return {transaction,close:()=>pool.end()};
}
