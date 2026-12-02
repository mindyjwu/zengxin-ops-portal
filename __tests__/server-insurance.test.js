/** 勞保、健保、勞退：後端引擎與 API。數字都是手算（勞保局「保費計算說明」的算例與會議紀錄的規則），分級表與費率要和網站一致。 */
const fs = require('fs'), path = require('path'), vm = require('vm');
const request = require('supertest');
const { createDb } = require('../server/db');
const { createApp } = require('../server/app');
const { seed } = require('../server/seed');
const E = require('../server/insurance-engine');

describe('engine: days (30-day basis, the BLI worked examples)', () => {
  const d = E.days;
  test('enrolling: from the day to month end; the 30th and 31st count as one day; Feb 28 is 3 days', () => {
    expect([d('2026-01', '2026-01-15'), d('2026-01', '2026-01-30'), d('2026-01', '2026-01-31'), d('2026-02', '2026-02-08'), d('2026-02', '2026-02-28')]).toEqual([16, 1, 1, 23, 3]);
  });
  test('withdrawing: from the 1st to the day; the 31st counts 30; Feb 28 is 28', () => {
    expect([d('2026-01', '', '2026-01-15'), d('2026-01', '', '2026-01-31'), d('2026-02', '', '2026-02-08'), d('2026-02', '', '2026-02-28')]).toEqual([15, 30, 8, 28]);
  });
  test('enrolling and withdrawing in the same month; whole months; months outside the span', () => {
    expect([d('2026-01', '2026-01-05', '2026-01-20'), d('2026-01', '2026-01-20', '2026-01-31'), d('2026-02', '2026-02-18', '2026-02-28'), d('2026-01', '2026-01-30', '2026-01-31')]).toEqual([16, 11, 11, 1]);
    expect([d('2026-03'), d('2026-03', '2026-04-02'), d('2026-03', '', '2026-02-27')]).toEqual([30, 0, 0]);
  });
});

describe('engine: premiums (hand-computed)', () => {
  test('labor: ordinary and employment parts are rounded separately (11,100 → 277, not 278); the BLI 6-day example is 55 / 195', () => {
    expect(E.lab('2026-06', 11100, 30)).toEqual({ ee: 277, er: 972 });
    expect(E.lab('2026-06', 11100, 6)).toEqual({ ee: 55, er: 195 });                       // 51.06→51＋4.44→4；178.71→179＋15.54→16
    expect(E.lab('2026-06', 1500, 1)).toEqual({ ee: 2, er: 5 });                           // 小於 1 元算 1 元
    expect([E.lab('2026-06', 0, 30), E.lab('2026-06', 11100, 0)]).toEqual([{ ee: 0, er: 0 }, { ee: 0, er: 0 }]);
    expect(E.lab('2027-02', 30900, 30).ee).toBe(804);                                      // 116 年 12%＋1%：741.6→742＋61.8→62
  });
  test('a whole month at grade 30,300 with one dependant and 3% voluntary pension', () => {
    const c = E.calc('2026-10', { labor: 30300, health: 30300, pension: 30300, dep: 1, selfPct: 3 });
    expect([c.lab.ee, c.lab.er]).toEqual([758, 2651]);
    expect([c.hel.ee, c.hel.er]).toEqual([940, 1466]);                                     // 470 × 2；雇主 30,300 × 5.17% × 60% × 1.56
    expect([c.pen.ee, c.pen.er]).toEqual([909, 1818]);
    expect([c.ee, c.er]).toEqual([758 + 940 + 909, 2651 + 1466 + 1818]);
    expect(E.calc('2026-10', { health: 29500, dep: 9 }).hel.dep).toBe(3);                  // 眷屬最多 3 口
  });
  test('occupational salary: floor 29,500, cap 72,800, entered separately above 45,800; no rate means not set', () => {
    const f = (labor, occSalary) => E.calc('2026-06', { labor, occSalary, occ: { industry: 0.002 } }).occ;
    expect([f(11100).base, f(28590).base, f(29500).base, f(30300).base, f(45800).base]).toEqual([29500, 29500, 29500, 30300, 45800]);
    expect([f(45800, 60000).er, f(45800, 90000).base, f(45800, 20000).base]).toEqual([120, 72800, 29500]);
    expect(E.calc('2026-06', { labor: 11100 }).occ).toMatchObject({ rate: null, er: null });
  });
  test('the table and the rate version follow the month; the 2027 version is marked unverified', () => {
    expect([E.ver('labor', '2026-12').eff, E.ver('labor', '2027-01').eff, E.ver('health', '2027-06').eff]).toEqual(['2026-01-01', '2027-01-01', '2026-01-01']);
    expect([E.rate('2026-06').ok, E.rate('2027-02').ok]).toEqual([true, false]);
    expect(E.grade(E.ver('labor', '2026-06'), 36000)).toMatchObject({ amt: 36300 });        // 36,000 落在 36,300 這一級
    expect(E.grade(E.ver('labor', '2026-06'), 99999).amt).toBe(45800);                     // 超過最高級用最高級
  });
});

describe('engine: estimate (leaver)', () => {
  const base = { from: '2026-10', to: '2026-10', labor: 30300, health: 30300, pension: 30300, dep: 1, selfPct: 3 };
  test('a leaver withdrawn on the 18th: labor and pension by 18/30, health nothing in the withdrawal month', () => {
    const r = E.estimate({ ...base, end: '2026-10-18' }).rows[0];
    expect(r).toMatchObject({ days: 18, lab: { ee: 454, er: 1590 }, hel: { ee: 0, er: 0 }, pen: { ee: 545, er: 1091 }, ee: 999, er: 2681 });
  });
  test('health: whole month on enrolment, nothing on a mid-month withdrawal, whole month when withdrawn on the last day; the other methods', () => {
    const h = (o, m = {}) => { const x = E.estimate({ ...base, ...m, ...o }).rows[0]; return [x.hel.ee, x.hel.er]; };
    expect([h({}), h({ start: '2026-10-10' }), h({ end: '2026-10-31' }), h({ end: '2026-10-30' })]).toEqual([[940, 1466], [940, 1466], [940, 1466], [0, 0]]);
    expect(h({ end: '2026-02-28' }, { from: '2026-02', to: '2026-02' })).toEqual([940, 1466]);        // 2 月的最後一天是 28 日
    expect(h({ start: '2026-10-05', end: '2026-10-18' })).toEqual([0, 0]);
    expect(h({ end: '2026-10-18', hmode: 'full' })).toEqual([940, 1466]); expect(h({ end: '2026-10-18', hmode: 'prorate' })).toEqual([564, 880]); expect(h({ hmode: 'none' })).toEqual([0, 0]);
  });
  test('several months: each month on its own and totals add up; a month after withdrawal is zero', () => {
    const r = E.estimate({ ...base, from: '2026-09', to: '2026-11', start: '2026-01-01', end: '2026-10-18' });
    expect(r.rows.map(x => x.days)).toEqual([30, 18, 0]); expect(r.rows.map(x => x.ee)).toEqual([2607, 999, 0]); expect(r.tot).toMatchObject({ days: 48, ee: 3606 });
  });
  test('problems are reported with a code, never a wrong number', () => {
    const code = o => E.estimate({ ...base, ...o }).errs;
    expect(code({ labor: 0, health: 0, pension: 0 })).toEqual(['no_grade']); expect(code({ start: '2026-10-20', end: '2026-10-10' })).toEqual(['end_before_start']);
    expect(code({ from: '2026-10', to: '2026-09' })).toEqual(['months_order']); expect(code({ from: '2026-01', to: '2028-12' })).toEqual(['months_too_many']); expect(code({ from: '', to: '' })).toEqual(['bad_months']);
    expect(E.estimate({ ...base, dep: 99, selfPct: 99 }).rows[0]).toMatchObject({ hel: { ee: 470 * 4 }, pen: { ee: 1818 } });   // 眷屬最多 3 口、自提最多 6%
  });
});

describe('the tables and rates equal the website (they must not drift apart)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'ltc-portal.html'), 'utf8');
  const grab = (start, end) => { const i = html.indexOf(start), j = html.indexOf(end, i); return vm.runInNewContext('(' + html.slice(i + start.length, j + end.length - 1).trim() + ')'); };
  const cfg = JSON.parse(JSON.stringify(require('../server/insurance-config.json')));
  test('grade tables', () => expect(cfg.tables).toEqual(JSON.parse(JSON.stringify(grab('const INS_TABLES = ', '\n};')))));
  test('rate versions', () => expect(cfg.rates).toEqual(JSON.parse(JSON.stringify(grab('const INS_RATES = ', '\n];')))));
  test('the occupational limits and the 30-day rule are the same constants', () => {
    expect(html).toContain('const OCC_MIN = 29500, OCC_MAX = 72800;'); expect([E.OCC_MIN, E.OCC_MAX]).toEqual([29500, 72800]);
  });
});

describe('API', () => {
  let db, app;
  beforeAll(async () => { db = await createDb(); await seed(db); app = createApp({ db, verifyGoogle: async () => ({}), config: { sessionSecret: 'test-secret-test-secret-test-secret-00', devLogin: true } }); });
  afterAll(async () => { await db.close(); });
  const as = async email => { const a = request.agent(app); expect((await a.post('/auth/dev-login').send({ email })).status).toBe(200); return a; };
  const U = '/api/pay/insurance', body = { from: '2026-10', to: '2026-10', labor: 30300, health: 30300, pension: 30300, dep: 1, selfPct: 3, end: '2026-10-18' };

  test('HR and managers can use it; employees and administrators cannot; refusals are audited', async () => {
    const hr = await as('hr@example.test'), mgr = await as('manager@example.test'), emp = await as('a@example.test'), adm = await as('admin@example.test');
    expect((await hr.post(U + '/estimate').send(body)).status).toBe(200); expect((await mgr.get(U + '/rates?month=2026-10')).status).toBe(200);
    for (const a of [emp, adm]) { expect((await a.post(U + '/estimate').send(body)).status).toBe(403); expect((await a.get(U + '/rates?month=2026-10')).status).toBe(403); }
    expect((await request(app).post(U + '/estimate').send(body)).status).toBe(401);
    expect((await db.query("SELECT count(*)::int AS n FROM audit_log WHERE action='denied' AND target LIKE '/api/pay/insurance%'")).rows[0].n).toBeGreaterThanOrEqual(4);
  });
  test('estimate returns the same figures as the engine, and the audit log keeps no amounts', async () => {
    const hr = await as('hr@example.test'), r = await hr.post(U + '/estimate').send(body);
    expect(r.body.tot).toMatchObject({ ee: 999, er: 2681, days: 18 }); expect(r.body.rows[0]).toMatchObject({ month: '2026-10', hel: { ee: 0, er: 0 } });
    const detail = JSON.stringify((await db.query("SELECT detail FROM audit_log WHERE action='pay_ins_estimate' ORDER BY id DESC LIMIT 1")).rows[0].detail); expect(detail).not.toMatch(/30300|999|2681/);
  });
  test('bad input is refused with a reason', async () => {
    const hr = await as('hr@example.test'), post = o => hr.post(U + '/estimate').send({ ...body, ...o });
    expect((await post({ labor: 0, health: 0, pension: 0 })).body.error).toBe('no_grade'); expect((await post({ from: '2026-13' })).body.error).toBe('bad_months');
    expect((await post({ end: '2026-02-30' })).body.error).toBe('bad_date'); expect((await post({ labor: 'x' })).body.error).toBe('bad_amount'); expect((await post({ labor: -1 })).body.error).toBe('bad_amount');
    expect((await post({ hmode: 'whatever' })).body.error).toBe('bad_hmode'); expect((await post({ start: '2026-10-20', end: '2026-10-10' })).body.error).toBe('end_before_start');
  });
  test('rates: the version, verified flag, grade amounts and the occupational limits', async () => {
    const hr = await as('hr@example.test'), a = (await hr.get(U + '/rates?month=2026-10')).body, b = (await hr.get(U + '/rates?month=2027-02')).body;
    expect(a).toMatchObject({ effective: '2026-01-01', verified: true, occupational: { min: 29500, max: 72800 } }); expect(a.labor).toMatchObject({ ord: 0.115, emp: 0.01 }); expect(a.tables.labor.amounts[0]).toBe(29500);
    expect(b).toMatchObject({ effective: '2027-01-01', verified: false }); expect(b.labor.ord).toBe(0.12);
    expect((await hr.get(U + '/rates?month=2026-13')).status).toBe(400);
  });
});
