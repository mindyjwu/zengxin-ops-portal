/**
 * 簽核申請單（報價單、出差申請、零佣金申請）：路徑、金額規則、簽核動作、權限、稽核、資料庫保護。
 * 路徑規則對照展示站（ltc-portal.html 的 bizPath／bizChain）；金額門檻、欄位、同職位多人時誰簽都是暫定。
 */
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { createDb } = require('../server/db');
const { createApp } = require('../server/app');
const { seed } = require('../server/seed');
const C = require('../server/biz-chain');
const { checkFields } = require('../server/biz');

const S = (id, title, over = {}) => ({ id, name: id, title, unit_id: 'J02', manager_id: null, ...over });

describe('chain engine', () => {
  const staff = [S('J020001', 'boss'), S('J020002', 'mgr', { manager_id: 'J020001' }), S('J020003', 'dir', { manager_id: 'J020002' }), S('J020004', 'sw', { manager_id: 'J020003' }), S('J020005', 'ca', { manager_id: 'J020004' })];
  const all = [{ min: 0, levels: 'all' }];
  test('a day-care attendant goes 社工 → 主管 → 管理者 → 老闆, in that order, each by the person who holds the position', () => {
    const c = C.chainFor(staff[4], staff, 1000, all);
    expect(c.fallback).toBe(false); expect(c.steps.map(s => [s.label, s.approverId])).toEqual([['日照社工', 'J020004'], ['日照主管（業務負責人）', 'J020003'], ['管理者', 'J020002'], ['老闆', 'J020001']]);
  });
  test('a position nobody holds stays on the path as vacant (approverId null) and is not a level', () => {
    const noSw = staff.filter(s => s.id !== 'J020004'), c = C.chainFor(noSw[3], noSw, 1000, all);
    expect(c.steps[0]).toEqual({ label: '日照社工', approverId: null }); expect(c.steps.filter(s => s.approverId)).toHaveLength(3);
    expect(C.chainFor(noSw[3], noSw, 1000, [{ min: 0, levels: 1 }]).steps.map(s => s.label)).toEqual(['日照社工', '日照主管（業務負責人）']);   // 第 1 層是主管，不是空缺的社工
  });
  test('the applicant is never on their own path, and the home-care line is separate from the day-care line', () => {
    const hca = S('J020009', 'hca', { manager_id: 'J020010' }), sup = S('J020010', 'sup', { manager_id: 'J020002' });
    const c = C.chainFor(hca, [...staff, hca, sup], 1, all); expect(c.steps.map(s => s.label)).toEqual(['居家服務督導', '居服主管（業務負責人）', '管理者', '老闆']);
    expect(c.steps.map(s => s.approverId)).toEqual(['J020010', null, 'J020002', 'J020001']);
    expect(C.buildPath(staff[2], staff).steps.map(s => s.approverId)).toEqual(['J020002', 'J020001']);                        // 日照主管自己：往上只剩管理者、老闆
  });
  test('global positions (manager, owner, HR…) are found in another unit when the applicant\'s own unit has nobody; local ones are not', () => {
    const other = [S('K010001', 'mgr', { unit_id: 'K01' }), S('K010002', 'dir', { unit_id: 'K01' })], me = S('J020005', 'ca', { manager_id: null });
    const c = C.buildPath(me, [me, ...other]); expect(c.steps.map(s => s.approverId)).toEqual([null, null, 'K010001', null]);   // 管理者跨單位找得到；日照主管只找本單位
  });
  test('several holders of one position: the applicant\'s own manager if he holds it, otherwise the lowest employee number (provisional rule)', () => {
    const two = [S('J020006', 'sw'), S('J020004', 'sw'), S('J020003', 'dir'), S('J020002', 'mgr'), S('J020001', 'boss')], me = S('J020005', 'ca', { manager_id: 'J020006' });
    expect(C.buildPath(me, [...two, me]).steps[0].approverId).toBe('J020006');
    expect(C.buildPath({ ...me, manager_id: null }, [...two, me]).steps[0].approverId).toBe('J020004');
  });
  test('a title that is not on the V3 chart (nurse, IT) or no title at all follows the direct managers upward, skipping people who left', () => {
    const rn = S('J020007', 'rn', { manager_id: 'J020004' }), none = S('J020008', null, { manager_id: 'J020004' });
    const c = C.buildPath(rn, [...staff, rn]); expect(c.fallback).toBe(true); expect(c.steps.map(s => s.approverId)).toEqual(['J020004', 'J020003', 'J020002', 'J020001']); expect(c.steps[0].label).toBe('社工');   // 不在圖上時，用對方的職稱名稱
    expect(C.buildPath(none, [...staff, none]).fallback).toBe(true);
    const left = staff.map(s => s.id === 'J020004' ? { ...s, status: 'inactive' } : s); expect(C.buildPath(rn, [...left, rn]).steps.map(s => s.approverId)).toEqual(['J020003', 'J020002', 'J020001']);   // 離職（停用）的直屬主管不簽，但穿過他繼續往上找
    expect(C.chainFor(S('J020005', 'ca'), left.map(x => x.id === 'J020005' ? { ...x, manager_id: 'J020004' } : x), 1, [{ min: 0, levels: 'all' }]).steps[0].approverId).toBeNull();   // V3 路徑上停用的人也不會被選為簽核人
    const a = S('X1', 'rn', { manager_id: 'X2' }), b = S('X2', 'rn', { manager_id: 'X1' }); expect(C.buildPath(a, [a, b]).steps.map(s => s.approverId)).toEqual(['X2']);   // 繞圈不會無限迴圈
  });
  test('the amount rule picks the highest row at or below the amount; "all" means every level', () => {
    const rules = [{ min: 0, levels: 1 }, { min: 10000, levels: 3 }, { min: 100000, levels: 'all' }];
    expect([0, 9999, 10000, 99999, 100000, 5e7].map(a => C.levelsFor(a, rules))).toEqual([1, 1, 3, 3, 'all', 'all']);
    expect(C.levelsFor(500, [])).toBe('all'); expect(C.levelsFor(500, undefined)).toBe('all');
  });
  test('rule settings are checked: first row starts at 0, amounts strictly increase, levels are all or 1–5, at most 10 rows', () => {
    expect(C.checkRules([{ min: 0, levels: 'all' }])).toBeNull(); expect(C.checkRules([{ min: 0, levels: 1 }, { min: 5000, levels: 'all' }])).toBeNull();
    for (const bad of [[], null, 'x', [{ min: 1, levels: 'all' }], [{ min: 0, levels: 0 }], [{ min: 0, levels: 6 }], [{ min: 0, levels: '2' }], [{ min: 0, levels: 'all' }, { min: 0, levels: 1 }], [{ min: 0, levels: 'all' }, { min: -5, levels: 1 }], [{ min: 0.5, levels: 'all' }],
      Array.from({ length: 11 }, (_, i) => ({ min: i, levels: 1 }))]) expect(C.checkRules(bad)).toBe('bad_rules');
  });
  test('the owner is the top of the chart: nothing above, not a fallback', () => { const c = C.buildPath(staff[0], staff); expect(c).toEqual({ fallback: false, steps: [] }); });
  test('the V3 data file matches the demo site (chains, positions, titles)', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'ltc-portal.html'), 'utf8'), pick = re => (html.match(re) || [])[0] || '';
    const chains = [...pick(/const APPROVAL_V3=\[[\s\S]*?\];/).matchAll(/chain:\[([^\]]+)\]/g)].map(m => [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]));
    expect(C.V3.chains.map(c => c.chain)).toEqual(chains);
    const roles = Object.fromEntries([...pick(/const V3_ROLE = \{[\s\S]*?\};/).matchAll(/'([^']+)':\[([^\]]*)\]/g)].map(m => [m[1], [...m[2].matchAll(/'([^']+)'/g)].map(x => x[1])]));
    expect(C.V3.roles).toEqual(roles);
    expect(C.V3.global).toEqual([...pick(/const V3_GLOBAL = \[[^\]]*\]/).matchAll(/'([^']+)'/g)].map(m => m[1]));
    expect(Object.keys(C.TITLE_ZH)).toEqual([...pick(/const TITLES = \{[\s\S]*?\};/).matchAll(/(\w+):\{zh:'/g)].map(m => m[1]));
  });
});

describe('form fields', () => {
  test('each form needs its required fields; amounts are whole non-negative dollars; trip dates are real and in order', () => {
    expect(checkFields('quote', { who: '示範案', amount: '85000' })).toEqual({ fields: { who: '示範案' }, amount: 85000 });
    expect(checkFields('quote', { amount: '1' })).toMatchObject({ error: 'field_required', field: 'who' });
    expect(checkFields('zero', { who: 'x', amount: '5' })).toMatchObject({ error: 'field_required', field: 'note' });
    for (const a of ['-1', '1.5', 'abc', '1e3', '9999999999', '1,000']) expect(checkFields('quote', { who: 'x', amount: a }).error).toBe('bad_amount');
    for (const a of ['', ' ', undefined]) expect(checkFields('quote', { who: 'x', amount: a }).error).toBe('field_required');
    expect(checkFields('quote', { who: 'x', amount: '0' }).amount).toBe(0);
    const trip = o => checkFields('trip', { dest: '台北', from: '2026-12-10', to: '2026-12-11', amount: '1800', note: '說明會', ...o });
    expect(trip({}).error).toBeUndefined(); expect(trip({ to: '2026-12-09' }).error).toBe('trip_ends_before_it_starts'); expect(trip({ from: '2026-02-30' })).toMatchObject({ error: 'bad_date', field: 'from' }); expect(trip({ to: '12/11' }).error).toBe('bad_date');
    expect(checkFields('nope', {}).error).toBe('unknown_kind'); expect(checkFields('quote', null).error).toBe('field_required');
    expect(checkFields('quote', { who: 'x'.repeat(201), amount: '1' }).error).toBe('too_long'); expect(checkFields('quote', { who: 'x', amount: '1', note: 'y'.repeat(1001) }).error).toBe('too_long');
  });
});

/* ---------- API ---------- */
const SECRET = 'test-secret-test-secret-test-secret-00';
let db, app;
const add = (id, name, email, role, title, mgr) => db.query("INSERT INTO employees (id,name,email,unit_id,role,title,manager_id,hired_at) VALUES ($1,$2,$3,'J02',$4,$5,$6,'2024-01-01') ON CONFLICT (id) DO UPDATE SET title=$5, manager_id=$6", [id, name, email, role, title, mgr]);
beforeAll(async () => {
  db = await createDb(); await seed(db);
  // 一條完整的日照線：老闆 → 管理者（J020001，種子裡的示範管理者）→ 日照主管 → 日照社工 → 照服員
  await add('J020010', '老闆', 'boss@example.test', 'boss', 'boss', null);
  await db.query("UPDATE employees SET title='mgr', manager_id='J020010' WHERE id='J020001'");
  await add('J020011', '日照主管', 'dir@example.test', 'employee', 'dir', 'J020001');
  await add('J020012', '日照社工', 'sw@example.test', 'employee', 'sw', 'J020011');
  await add('J020013', '照服員', 'ca@example.test', 'employee', 'ca', 'J020012');
  await add('J020014', '照服員乙', 'ca2@example.test', 'employee', 'ca', 'J020012');
  await add('J020015', '路人', 'stranger@example.test', 'employee', 'ca', 'J020012');
  app = createApp({ db, verifyGoogle: async () => ({}), config: { sessionSecret: SECRET, devLogin: true } });
});
afterAll(async () => { await db.close(); });
const as = async email => { const a = request.agent(app); expect((await a.post('/auth/dev-login').send({ email })).status).toBe(200); return a; };
const QUOTE = { kind: 'quote', fields: { who: '示範對象', amount: '85000', note: '年度合約' } };
const file = async (a, body = QUOTE) => (await a.post('/api/biz/requests').send(body));
const audits = async action => (await db.query('SELECT target, detail, actor_id FROM audit_log WHERE action=$1 ORDER BY id', [action])).rows;

describe('submitting', () => {
  test('a care attendant\'s request gets the whole chain saved as it is today, starts at the first person, and has a due date', async () => {
    const ca = await as('ca@example.test'), r = await file(ca); expect(r.status).toBe(201); expect(r.body.status).toBe('pending'); expect(r.body.no).toMatch(/^B\d+$/);
    const d = (await ca.get('/api/biz/requests/' + r.body.id)).body;
    expect(d.steps.map(s => [s.role, s.approverId, s.state])).toEqual([['日照社工', 'J020012', 'wait'], ['日照主管（業務負責人）', 'J020011', 'wait'], ['管理者', 'J020001', 'wait'], ['老闆', 'J020010', 'wait']]);
    expect(d.cur).toBe(0); expect(d.amount).toBe(85000); expect(d.fields).toEqual({ who: '示範對象', note: '年度合約' }); expect(d.fallback).toBe(false);
    expect(Math.round((new Date(d.dueOn) - new Date(d.filedOn)) / 86400000)).toBe(3); expect(d.late).toBe(false);
    expect(d.log.map(l => l.action)).toEqual(['submit']); expect((await audits('biz_submit')).some(a => a.target === d.no)).toBe(true);
    const keep = (await db.query('SELECT keep_until FROM biz_requests WHERE id=$1', [r.body.id])).rows[0].keep_until; expect(new Date(keep).getUTCFullYear()).toBe(new Date().getUTCFullYear() + 5);
  });
  test('bad input is refused with the field name; nothing is saved', async () => {
    const ca = await as('ca@example.test'), before = +(await db.query('SELECT count(*) FROM biz_requests')).rows[0].count;
    expect((await file(ca, { kind: 'quote', fields: { amount: '5' } })).body).toEqual({ error: 'field_required', field: 'who' });
    expect((await file(ca, { kind: 'quote', fields: { who: 'x', amount: '-5' } })).body.error).toBe('bad_amount'); expect((await file(ca, { kind: 'nope', fields: {} })).body.error).toBe('unknown_kind');
    expect((await request(app).post('/api/biz/requests').send(QUOTE)).status).toBe(401);
    expect(+(await db.query('SELECT count(*) FROM biz_requests')).rows[0].count).toBe(before);
  });
  test('the three forms all go through the same path', async () => {
    const ca = await as('ca@example.test');
    for (const body of [{ kind: 'trip', fields: { dest: '台北', from: '2026-12-10', to: '2026-12-11', amount: '1800', note: '說明會' } }, { kind: 'zero', fields: { who: 'x', amount: '300', note: '原因' } }]) {
      const r = await file(ca, body); expect(r.status).toBe(201); expect((await ca.get('/api/biz/requests/' + r.body.id)).body.steps).toHaveLength(4);
    }
  });
  test('the owner is the top of the chart: the request is approved at once; someone with no approver at all is refused (nothing is auto-approved by accident)', async () => {
    const boss = await as('boss@example.test'), r = await file(boss); expect(r.status).toBe(201); expect(r.body.status).toBe('approved');
    expect((await boss.get('/api/biz/requests/' + r.body.id)).body.steps).toEqual([]);
    await add('J020020', '孤兒護理師', 'orphan@example.test', 'employee', 'rn', null);   // 職稱不在圖上、又沒有直屬主管
    const orphan = await as('orphan@example.test'), rr = await file(orphan); expect(rr.status).toBe(422); expect(rr.body.error).toBe('no_approver');
    expect((await db.query("SELECT 1 FROM biz_requests WHERE emp_id='J020020'")).rows).toHaveLength(0);
  });
  test('a nurse (no place on the chart) follows her direct managers, and the request says so', async () => {
    await add('J020021', '護理師', 'rn@example.test', 'employee', 'rn', 'J020012'); const rn = await as('rn@example.test'), r = await file(rn), d = (await rn.get('/api/biz/requests/' + r.body.id)).body;
    expect(d.fallback).toBe(true); expect(d.steps.map(s => s.approverId)).toEqual(['J020012', 'J020011', 'J020001', 'J020010']);
  });
  test('the path preview shows who would sign before filing, and follows the amount rule', async () => {
    const ca = await as('ca@example.test'), p = (await ca.get('/api/biz/path?amount=1000')).body;
    expect(p.steps.map(s => [s.role, s.approverName])).toEqual([['日照社工', '日照社工'], ['日照主管（業務負責人）', '日照主管'], ['管理者', '示範管理者'], ['老闆', '老闆']]); expect(p).toMatchObject({ levels: 'all', hasApprover: true, fallback: false, top: false });
    expect((await ca.get('/api/biz/path?amount=-1')).status).toBe(400); expect((await ca.get('/api/biz/path?amount=abc')).status).toBe(400);
  });
});

describe('approving', () => {
  const chain = ['sw@example.test', 'dir@example.test', 'manager@example.test', 'boss@example.test'];
  test('only the person whose turn it is can sign, in order; each approval is logged; the last one approves the request', async () => {
    const ca = await as('ca2@example.test'), id = (await file(ca)).body.id, [sw, dir, mgr, boss] = await Promise.all(chain.map(as));
    expect((await dir.post(`/api/biz/requests/${id}/approve`).send({})).body.error).toBe('not_your_turn');          // 還沒輪到主管
    expect((await ca.post(`/api/biz/requests/${id}/approve`).send({})).status).toBe(403);                              // 申請人自己不能簽
    expect((await sw.get('/api/biz/requests/inbox')).body.map(x => x.id)).toContain(id); expect((await dir.get('/api/biz/requests/inbox')).body.map(x => x.id)).not.toContain(id);
    expect((await sw.post(`/api/biz/requests/${id}/approve`).send({ comment: '同意' })).body).toEqual({ ok: true, status: 'pending' });
    expect((await dir.get('/api/biz/requests/inbox')).body.map(x => x.id)).toContain(id); expect((await sw.get('/api/biz/requests/inbox')).body.map(x => x.id)).not.toContain(id);
    expect((await sw.post(`/api/biz/requests/${id}/approve`).send({})).body.error).toBe('not_your_turn');           // 簽過的人不能再簽第二次
    await dir.post(`/api/biz/requests/${id}/approve`).send({}); await mgr.post(`/api/biz/requests/${id}/approve`).send({});
    expect((await boss.post(`/api/biz/requests/${id}/approve`).send({})).body).toEqual({ ok: true, status: 'approved' });
    const d = (await ca.get('/api/biz/requests/' + id)).body; expect(d.status).toBe('approved'); expect(d.steps.map(s => s.state)).toEqual(['ok', 'ok', 'ok', 'ok']); expect(d.log.map(l => l.action)).toEqual(['submit', 'approve', 'approve', 'approve', 'approve']);
    expect(d.log[1]).toMatchObject({ actor_id: 'J020012', comment: '同意', step_idx: 0 }); expect((await sw.post(`/api/biz/requests/${id}/approve`).send({})).body.error).toBe('not_open');
  });
  test('a rejection needs a reason, ends the request, and the later people never see it', async () => {
    const ca = await as('ca2@example.test'), id = (await file(ca)).body.id, sw = await as(chain[0]), dir = await as(chain[1]);
    expect((await sw.post(`/api/biz/requests/${id}/reject`).send({})).body.error).toBe('reject_needs_reason');
    expect((await sw.post(`/api/biz/requests/${id}/reject`).send({ comment: '金額太高' })).body).toEqual({ ok: true, status: 'rejected' });
    const d = (await ca.get('/api/biz/requests/' + id)).body; expect(d.status).toBe('rejected'); expect(d.steps[0].state).toBe('no'); expect(d.steps[0].note).toBe('金額太高'); expect(d.steps[1].state).toBe('wait');
    expect((await dir.get('/api/biz/requests/inbox')).body.map(x => x.id)).not.toContain(id); expect((await dir.post(`/api/biz/requests/${id}/approve`).send({})).body.error).toBe('not_open');
  });
  test('vacant positions are skipped: with no 社工 and no 主管 the 管理者 signs first and then the owner', async () => {
    await db.query("UPDATE employees SET status='inactive' WHERE id IN ('J020011','J020012')");
    try {
      const ca = await as('ca2@example.test'), id = (await file(ca)).body.id, d0 = (await ca.get('/api/biz/requests/' + id)).body;
      expect(d0.steps.map(s => s.state)).toEqual(['skip', 'skip', 'wait', 'wait']); expect(d0.cur).toBe(2); expect(d0.steps[0].approverId).toBeNull();
      const mgr = await as('manager@example.test'), boss = await as('boss@example.test');
      await mgr.post(`/api/biz/requests/${id}/approve`).send({}); expect((await boss.post(`/api/biz/requests/${id}/approve`).send({})).body.status).toBe('approved');
    } finally { await db.query("UPDATE employees SET status='active' WHERE id IN ('J020011','J020012')"); }
  });
  test('an amount rule that stops at the first 2 levels makes the request approved after the second', async () => {
    const hr = await as('admin@example.test'); expect((await hr.put('/api/biz/settings').send({ dueDays: 3, rules: [{ min: 0, levels: 'all' }, { min: 100000, levels: 2 }] })).status).toBe(200);
    try {
      const ca = await as('ca2@example.test'), big = (await file(ca, { kind: 'quote', fields: { who: 'x', amount: '150000' } })).body.id, small = (await file(ca, { kind: 'quote', fields: { who: 'x', amount: '99999' } })).body.id;
      expect((await ca.get('/api/biz/requests/' + big)).body.steps).toHaveLength(2); expect((await ca.get('/api/biz/requests/' + small)).body.steps).toHaveLength(4);
      const sw = await as(chain[0]), dir = await as(chain[1]); await sw.post(`/api/biz/requests/${big}/approve`).send({}); expect((await dir.post(`/api/biz/requests/${big}/approve`).send({})).body.status).toBe('approved');
    } finally { await hr.put('/api/biz/settings').send({ dueDays: 3, rules: [{ min: 0, levels: 'all' }] }); }
  });
  test('the path is saved at filing: changing titles or managers later does not change a request already filed', async () => {
    const ca = await as('ca2@example.test'), id = (await file(ca)).body.id;
    await db.query("UPDATE employees SET title='rn' WHERE id='J020012'"); await db.query("UPDATE employees SET title='dir' WHERE id='J020012'"); await db.query("UPDATE employees SET manager_id='J020010' WHERE id='J020014'");
    try { expect((await ca.get('/api/biz/requests/' + id)).body.steps.map(s => s.approverId)).toEqual(['J020012', 'J020011', 'J020001', 'J020010']); await db.query("UPDATE employees SET title='sw' WHERE id='J020012'"); } finally { await db.query("UPDATE employees SET title='sw' WHERE id='J020012'"); }
  });
});

describe('withdrawing and closing', () => {
  test('only the applicant can withdraw, only while it is in approval; a withdrawn request can no longer be signed', async () => {
    const ca = await as('ca2@example.test'), other = await as('stranger@example.test'), sw = await as('sw@example.test'), id = (await file(ca)).body.id;
    expect((await other.post(`/api/biz/requests/${id}/withdraw`).send({})).status).toBe(403); expect((await sw.post(`/api/biz/requests/${id}/withdraw`).send({})).status).toBe(403);
    expect((await ca.post(`/api/biz/requests/${id}/withdraw`).send({ comment: '改天再送' })).body).toEqual({ ok: true, status: 'withdrawn' });
    expect((await ca.post(`/api/biz/requests/${id}/withdraw`).send({})).body.error).toBe('not_open'); expect((await sw.post(`/api/biz/requests/${id}/approve`).send({})).body.error).toBe('not_open');
    expect((await sw.get('/api/biz/requests/inbox')).body.map(x => x.id)).not.toContain(id);
  });
  test('an approved request can be closed by the applicant or HR, nobody else; nothing else can be closed; closing twice fails', async () => {
    const boss = await as('boss@example.test'), id = (await file(boss)).body.id;     // 老闆的單直接核准
    const stranger = await as('stranger@example.test'), hr = await as('hr@example.test');
    expect((await stranger.post(`/api/biz/requests/${id}/close`).send({})).status).toBe(403); expect((await hr.post(`/api/biz/requests/${id}/close`).send({})).body).toEqual({ ok: true, status: 'closed' });
    expect((await boss.post(`/api/biz/requests/${id}/close`).send({})).body.error).toBe('only_approved_can_be_closed');
    const id2 = (await file(boss)).body.id; expect((await boss.post(`/api/biz/requests/${id2}/close`).send({})).body.status).toBe('closed');
    const ca = await as('ca2@example.test'), pend = (await file(ca)).body.id; expect((await ca.post(`/api/biz/requests/${pend}/close`).send({})).body.error).toBe('only_approved_can_be_closed');
    const d = (await boss.get('/api/biz/requests/' + id)).body; expect(d.status).toBe('closed'); expect(d.closedOn).toBeTruthy(); expect(d.log.map(l => l.action)).toEqual(['submit', 'close']);
  });
});

describe('who can see what', () => {
  test('the applicant, the people on the path and management can open a request; other staff cannot, and the refusal is audited', async () => {
    const ca = await as('ca2@example.test'), id = (await file(ca)).body.id;
    for (const e of ['ca2@example.test', 'sw@example.test', 'dir@example.test', 'manager@example.test', 'boss@example.test']) expect((await (await as(e)).get('/api/biz/requests/' + id)).status).toBe(200);
    const stranger = await as('stranger@example.test'); expect((await stranger.get('/api/biz/requests/' + id)).status).toBe(403);
    expect((await audits('denied')).some(a => a.detail && /see/.test(JSON.stringify(a.detail)) && a.actor_id === 'J020015')).toBe(true);
    expect((await stranger.get('/api/biz/requests/999999')).status).toBe(404); expect((await stranger.get('/api/biz/requests/abc')).status).toBe(404);
    expect((await stranger.get('/api/biz/requests')).body.every(x => x.empId === 'J020015')).toBe(true);                    // 「我的申請」只有自己的
  });
  test('overdue: a request still in approval past its due date says so, and how many days', async () => {
    const ca = await as('ca2@example.test'), id = (await file(ca)).body.id;
    await db.query("UPDATE biz_requests SET due_on = (now() AT TIME ZONE 'Asia/Taipei')::date - 2 WHERE id=$1", [id]);
    const d = (await ca.get('/api/biz/requests/' + id)).body; expect(d.late).toBe(true); expect(d.lateDays).toBe(2);
    await (await as('sw@example.test')).post(`/api/biz/requests/${id}/reject`).send({ comment: 'x' }); expect((await ca.get('/api/biz/requests/' + id)).body.late).toBe(false);   // 結束的單不算逾期
  });
});

describe('settings', () => {
  test('anyone can read them; only people who manage permissions can change them; bad values are refused; changes are audited with before and after', async () => {
    const ca = await as('ca@example.test'), adm = await as('admin@example.test');
    const cfg = (await ca.get('/api/biz/config')).body; expect(cfg).toMatchObject({ dueDays: 3, rules: [{ min: 0, levels: 'all' }], canEditSettings: false }); expect(Object.keys(cfg.kinds)).toEqual(['quote', 'trip', 'zero']); expect(cfg.chains).toHaveLength(5); expect(cfg.provisional.length).toBeGreaterThan(0);
    expect((await ca.put('/api/biz/settings').send({ dueDays: 5, rules: [{ min: 0, levels: 'all' }] })).status).toBe(403);
    for (const bad of [{ dueDays: 0 }, { dueDays: 61 }, { dueDays: 2.5 }, { dueDays: 3, rules: [{ min: 5, levels: 1 }] }, { dueDays: 3, rules: 'x' }]) expect((await adm.put('/api/biz/settings').send({ rules: [{ min: 0, levels: 'all' }], ...bad })).status).toBe(400);
    expect((await adm.put('/api/biz/settings').send({ dueDays: 5, rules: [{ min: 0, levels: 'all' }, { min: 50000, levels: 2 }] })).status).toBe(200);
    try { const c = (await adm.get('/api/biz/config')).body; expect(c.dueDays).toBe(5); expect(c.canEditSettings).toBe(true); const a = (await audits('biz_settings_change')).pop(); expect(JSON.stringify(a.detail)).toContain('50000'); expect(a.detail.before.dueDays).toBe(3); }
    finally { await adm.put('/api/biz/settings').send({ dueDays: 3, rules: [{ min: 0, levels: 'all' }] }); }
  });
});

describe('the database guards it too', () => {
  test('the approval log cannot be changed or deleted, and a status cannot jump (even by SQL)', async () => {
    const ca = await as('ca2@example.test'), id = (await file(ca)).body.id;
    await expect(db.query('UPDATE biz_log SET comment=$1 WHERE request_id=$2', ['改掉', id])).rejects.toThrow(/append-only/); await expect(db.query('DELETE FROM biz_log WHERE request_id=$1', [id])).rejects.toThrow(/append-only/);
    await expect(db.query("UPDATE biz_requests SET status='approved' WHERE id=$1", [id])).resolves.toBeDefined();   // 簽核中 → 已核准 是合法路徑（正常由 API 走）
    await expect(db.query("UPDATE biz_requests SET status='pending' WHERE id=$1", [id])).rejects.toThrow(/illegal biz status change/);
    await expect(db.query("UPDATE biz_requests SET status='rejected' WHERE id=$1", [id])).rejects.toThrow(/illegal biz status change/);
  });
  test('a vacant step must be "skip" and a filled one must not; negative amounts and unknown kinds are refused', async () => {
    const ca = await as('ca2@example.test'), id = (await file(ca)).body.id;
    await expect(db.query("INSERT INTO biz_steps (request_id, idx, role_label, approver_id, state) VALUES ($1, 9, 'x', NULL, 'wait')", [id])).rejects.toThrow();
    await expect(db.query("INSERT INTO biz_steps (request_id, idx, role_label, approver_id, state) VALUES ($1, 9, 'x', 'J020001', 'skip')", [id])).rejects.toThrow();
    await expect(db.query("INSERT INTO biz_requests (kind, emp_id, amount, fields, filed_on, due_on, keep_until) VALUES ('quote','J020013',-1,'{}','2026-12-09','2026-12-12','2031-12-09')")).rejects.toThrow();
    await expect(db.query("INSERT INTO biz_requests (kind, emp_id, amount, fields, filed_on, due_on, keep_until) VALUES ('nope','J020013',1,'{}','2026-12-09','2026-12-12','2031-12-09')")).rejects.toThrow();
  });
});

describe('core module', () => {
  test('the approval forms are part of core: with only core switched on they still work', async () => {
    const a = createApp({ db, verifyGoogle: async () => ({}), config: { sessionSecret: SECRET, devLogin: true, modules: ['core'] } }), u = request.agent(a);
    await u.post('/auth/dev-login').send({ email: 'ca@example.test' }); expect((await u.get('/api/biz/config')).status).toBe(200); expect((await u.get('/api/pay/salary')).status).toBe(404);
  });
});
