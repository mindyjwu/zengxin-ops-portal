/** 登入失敗限流（B1）：計數在資料庫，幾個實例共用；只算失敗；每個來源 IP 各算各的；限流壞了就不放行。 */
const request = require('supertest');
const { createDb } = require('../server/db');
const { createApp } = require('../server/app');
const { seed } = require('../server/seed');
const { createLoginLimiter } = require('../server/rate-limit');
const { loadConfig } = require('../server/config');

const SECRET = 'test-secret-test-secret-test-secret-00';
let db, n = 0;
beforeAll(async () => { db = await createDb(); await seed(db); });
afterAll(async () => { await db.close(); });
const ip = () => `198.51.100.${++n}`;                       // 每個測試用自己的來源 IP
const good = async () => ({ email: 'a@example.test', emailVerified: true, hd: 'corp.test' });
const bad = async () => { throw new Error('bad token'); };
const outsider = async () => ({ email: 'nobody@corp.test', emailVerified: true, hd: 'corp.test' });
const mk = (verify, over = {}, database = db) => createApp({ db: database, verifyGoogle: verify, config: { sessionSecret: SECRET, allowedDomain: 'corp.test', ...over } });
const post = (app, from, verifyBody = { idToken: 'x' }) => request(app).post('/auth/google').set('X-Forwarded-For', from).send(verifyBody);
const rows = key => db.query('SELECT n FROM login_failures WHERE key=$1', [key]).then(r => r.rows);

describe('the limiter itself', () => {
  test('counts per key, blocks at the maximum, and reports how long to wait', async () => {
    const L = createLoginLimiter(db, { max: 3, windowMs: 60_000 });
    expect((await L.check('k1')).blocked).toBe(false);
    expect([await L.fail('k1'), await L.fail('k1')]).toEqual([1, 2]);
    expect((await L.check('k1')).blocked).toBe(false);
    expect(await L.fail('k1')).toBe(3);
    const c = await L.check('k1'); expect(c.blocked).toBe(true); expect(c.retryAfterSec).toBeGreaterThan(0); expect(c.retryAfterSec).toBeLessThanOrEqual(60);
    expect((await L.check('k2')).blocked).toBe(false);                       // 別的 key 不受影響
  });
  test('a new window starts clean, and rows older than a day are cleaned up', async () => {
    const L = createLoginLimiter(db, { max: 2, windowMs: 60_000 });
    await L.fail('k3'); await L.fail('k3'); expect((await L.check('k3')).blocked).toBe(true);
    await db.query("UPDATE login_failures SET window_start = window_start - interval '1 hour' WHERE key='k3'");   // 把這一窗推到一小時前
    expect((await L.check('k3')).blocked).toBe(false);
    await db.query("UPDATE login_failures SET window_start = now() - interval '2 days' WHERE key='k3'"); await L.fail('other');
    expect(await rows('k3')).toEqual([]);
  });
  test('simultaneous failures are all counted (no lost updates)', async () => {
    const L = createLoginLimiter(db, { max: 1000, windowMs: 60_000 });
    await Promise.all(Array.from({ length: 25 }, () => L.fail('k4')));
    expect((await rows('k4'))[0].n).toBe(25);
  });
});

describe('login route', () => {
  test('failures are blocked at the limit with 429, Retry-After and a single audit entry', async () => {
    const app = mk(bad, { loginFailMax: 3 }), from = ip();
    expect([(await post(app, from)).status, (await post(app, from)).status, (await post(app, from)).status]).toEqual([401, 401, 401]);
    const r = await post(app, from); expect(r.status).toBe(429); expect(r.body.error).toBe('too_many_attempts'); expect(Number(r.headers['retry-after'])).toBeGreaterThan(0); expect(r.body.retryAfterSec).toBeGreaterThan(0);
    await post(app, from); await post(app, from);
    const a = await db.query("SELECT detail FROM audit_log WHERE action='login_rate_limited' AND target=$1", ['ip:' + from]);
    expect(a.rows).toHaveLength(1);                                           // 被擋之後再試不會一直寫稽核
  });
  test('two instances share the count: failures on instance A also block instance B (the point of B1)', async () => {
    const A = mk(bad, { loginFailMax: 4 }), B = mk(bad, { loginFailMax: 4 }), from = ip();
    expect([(await post(A, from)).status, (await post(B, from)).status, (await post(A, from)).status, (await post(B, from)).status]).toEqual([401, 401, 401, 401]);
    expect((await post(A, from)).status).toBe(429); expect((await post(B, from)).status).toBe(429);
  });
  test('only failures count: 40 successful logins from one office IP are all let in', async () => {
    const app = mk(good, { loginFailMax: 3 }), from = ip();
    for (let i = 0; i < 40; i++) expect((await post(app, from)).status).toBe(200);
    expect(await rows('ip:' + from)).toEqual([]);
  });
  test('a person who is not on the staff list, and a wrong domain, count as failures too', async () => {
    const app = mk(outsider, { loginFailMax: 2 }), from = ip();
    expect([(await post(app, from)).status, (await post(app, from)).status, (await post(app, from)).status]).toEqual([403, 403, 429]);
    const wrong = mk(async () => ({ email: 'a@example.test', emailVerified: true, hd: 'other.test' }), { loginFailMax: 1 }), f2 = ip();
    expect([(await post(wrong, f2)).status, (await post(wrong, f2)).status]).toEqual([401, 429]);
  });
  test('a blocked address does not block a different address, and a success from a blocked address is still refused until the window ends', async () => {
    const badApp = mk(bad, { loginFailMax: 2 }), goodApp = mk(good, { loginFailMax: 2 }), f1 = ip(), f2 = ip();
    await post(badApp, f1); await post(badApp, f1);
    expect((await post(goodApp, f1)).status).toBe(429);                      // 擋住期間連正確的也先擋（不然暴力嘗試者可以邊試邊穿插成功）
    expect((await post(goodApp, f2)).status).toBe(200);
  });
  test('the address comes from the trusted proxy hop, so a spoofed extra X-Forwarded-For entry does not dodge the limit', async () => {
    const app = mk(bad, { loginFailMax: 2, trustedHops: 1 }), real = ip();
    for (const fake of ['1.1.1.1', '2.2.2.2', '3.3.3.3']) await request(app).post('/auth/google').set('X-Forwarded-For', `${fake}, ${real}`).send({ idToken: 'x' });
    expect((await request(app).post('/auth/google').set('X-Forwarded-For', `4.4.4.4, ${real}`).send({ idToken: 'x' })).status).toBe(429);
  });
  test('if the limiter cannot reach the database the login is refused (503), not waved through', async () => {
    const broken = { ...db, query: (sql, ...rest) => /login_failures/.test(sql) ? Promise.reject(new Error('db down')) : db.query(sql, ...rest) };
    const app = mk(good, {}, broken), spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect((await post(app, ip())).status).toBe(503); spy.mockRestore();
  });
  test('if only recording a failure breaks, the person still gets the normal 401', async () => {
    let calls = 0; const flaky = { ...db, query: (sql, ...rest) => (/INSERT INTO login_failures/.test(sql) ? Promise.reject(new Error('write failed')) : db.query(sql, ...rest)) };
    const app = mk(bad, {}, flaky), spy = jest.spyOn(console, 'error').mockImplementation(() => { calls++; });
    expect((await post(app, ip())).status).toBe(401); spy.mockRestore(); expect(calls).toBe(1);
  });
});

/* 真正的 PostgreSQL（設 TEST_PG_ADMIN_URL 才跑；CI 有 PostgreSQL 時會跑）：5 條連線、兩個實例同時進來，PGlite 只有一條連線測不出來 */
const realPg = process.env.TEST_PG_ADMIN_URL ? describe : describe.skip;
realPg('on a real PostgreSQL with a connection pool', () => {
  test('60 simultaneous failures through two instances are all counted exactly; the next attempt is blocked and only one audit entry is written', async () => {
    const pg = await createDb(); const A = mk(bad, { loginFailMax: 20 }, pg), B = mk(bad, { loginFailMax: 20 }, pg), from = ip();
    try {
      await Promise.all(Array.from({ length: 60 }, (_, i) => post(i % 2 ? A : B, from)));
      expect((await pg.query('SELECT n FROM login_failures WHERE key=$1', ['ip:' + from])).rows[0].n).toBe(60);     // 一個都沒漏算（沒有 lost update）
      expect((await post(A, from)).status).toBe(429);
      expect((await pg.query("SELECT count(*)::int AS c FROM audit_log WHERE action='login_rate_limited'")).rows[0].c).toBe(1);
    } finally { await pg.close(); }
  });
});

describe('config', () => {
  test('defaults to 20 failures per 10 minutes and validates the overrides', () => {
    expect(loadConfig({})).toMatchObject({ loginFailMax: 20, loginWindowMin: 10 });
    expect(loadConfig({ LOGIN_FAIL_MAX: '5', LOGIN_WINDOW_MIN: '30' })).toMatchObject({ loginFailMax: 5, loginWindowMin: 30 });
    for (const bad of [{ LOGIN_FAIL_MAX: '0' }, { LOGIN_FAIL_MAX: '5000' }, { LOGIN_FAIL_MAX: 'x' }, { LOGIN_WINDOW_MIN: '0' }, { LOGIN_WINDOW_MIN: '999' }]) expect(() => loadConfig(bad)).toThrow(/LOGIN_/);
  });
});
