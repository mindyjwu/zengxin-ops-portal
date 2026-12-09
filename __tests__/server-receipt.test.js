/** 病假要附診所收據（12/9 會議）：可以先送出、事後補送；補送期限與逾期怎麼處理同事還沒回覆，所以只追蹤「待補」、不判斷逾期。只收 PDF 或照片。 */
const request = require('supertest');
const { createDb } = require('../server/db');
const { createApp } = require('../server/app');
const { createStorage } = require('../server/storage');
const { seed } = require('../server/seed');

let db, app;
beforeAll(async () => {
  db = await createDb(); await seed(db);
  await db.query('UPDATE leave_settings SET delegate_required=false');   // 這個檔案測的是沒有職務代理人的流程（代理人關見 server-delegate.test.js）
  await db.query("INSERT INTO employees (id,name,email,unit_id,role,manager_id,hired_at) VALUES ('J020010','員工乙','b@example.test','J02','employee','J020001','2026-06-01')");
  app = createApp({ db, verifyGoogle: async () => ({}), storage: createStorage({ storageDriver: 'memory' }), config: { sessionSecret: 'test-secret-test-secret-test-secret-00', devLogin: true } });
});
afterAll(async () => { await db.close(); });
const as = async email => { const a = request.agent(app); expect((await a.post('/auth/dev-login').send({ email })).status).toBe(200); return a; };
const PDF = (x = '') => Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n' + x);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('jpegdata')]);
const DOCX = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('zip')]);
const up = (a, id, name, buf) => a.post(`/api/requests/${id}/attachments`).set('x-filename', encodeURIComponent(name)).set('content-type', 'application/octet-stream').send(buf);
let day = 0;
const leave = async (a, type) => { day += 1; const d = `2032-04-${String((day % 27) + 1).padStart(2, '0')}`, r = await a.post('/api/leave').send({ leaveType: type, start: `${d}T08:00:00+08:00`, end: `${d}T17:00:00+08:00`, hours: 8, reason: '測試' }); expect(r.status).toBe(201); return r; };
const approveAll = async id => { await (await as('manager@example.test')).post(`/api/requests/${id}/approve`).send({}); await (await as('hr@example.test')).post(`/api/requests/${id}/approve`).send({}); };

test('only 病假 needs a receipt, and that is data (not hard-coded)', async () => {
  const rows = (await db.query('SELECT code, receipt_required FROM leave_types WHERE receipt_required ORDER BY code')).rows; expect(rows.map(r => r.code)).toEqual(['sick']);
});

describe('filing a sick leave', () => {
  test('it can be filed without the receipt; the answer says a receipt is needed and still missing', async () => {
    const a = await as('a@example.test'), r = await leave(a, 'sick');
    expect(r.body.receipt).toEqual({ required: true, status: 'pending', count: 0, pendingDays: 0 });
    const d = (await a.get('/api/requests/' + r.body.id)).body; expect(d.receipt).toMatchObject({ required: true, status: 'pending', count: 0 });
  });
  test('other leave types and other forms have no receipt requirement (receipt is null)', async () => {
    const a = await as('a@example.test'), r = await leave(a, 'annual'); expect(r.body.receipt).toBeNull();
    expect((await a.get('/api/requests/' + r.body.id)).body.receipt).toBeNull();
    const ot = await a.post('/api/overtime').send({ workDate: '2026-12-01', startTime: '17:00', endTime: '19:00', hours: 2, comp: 'pay', reason: 'x' }); expect(ot.body.receipt).toBeNull();
  });
});

describe('providing the receipt', () => {
  test('a PDF or a photo makes it "provided"; it can be added while the request is open, and the missing-list no longer shows it', async () => {
    const a = await as('a@example.test'), hr = await as('hr@example.test'), r = await leave(a, 'sick');
    expect((await hr.get('/api/requests/receipts-pending')).body.map(x => x.id)).toContain(r.body.id);
    expect((await up(a, r.body.id, '診所收據.pdf', PDF())).status).toBe(201);
    expect((await a.get('/api/requests/' + r.body.id)).body.receipt).toMatchObject({ status: 'provided', count: 1, pendingDays: 0 });
    expect((await hr.get('/api/requests/receipts-pending')).body.map(x => x.id)).not.toContain(r.body.id);
    expect((await up(a, r.body.id, '收據照片.jpg', JPG)).status).toBe(201); expect((await a.get('/api/requests/' + r.body.id)).body.receipt.count).toBe(2);
  });
  test('only PDF and photos are accepted for a receipt (not Word, Excel, text…), and the file content must match', async () => {
    const a = await as('a@example.test'), id = (await leave(a, 'sick')).body.id;
    const bad = await up(a, id, '收據.docx', DOCX); expect(bad.status).toBe(415); expect(bad.body.error).toBe('receipt_must_be_pdf_or_photo'); expect(bad.body.allowed).toEqual(['pdf', 'jpg', 'jpeg', 'png', 'heic', 'heif', 'webp']);
    expect((await up(a, id, '收據.txt', Buffer.from('hello'))).status).toBe(415);
    expect((await up(a, id, '收據.pdf', Buffer.from('this is not a pdf'))).status).toBe(415);                       // 副檔名與內容不符
    expect((await a.get('/api/requests/' + id)).body.receipt.count).toBe(0);
    const other = (await leave(a, 'annual')).body.id; expect((await up(a, other, '附件.docx', DOCX)).status).toBe(201);   // 其他假別維持原本的寬鬆規則
  });
  test('it can be sent AFTER approval (補送), by the applicant only; deleting after approval is still not allowed', async () => {
    const a = await as('a@example.test'), b = await as('b@example.test'), id = (await leave(a, 'sick')).body.id;
    await approveAll(id); expect((await a.get('/api/requests/' + id)).body.status).toBe('approved');
    expect((await b.get('/api/requests/' + id)).status).toBe(403);
    expect((await up(b, id, '別人的.pdf', PDF('b'))).status).toBe(403);                                          // 不是申請人
    const r = await up(a, id, '補送收據.pdf', PDF('late')); expect(r.status).toBe(201); expect((await a.get('/api/requests/' + id)).body.receipt.status).toBe('provided');
    expect((await a.delete(`/api/requests/${id}/attachments/${r.body.id}`)).status).toBe(409);                    // 核准後收據不能被抽掉
  });
  test('a rejected, withdrawn or cancelled sick leave takes no more receipts; a non-sick approved leave takes none either', async () => {
    const a = await as('a@example.test'), mgr = await as('manager@example.test');
    const rej = (await leave(a, 'sick')).body.id; await mgr.post(`/api/requests/${rej}/reject`).send({ comment: '不行' }); expect((await up(a, rej, 'r.pdf', PDF())).status).toBe(409);
    const wd = (await leave(a, 'sick')).body.id; await a.post(`/api/requests/${wd}/withdraw`).send({}); expect((await up(a, wd, 'r.pdf', PDF())).status).toBe(409);
    const ann = (await leave(a, 'annual')).body.id; await approveAll(ann); expect((await up(a, ann, 'r.pdf', PDF())).status).toBe(409);
  });
  test('the approvers are NOT blocked by a missing receipt (it can come later); they see that it is missing', async () => {
    const a = await as('a@example.test'), mgr = await as('manager@example.test'), id = (await leave(a, 'sick')).body.id;
    const inbox = (await mgr.get('/api/requests/inbox')).body.find(x => x.id === id); expect(inbox.receipt).toMatchObject({ required: true, status: 'pending' });
    expect((await mgr.post(`/api/requests/${id}/approve`).send({})).status).toBe(200); expect((await (await as('hr@example.test')).post(`/api/requests/${id}/approve`).send({})).body.status).toBe('approved');
  });
});

describe('the missing-receipt list', () => {
  test('HR and management can read it, ordinary staff cannot (refusal audited); it lists only open or approved sick leave with no file; oldest first with days waiting', async () => {
    const a = await as('a@example.test'), hr = await as('hr@example.test'), mgr = await as('manager@example.test');
    const old = (await leave(a, 'sick')).body.id, fresh = (await leave(a, 'sick')).body.id, gone = (await leave(a, 'sick')).body.id, done = (await leave(a, 'sick')).body.id;
    await a.post(`/api/requests/${gone}/withdraw`).send({}); await up(a, done, 'ok.pdf', PDF('d'));
    await db.query("UPDATE requests SET filed_at = now() - interval '5 days' WHERE id=$1", [old]);
    const list = (await hr.get('/api/requests/receipts-pending')).body, ids = list.map(x => x.id);
    expect(ids).toContain(old); expect(ids).toContain(fresh); expect(ids).not.toContain(gone); expect(ids).not.toContain(done);
    expect(ids.indexOf(old)).toBeLessThan(ids.indexOf(fresh)); expect(list.find(x => x.id === old).receipt.pendingDays).toBeGreaterThanOrEqual(5); expect(list.find(x => x.id === fresh).receipt.pendingDays).toBe(0);
    expect((await mgr.get('/api/requests/receipts-pending')).status).toBe(200);
    expect((await a.get('/api/requests/receipts-pending')).status).toBe(403); expect((await request(app).get('/api/requests/receipts-pending')).status).toBe(401);
    expect((await db.query("SELECT 1 FROM audit_log WHERE action='denied' AND target='/api/requests/receipts-pending'")).rows.length).toBeGreaterThan(0);
    await approveAll(old); expect((await hr.get('/api/requests/receipts-pending')).body.map(x => x.id)).toContain(old);   // 核准後還沒補，仍然在清單上
  });
  test('/api/me tells who gets the list', async () => {
    expect((await (await as('hr@example.test')).get('/api/me')).body.canSeeReceipts).toBe(true); expect((await (await as('manager@example.test')).get('/api/me')).body.canSeeReceipts).toBe(true); expect((await (await as('a@example.test')).get('/api/me')).body.canSeeReceipts).toBe(false);
  });
});
