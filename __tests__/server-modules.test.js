/** 模組開關（12/8 後端上線規劃 B0）：沒開的模組，路由整個不存在（404），選單旗標也關；core 永遠可用；正式環境沒設定時只開 core。 */
const request = require('supertest');
const { createDb } = require('../server/db');
const { createApp } = require('../server/app');
const { seed } = require('../server/seed');
const { loadConfig, resolveModules } = require('../server/config');

const PAY = ['/api/pay/hourly/rules', '/api/pay/split/rules', '/api/pay/salary', '/api/pay/insurance/rates?month=2026-12', '/api/payslips/mine', '/api/pay/hourly/results?month=2026-11', '/api/pay/split/results?month=2026-11'];
const SVC = ['/api/svc/months', '/api/svc/imports', '/api/svc/dashboard?month=2026-11'];

let db;
beforeAll(async () => { db = await createDb(); await seed(db); });
afterAll(async () => { await db.close(); });
const mk = modules => createApp({ db, verifyGoogle: async () => ({}), config: { sessionSecret: 'test-secret-test-secret-test-secret-00', devLogin: true, ...(modules ? { modules } : {}) } });
const as = async (app, email) => { const a = request.agent(app); expect((await a.post('/auth/dev-login').send({ email })).status).toBe(200); return a; };

describe('config', () => {
  test('unset: production opens only core, development opens everything', () => {
    expect(resolveModules('', true)).toEqual(['core']); expect(resolveModules(undefined, true)).toEqual(['core']);
    expect(resolveModules('', false)).toEqual(['core', 'svc', 'pay']);
  });
  test('core is always on; names are trimmed, case-insensitive and ordered; unknown names are refused', () => {
    expect(resolveModules('pay', true)).toEqual(['core', 'pay']); expect(resolveModules(' SVC , core ', true)).toEqual(['core', 'svc']);
    expect(() => resolveModules('core,payroll', true)).toThrow(/payroll/);
  });
  test('loadConfig exposes modules and reports an unknown name together with the other errors', () => {
    expect(loadConfig({ ENABLED_MODULES: 'core,svc' }).modules).toEqual(['core', 'svc']);
    expect(loadConfig({}).modules).toEqual(['core', 'svc', 'pay']);
    expect(() => loadConfig({ ENABLED_MODULES: 'nope' })).toThrow('ENABLED_MODULES');
  });
});

describe('core only', () => {
  let app, hr, emp;
  beforeAll(async () => { app = mk(['core']); hr = await as(app, 'hr@example.test'); emp = await as(app, 'a@example.test'); });
  test.each([...PAY, ...SVC])('%s does not exist, even for HR', async p => {
    const r = await hr.get(p); expect(r.status).toBe(404); expect(r.body).toEqual({ error: 'module_disabled' });
  });
  test('it does not exist for a visitor who is not logged in either (nothing is leaked, nothing to try)', async () => {
    for (const p of [...PAY, ...SVC]) expect((await request(app).get(p)).status).toBe(404);
    expect((await request(app).post('/api/pay/salary/entries').send({})).status).toBe(404);
  });
  test('writes do not exist either', async () => {
    for (const [m, p] of [['post', '/api/pay/salary/entries'], ['post', '/api/pay/split/rows'], ['put', '/api/pay/hourly/rules'], ['post', '/api/pay/hourly/publish'], ['post', '/api/svc/imports'], ['delete', '/api/pay/split/rows/2026-11/J020001']]) expect((await hr[m](p).send({})).status).toBe(404);
  });
  test('core keeps working: me, punch, leave balance, requests, audit; /api/me says which modules are on and turns the pay and 仁寶 flags off', async () => {
    const me = (await hr.get('/api/me')).body;
    expect(me.modules).toEqual(['core']); expect([me.canPayView, me.canPayEdit, me.canPayEarly, me.canSvcView, me.canSvcImport, me.canSvcPay]).toEqual([false, false, false, false, false, false]);
    expect((await emp.post('/api/punch').send({ kind: 'in' })).status).toBe(201);
    expect((await emp.get('/api/punches')).status).toBe(200); expect((await emp.get('/api/leave/balance')).status).toBe(200);
    expect((await emp.get('/api/requests/inbox')).status).toBe(200); expect((await hr.get('/api/employees')).status).toBe(200);
    expect((await hr.get('/healthz')).status).toBe(200);
  });
  test('an unknown API path is still a normal login-required / not-found, not swallowed by the module guard', async () => {
    expect((await request(app).get('/api/me')).status).toBe(401);
    expect((await request(app).get('/api/paying')).status).not.toBe(200);
  });
});

describe('one module at a time', () => {
  test('svc on, pay off: 仁寶 works for a manager, pay is 404; flags follow', async () => {
    const app = mk(['core', 'svc']), mgr = await as(app, 'manager@example.test');    // 仁寶的檢視權限在主管，不在人資
    expect((await mgr.get('/api/svc/months')).status).toBe(200); expect((await mgr.get('/api/pay/salary')).status).toBe(404); expect((await mgr.get('/api/payslips/mine')).status).toBe(404);
    const me = (await mgr.get('/api/me')).body; expect(me.canSvcView).toBe(true); expect(me.canPayView).toBe(false);
  });
  test('pay on, svc off: pay works for HR, 仁寶 is 404', async () => {
    const app = mk(['core', 'pay']), hr = await as(app, 'hr@example.test');
    expect((await hr.get('/api/pay/salary')).status).toBe(200); expect((await hr.get('/api/payslips/mine')).status).toBe(200); expect((await (await as(app, 'manager@example.test')).get('/api/svc/months')).status).toBe(404);
    const me = (await hr.get('/api/me')).body; expect(me.canPayView).toBe(true); expect(me.canSvcView).toBe(false);
  });
  test('default app (no modules given, not production) still has everything, so the existing tests keep their meaning', async () => {
    const app = mk(), hr = await as(app, 'hr@example.test'), mgr = await as(app, 'manager@example.test');
    expect((await hr.get('/api/pay/salary')).status).toBe(200); expect((await mgr.get('/api/svc/months')).status).toBe(200); expect((await hr.get('/api/me')).body.modules).toEqual(['core', 'svc', 'pay']);
  });
  test('an app built for production without modules opens only core', async () => {
    const app = createApp({ db, verifyGoogle: async () => ({}), config: { production: true, sessionSecret: 'x'.repeat(40) } });
    expect((await request(app).get('/api/pay/salary')).status).toBe(404); expect((await request(app).get('/api/svc/months')).status).toBe(404);
  });
});
