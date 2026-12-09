/**
 * 職務代理人（12/9 會議）：請假流程 申請人 → 職務代理人 → 主管 → 人資。只有請假有這一關。
 * 規則是暫定的（同事還沒回覆代理人可不可以駁回、沒回應怎麼辦）：測試把「現在的做法」固定下來，之後改規則時一眼看得出改了什麼。
 */
const request = require('supertest');
const { createDb } = require('../server/db');
const { createApp } = require('../server/app');
const { createStorage } = require('../server/storage');
const { seed } = require('../server/seed');

let db, app;
beforeAll(async () => {
  db = await createDb(); await seed(db);
  const add = (id, name, email, role = 'employee', mgr = 'J020001', status = 'active') => db.query("INSERT INTO employees (id,name,email,unit_id,role,manager_id,hired_at,status) VALUES ($1,$2,$3,'J02',$4,$5,'2024-01-01',$6)", [id, name, email, role, mgr, status]);
  await add('J020010', '員工乙', 'b@example.test'); await add('J020011', '員工丙', 'c@example.test'); await add('J020012', '路人', 'x@example.test'); await add('J020013', '離職的人', 'gone@example.test', 'employee', 'J020001', 'inactive');
  app = createApp({ db, verifyGoogle: async () => ({}), storage: createStorage({ storageDriver: 'memory' }), config: { sessionSecret: 'test-secret-test-secret-test-secret-00', devLogin: true } });
});
afterAll(async () => { await db.close(); });
const as = async email => { const a = request.agent(app); expect((await a.post('/auth/dev-login').send({ email })).status).toBe(200); return a; };
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n');
let day = 0;
const body = (over = {}) => { day += 1; const d = `2033-05-${String((day % 27) + 1).padStart(2, '0')}`; return { leaveType: 'annual', start: `${d}T08:00:00+08:00`, end: `${d}T17:00:00+08:00`, hours: 8, reason: '測試', ...over }; };
const file = (a, over) => a.post('/api/leave').send(body(over));
const audits = async action => (await db.query('SELECT target, detail FROM audit_log WHERE action=$1 ORDER BY id', [action])).rows;
const hist = async id => (await db.query('SELECT step, action, actor_id FROM approvals WHERE request_id=$1 ORDER BY id', [id])).rows;

describe('filing', () => {
  test('by default a delegate is required; it must be an active colleague who is not yourself', async () => {
    const a = await as('a@example.test');
    expect((await file(a)).body.error).toBe('delegate_required'); expect((await file(a, { delegateId: '' })).body.error).toBe('delegate_required');
    for (const bad of ['J020003', 'J020013', 'J029999', 'nobody']) expect([bad, (await file(a, { delegateId: bad })).body.error]).toEqual([bad, 'bad_delegate']);     // 自己、離職、不存在
    expect((await db.query("SELECT count(*)::int AS n FROM requests WHERE emp_id='J020003'")).rows[0].n).toBe(0);
  });
  test('with a delegate the request waits for the delegate first (not the manager); the answer and the detail say so', async () => {
    const a = await as('a@example.test'), r = await file(a, { delegateId: 'j020010' });                       // 小寫也收
    expect(r.status).toBe(201); expect(r.body.status).toBe('delegate');
    const d = (await a.get('/api/requests/' + r.body.id)).body; expect(d).toMatchObject({ status: 'delegate', delegateId: 'J020010', delegateName: '員工乙' });
    expect(await hist(r.body.id)).toEqual([{ step: 'applicant', action: 'submit', actor_id: 'J020003' }]);
  });
  test('overtime and punch-fix have no delegate step, and ignore a delegate if one is sent', async () => {
    const a = await as('a@example.test');
    const ot = await a.post('/api/overtime').send({ workDate: '2026-12-01', startTime: '17:00', endTime: '19:00', hours: 2, comp: 'pay', reason: 'x', delegateId: 'J020010' }); expect(ot.body.status).toBe('pending');
    const fx = await a.post('/api/punch-fix').send({ fixDate: '2026-12-01', fixTime: '08:00', kind: 'in', reason: 'x', delegateId: 'J020010' }); expect(fx.body.status).toBe('pending');
    expect((await a.get('/api/requests/' + ot.body.id)).body.delegateId).toBeUndefined();
  });
});

describe('who can act at the delegate step', () => {
  test('only the delegate sees it in the inbox and can act; the manager, HR, the applicant and strangers cannot, and the manager only sees it afterwards', async () => {
    const a = await as('a@example.test'), b = await as('b@example.test'), mgr = await as('manager@example.test'), hr = await as('hr@example.test'), x = await as('x@example.test');
    const id = (await file(a, { delegateId: 'J020010' })).body.id;
    expect((await b.get('/api/requests/inbox')).body.map(r => r.id)).toContain(id);
    for (const [who, name] of [[mgr, 'manager'], [hr, 'hr'], [a, 'applicant'], [x, 'stranger']]) { expect([name, (await who.get('/api/requests/inbox')).body.map(r => r.id).includes(id)]).toEqual([name, false]); expect([name, (await who.post(`/api/requests/${id}/approve`).send({})).status]).toEqual([name, 403]); }
    expect((await x.get('/api/requests/' + id)).status).toBe(403);                                            // 路人看不到
    expect((await b.get('/api/requests/' + id)).body).toMatchObject({ canAct: true, delegateId: 'J020010' });  // 代理人看得到、可以處理
    expect((await b.post(`/api/requests/${id}/approve`).send({ comment: '好' })).body).toEqual({ ok: true, status: 'pending' });
    expect((await mgr.get('/api/requests/inbox')).body.map(r => r.id)).toContain(id); expect((await b.get('/api/requests/inbox')).body.map(r => r.id)).not.toContain(id);
    expect((await b.post(`/api/requests/${id}/approve`).send({})).status).toBe(403);                          // 代理人不能再簽第二次
    const after = await b.get('/api/requests/' + id); expect(after.status).toBe(200); expect(after.body).toMatchObject({ canAct: false, status: 'pending' });   // 同意之後還看得到這張單（自己簽過的），但不能再動
  });
  test('the whole chain: delegate → manager → HR → approved, each step in the log', async () => {
    const a = await as('a@example.test'), b = await as('b@example.test'), mgr = await as('manager@example.test'), hr = await as('hr@example.test');
    const id = (await file(a, { delegateId: 'J020010' })).body.id;
    await b.post(`/api/requests/${id}/approve`).send({}); await mgr.post(`/api/requests/${id}/approve`).send({});
    expect((await hr.post(`/api/requests/${id}/approve`).send({})).body.status).toBe('approved');
    expect((await hist(id)).map(h => `${h.step}:${h.action}`)).toEqual(['applicant:submit', 'delegate:approve', 'manager:approve', 'hr:approve']);
  });
  test('declining needs a reason and ends the request (the applicant files again with someone else)', async () => {
    const a = await as('a@example.test'), b = await as('b@example.test'), id = (await file(a, { delegateId: 'J020010' })).body.id;
    expect((await b.post(`/api/requests/${id}/reject`).send({})).body.error).toBe('reject_needs_reason');
    expect((await b.post(`/api/requests/${id}/reject`).send({ comment: '那天我也請假' })).body).toEqual({ ok: true, status: 'rejected' });
    expect((await hist(id)).pop()).toEqual({ step: 'delegate', action: 'reject', actor_id: 'J020010' });
    expect((await file(a, { delegateId: 'J020011', start: '2033-05-02T08:00:00+08:00' })).status).toBeGreaterThanOrEqual(200);   // 時間釋放後可以重送（不會被當成重疊）
  });
});

describe('while waiting for the delegate', () => {
  test('the applicant can withdraw, add files, and swap the delegate (only then, only the applicant); the old delegate loses access and the change is audited', async () => {
    const a = await as('a@example.test'), b = await as('b@example.test'), c = await as('c@example.test'), x = await as('x@example.test'), id = (await file(a, { delegateId: 'J020010' })).body.id;
    expect((await x.patch(`/api/requests/${id}/delegate`).send({ delegateId: 'J020011' })).status).toBe(403); expect((await b.patch(`/api/requests/${id}/delegate`).send({ delegateId: 'J020011' })).status).toBe(403);
    for (const bad of [{ delegateId: 'J020003' }, { delegateId: 'J020013' }, { delegateId: 'J029999' }, {}, { delegateId: 'J020010' }]) expect((await a.patch(`/api/requests/${id}/delegate`).send(bad)).status).toBe(400);
    expect((await a.patch(`/api/requests/${id}/delegate`).send({ delegateId: 'J020011' })).body).toEqual({ ok: true, delegateId: 'J020011' });
    expect((await b.get('/api/requests/inbox')).body.map(r => r.id)).not.toContain(id); expect((await b.get('/api/requests/' + id)).status).toBe(403); expect((await c.get('/api/requests/inbox')).body.map(r => r.id)).toContain(id);
    expect((await audits('request_change_delegate')).pop()).toMatchObject({ target: 'L' + id, detail: { from: 'J020010', to: 'J020011' } });
    expect((await a.post(`/api/requests/${id}/attachments`).set('x-filename', 'a.pdf').set('content-type', 'application/octet-stream').send(PDF)).status).toBe(201);
    expect((await a.post(`/api/requests/${id}/withdraw`).send({})).body.status).toBe('withdrawn');
    expect((await a.patch(`/api/requests/${id}/delegate`).send({ delegateId: 'J020010' })).body.error).toBe('not_waiting_for_delegate');   // 結束後不能再換
  });
  test('after the delegate agreed, the delegate can no longer be swapped', async () => {
    const a = await as('a@example.test'), b = await as('b@example.test'), id = (await file(a, { delegateId: 'J020010' })).body.id;
    await b.post(`/api/requests/${id}/approve`).send({}); expect((await a.patch(`/api/requests/${id}/delegate`).send({ delegateId: 'J020011' })).body.error).toBe('not_waiting_for_delegate');
  });
  test('time is held: a second leave that overlaps one still waiting for its delegate is refused, and the hours count as pending in the balance', async () => {
    const a = await as('a@example.test'), before = (await a.get('/api/leave/balance')).body.find(x => x.code === 'annual').pending;
    const y = new Date().getFullYear(), one = body({ start: `${y}-12-28T08:00:00+08:00`, end: `${y}-12-28T17:00:00+08:00` }), r1 = await a.post('/api/leave').send({ ...one, delegateId: 'J020010' }); expect(r1.status).toBe(201);   // 餘額看的是今年，所以用今年的日期
    expect((await a.post('/api/leave').send({ ...one, delegateId: 'J020011' })).status).toBe(409);
    expect((await a.get('/api/leave/balance')).body.find(x => x.code === 'annual').pending).toBe(before + 8);
  });
});

describe('the setting', () => {
  test('anyone can read it; only HR changes it (audited); with it off the delegate is optional but still used when given', async () => {
    const a = await as('a@example.test'), hr = await as('hr@example.test');
    expect((await a.get('/api/leave/settings')).body).toEqual({ delegateRequired: true });
    expect((await a.put('/api/leave/settings').send({ delegateRequired: false })).status).toBe(403); expect((await hr.put('/api/leave/settings').send({ delegateRequired: 'no' })).status).toBe(400);
    expect((await hr.put('/api/leave/settings').send({ delegateRequired: false })).status).toBe(200);
    try {
      const none = await file(a); expect(none.body.status).toBe('pending');                                  // 沒選代理人：直接到主管
      const given = await file(a, { delegateId: 'J020010' }); expect(given.body.status).toBe('delegate');     // 選了就照樣走代理人關
      expect((await file(a, { delegateId: 'J020003' })).body.error).toBe('bad_delegate');                    // 選了就要選對
      expect((await audits('leave_settings_change')).pop().detail).toEqual({ delegateRequired: { before: true, after: false } });
    } finally { await hr.put('/api/leave/settings').send({ delegateRequired: true }); }
  });
  test('the colleague list for the picker has only ids and names (no email or role), skips yourself and people who left', async () => {
    const list = (await (await as('a@example.test')).get('/api/leave/delegates')).body;
    expect(list.every(p => Object.keys(p).sort().join() === 'id,name')).toBe(true); expect(list.map(p => p.id)).toContain('J020010'); expect(list.map(p => p.id)).not.toContain('J020003'); expect(list.map(p => p.id)).not.toContain('J020013');
    expect((await request(app).get('/api/leave/delegates')).status).toBe(401);
  });
});

describe('the database guards it', () => {
  test('a request waiting for its delegate cannot jump to approved by SQL, and "delegate" is a legal start for the guard', async () => {
    const a = await as('a@example.test'), id = (await file(a, { delegateId: 'J020010' })).body.id;
    await expect(db.query("UPDATE requests SET status='approved' WHERE id=$1", [id])).rejects.toThrow(/illegal status change/);
    await expect(db.query("UPDATE requests SET status='countersign' WHERE id=$1", [id])).rejects.toThrow(/illegal status change/);
    await expect(db.query("UPDATE requests SET status='pending' WHERE id=$1", [id])).resolves.toBeDefined();
  });
});
