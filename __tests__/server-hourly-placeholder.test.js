/** 時薪制的真實規則不在程式裡：沒輸入規則的月份用「範例規則（假數字）」，結果頁要說清楚，而且不能發布薪資單；人資輸入規則後才能發布。 */
const request = require('supertest');
const { createDb } = require('../server/db');
const { createApp } = require('../server/app');
const { seed } = require('../server/seed');
const E = require('../server/hourly-engine');

let db, app;
beforeAll(async () => { db = await createDb(); await seed(db); app = createApp({ db, verifyGoogle: async () => ({}), config: { sessionSecret: 'test-secret-test-secret-test-secret-00', devLogin: true } }); });
afterAll(async () => { await db.close(); });
const as = async email => { const a = request.agent(app); expect((await a.post('/auth/dev-login').send({ email })).status).toBe(200); return a; };
const U = '/api/pay/hourly';
const row = (empNo, o = {}) => ({ empNo, name: '示範', early: false, regMin: 6000, trWd: 0, trHol: 0, trNh: 0, ot: Array(14).fill(0), aa05: 0, aa06: 0, aa11: 0, aaFixed: 0, rural: 0, intro: 0, open: 0, other: 0, short: 0, labor: 0, health: 0, pension: 0, otherDed: 0, refRate: null, ...o });

describe('no real rules in the code', () => {
  test('the shipped defaults are sample numbers and say so; the engine strips the note', () => {
    const file = require('../server/hourly-rules.default.json');
    expect(file.note).toContain('假數字'); expect(file.note).toContain('資料庫');
    expect(E.DEFAULT_CONFIG.note).toBeUndefined();
    expect(Object.keys(E.DEFAULT_CONFIG).sort()).toEqual(['aa', 'ot', 'round', 'tiers', 'transferRate']);
  });
  test('without stored rules the results say "default" (no version) and publishing is refused; with a rule version it works', async () => {
    const hr = await as('hr@example.test');
    expect((await hr.post(U + '/rows').send({ month: '2026-10', mode: 'replace', rows: [row('OXHR001')] })).status).toBe(201);
    const res = (await hr.get(U + '/results?month=2026-10')).body;
    expect(res.rules).toEqual({ id: null, effectiveFrom: null }); expect(res.config).toEqual(E.DEFAULT_CONFIG);
    const blocked = await hr.post(U + '/publish').send({ month: '2026-10' });
    expect(blocked.status).toBe(409); expect(blocked.body.error).toBe('rules_not_set');
    expect((await hr.get(U + '/months')).body.find(m => m.month === '2026-10').status).not.toBe('published');   // 沒有發布
    expect((await hr.get(U + '/payslip?month=2026-10&empNo=OXHR001')).status).toBe(200);                      // 草稿預覽仍可看
    const cfg = JSON.parse(JSON.stringify(E.DEFAULT_CONFIG)); cfg.tiers[0].other = 301;                           // 人資輸入（這裡用假的）規則
    expect((await hr.put(U + '/rules').send({ effectiveFrom: '2026-10', config: cfg })).status).toBe(201);
    const ok = await hr.post(U + '/publish').send({ month: '2026-10' });
    expect(ok.status).toBe(201); expect(ok.body).toMatchObject({ month: '2026-10', version: 1 });
    expect((await hr.get(U + '/payslip?month=2026-10&empNo=OXHR001')).body.slip.rate).toBe(301);              // 發布的是輸入的規則，不是範例
  });
  test('another month that still has no stored version before the first version is still blocked', async () => {
    const hr = await as('hr@example.test');
    expect((await hr.post(U + '/rows').send({ month: '2026-08', mode: 'replace', rows: [row('OXHR001')] })).status).toBe(201);   // 版本從 2026-10 起適用，8 月沒有
    expect((await hr.post(U + '/publish').send({ month: '2026-08' })).body.error).toBe('rules_not_set');
  });
});
