/** 員工的職稱與直屬主管（簽核申請單的路徑靠這兩個欄位）：誰能改、輸入檢查、不能繞圈、批次匯入、稽核留前後值。 */
const request = require('supertest');
const { createDb } = require('../server/db');
const { createApp } = require('../server/app');
const { seed } = require('../server/seed');

let db, app;
beforeAll(async () => { db = await createDb(); await seed(db); app = createApp({ db, verifyGoogle: async () => ({}), config: { sessionSecret: 'test-secret-test-secret-test-secret-00', devLogin: true } }); });
afterAll(async () => { await db.close(); });
const as = async email => { const a = request.agent(app); expect((await a.post('/auth/dev-login').send({ email })).status).toBe(200); return a; };
const row = async id => (await db.query('SELECT title, manager_id FROM employees WHERE id=$1', [id])).rows[0];
let n = 0; const mail = () => `t${++n}@example.test`;

describe('title', () => {
  test('HR can set it by code or by Chinese name when creating; unknown titles are refused; the list shows it', async () => {
    const hr = await as('hr@example.test');
    const a = await hr.post('/api/employees').send({ name: '甲', email: mail(), unitId: 'J02', title: 'hca' }), b = await hr.post('/api/employees').send({ name: '乙', email: mail(), unitId: 'J02', title: '居服員' });
    expect([a.status, b.status]).toEqual([201, 201]); expect((await row(a.body.id)).title).toBe('hca'); expect((await row(b.body.id)).title).toBe('hca');
    expect((await hr.post('/api/employees').send({ name: '丙', email: mail(), unitId: 'J02', title: 'ceo' })).body.error).toBe('unknown_title');
    const none = await hr.post('/api/employees').send({ name: '丁', email: mail(), unitId: 'J02' }); expect((await row(none.body.id)).title).toBeNull();
    const list = (await (await as('manager@example.test')).get('/api/employees')).body; expect(list.find(x => x.id === a.body.id)).toMatchObject({ title: 'hca', manager_id: null });
    expect((await hr.get('/api/employees/titles')).body.map(t => t.code)).toEqual(['boss', 'mgr', 'hrd', 'trn', 'acc', 'it', 'dir', 'sup', 'cm', 'sw', 'rn', 'ca', 'drv', 'hca']);
  });
  test('changing it needs the employee-edit permission, blank clears it, and the audit entry keeps the old value', async () => {
    const hr = await as('hr@example.test'), emp = await as('a@example.test'), id = 'J020003';
    expect((await emp.patch('/api/employees/' + id).send({ title: 'boss' })).status).toBe(403); expect((await row(id)).title).toBe('ca');
    expect((await hr.patch('/api/employees/' + id).send({ title: '日照社工' })).status).toBe(400);      // 中文名稱要和職稱表一模一樣（日照社工不是職稱，社工才是）
    expect((await hr.patch('/api/employees/' + id).send({ title: 'sw' })).status).toBe(200); expect((await row(id)).title).toBe('sw');
    expect((await hr.patch('/api/employees/' + id).send({ title: '' })).status).toBe(200); expect((await row(id)).title).toBeNull();
    await hr.patch('/api/employees/' + id).send({ title: 'ca' });
    const a = (await db.query("SELECT detail FROM audit_log WHERE action='employee_update' AND target=$1 ORDER BY id DESC LIMIT 2", [id])).rows; expect(JSON.stringify(a[1].detail)).toContain('"title":"sw"'); expect(a[0].detail.changed).toContain('title');
  });
});

describe('direct manager', () => {
  test('it must exist, cannot be the person themselves, and cannot make a loop; blank clears it', async () => {
    const hr = await as('hr@example.test'), mk = async name => (await hr.post('/api/employees').send({ name, email: mail(), unitId: 'J02' })).body.id;
    const [a, b, c] = [await mk('A'), await mk('B'), await mk('C')];
    expect((await hr.patch('/api/employees/' + a).send({ managerId: 'J029999' })).body.error).toBe('unknown_manager'); expect((await hr.patch('/api/employees/' + a).send({ managerId: a })).body.error).toBe('manager_is_self');
    expect((await hr.patch('/api/employees/' + a).send({ managerId: b })).status).toBe(200); expect((await hr.patch('/api/employees/' + b).send({ managerId: c })).status).toBe(200);
    expect((await hr.patch('/api/employees/' + c).send({ managerId: a })).body.error).toBe('manager_cycle'); expect((await hr.patch('/api/employees/' + b).send({ managerId: a })).body.error).toBe('manager_cycle');
    expect((await row(c)).manager_id).toBeNull(); expect((await hr.patch('/api/employees/' + a).send({ managerId: '' })).status).toBe(200); expect((await row(a)).manager_id).toBeNull();
    expect((await hr.post('/api/employees').send({ name: 'D', email: mail(), unitId: 'J02', managerId: 'J029999' })).body.error).toBe('unknown_manager');
    const d = await hr.post('/api/employees').send({ name: 'E', email: mail(), unitId: 'J02', managerId: 'j020001' }); expect((await row(d.body.id)).manager_id).toBe('J020001');   // 小寫也收
  });
});

describe('CSV import', () => {
  test('a 職稱 column takes codes or Chinese names, an unknown one is an error, and a blank one leaves an existing title alone', async () => {
    const hr = await as('hr@example.test'), e1 = mail(), e2 = mail(), e3 = mail();
    const csv = `姓名,email,單位代號,職稱\n甲,${e1},J02,居服員\n乙,${e2},J02,sw\n丙,${e3},J02,\n`;
    const dry = await hr.post('/api/employees/import').send({ csv }); expect(dry.body.counts).toMatchObject({ new: 3, error: 0 }); expect(dry.body.rows.map(r => r.title)).toEqual(['hca', 'sw', null]);
    expect((await hr.post('/api/employees/import').send({ csv, commit: true })).status).toBe(200);
    const t = async e => (await db.query('SELECT title FROM employees WHERE email=$1', [e])).rows[0].title; expect([await t(e1), await t(e2), await t(e3)]).toEqual(['hca', 'sw', null]);
    const again = `姓名,email,單位代號,職稱\n甲改,${e1},J02,\n乙改,${e2},J02,drv\n`; expect((await hr.post('/api/employees/import').send({ csv: again, commit: true })).status).toBe(200);
    expect([await t(e1), await t(e2)]).toEqual(['hca', 'drv']);                 // 空白不會清掉原本的職稱；有填就更新
    const bad = await hr.post('/api/employees/import').send({ csv: `姓名,email,單位代號,職稱\n丁,${mail()},J02,老大\n` }); expect(bad.body.counts.error).toBe(1); expect(bad.body.rows[0].errors.join()).toContain('職稱不認識');
    expect((await hr.post('/api/employees/import').send({ csv: `姓名,email,單位代號,職稱\n丁,${mail()},J02,老大\n`, commit: true })).status).toBe(422);
  });
});
