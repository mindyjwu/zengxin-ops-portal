/** 請假與加班精確到分鐘（12/10 專案負責人確認）：以前只收半小時為單位；現在整數分鐘都可以。舊的 `hours` 欄位仍收（換算成整數分鐘才行）。 */
const request = require('supertest');
const { createDb } = require('../server/db');
const { createApp } = require('../server/app');
const { seed } = require('../server/seed');

let db, app;
beforeAll(async () => {
  db = await createDb(); await seed(db);
  await db.query('UPDATE leave_settings SET delegate_required=false');
  app = createApp({ db, verifyGoogle: async () => ({}), config: { sessionSecret: 'test-secret-test-secret-test-secret-00', devLogin: true } });
});
afterAll(async () => { await db.close(); });
const as = async email => { const a = request.agent(app); expect((await a.post('/auth/dev-login').send({ email })).status).toBe(200); return a; };
let day = 0;
const nextDay = () => { day += 1; return `2034-03-${String((day % 27) + 1).padStart(2, '0')}`; };
const leave = (a, over = {}) => { const d = nextDay(); return a.post('/api/leave').send({ leaveType: 'annual', start: `${d}T08:00:00+08:00`, end: `${d}T17:00:00+08:00`, reason: 't', ...over }); };
const ot = (a, over = {}) => a.post('/api/overtime').send({ workDate: `2034-04-${String(((day += 1) % 27) + 1).padStart(2, '0')}`, startTime: '17:00', endTime: '23:00', comp: 'pay', reason: 't', ...over });

describe('leave', () => {
  test('a leave of 2 hours 32 minutes is kept exactly, and the answer shows both minutes and hours', async () => {
    const a = await as('a@example.test'), r = await leave(a, { minutes: 152 }); expect(r.status).toBe(201);
    const d = (await a.get('/api/requests/' + r.body.id)).body; expect(d).toMatchObject({ minutes: 152 }); expect(+d.hours).toBeCloseTo(2.5333, 4);
    expect((await db.query('SELECT minutes, hours FROM leave_requests WHERE request_id=$1', [r.body.id])).rows[0].minutes).toBe(152);
  });
  test('the old `hours` field still works when it is a whole number of minutes (2.5 = 150, 1.2 = 72), and is refused when it is not (1.2345)', async () => {
    const a = await as('a@example.test');
    expect((await leave(a, { hours: 2.5 })).status).toBe(201); expect((await leave(a, { hours: 1.2 })).status).toBe(201); expect((await leave(a, { hours: 8 })).status).toBe(201);
    expect((await leave(a, { hours: 1.2345 })).body.error).toBe('bad_duration');
  });
  test('bad durations are refused: zero, negative, fractional minutes, text, missing', async () => {
    const a = await as('a@example.test');
    for (const m of [0, -5, 2.5, 'abc', null, undefined, '']) expect([m, (await leave(a, { minutes: m })).body.error]).toEqual([m, 'bad_duration']);
    expect((await leave(a, {})).body.error).toBe('bad_duration');
  });
  test('it cannot be longer than the period it sits in, counted to the minute (540 fits 08:00–17:00, 541 does not)', async () => {
    const a = await as('a@example.test'); expect((await leave(a, { minutes: 541 })).body.error).toBe('hours_exceed_period'); expect((await leave(a, { minutes: 540 })).status).toBe(201);
  });
  test('quota is counted in minutes: 14 days of personal leave is 6720 minutes; the last minute over is refused with the minutes left', async () => {
    await db.query("INSERT INTO employees (id,name,email,unit_id,role,manager_id,hired_at) VALUES ('J020010','乙','b@example.test','J02','employee','J020001','2024-01-01') ON CONFLICT DO NOTHING"); const a = await as('b@example.test');
    const y = new Date().getFullYear(), put = async (m, d) => (await a.post('/api/leave').send({ leaveType: 'personal', start: `${y}-${d}T08:00:00+08:00`, end: `${y}-${d}T20:00:00+08:00`, minutes: m, reason: 't' }));
    for (const [m, d] of [[480, '02-02'], [480, '02-04'], [480, '02-05'], [480, '02-06'], [480, '02-09'], [480, '02-10'], [480, '02-11'], [480, '02-12'], [480, '02-13'], [480, '02-16'], [480, '02-17'], [480, '02-18'], [480, '02-19']]) expect((await put(m, d)).status).toBe(201);
    const bal = (await a.get('/api/leave/balance')).body.find(x => x.code === 'personal'); expect(bal).toMatchObject({ usedMin: 0, pendingMin: 6240, leftMin: 480, quotaMin: 6720 });
    const over = await put(481, '02-20'); expect(over.status).toBe(422); expect(over.body).toMatchObject({ error: 'quota_exceeded', leftMin: 480, requestedMin: 481 });
    expect((await put(480, '02-20')).status).toBe(201);                                     // 剛好用完
  });
  test('the balance reports minutes and hours together (hours keep the old meaning)', async () => {
    const a = await as('a@example.test'), b = (await a.get('/api/leave/balance')).body.find(x => x.code === 'annual');
    expect(Object.keys(b)).toEqual(expect.arrayContaining(['quota', 'used', 'pending', 'left', 'quotaMin', 'usedMin', 'pendingMin', 'leftMin']));
    if (b.quotaMin != null) expect(b.quota).toBeCloseTo(b.quotaMin / 60, 3);
  });
});

describe('overtime', () => {
  test('overtime of 1 hour 15 minutes is kept exactly (not rounded to half hours) and `hours` still works', async () => {
    const a = await as('a@example.test'), r = await ot(a, { minutes: 75, endTime: '18:15' }); expect(r.status).toBe(201);
    const d = (await a.get('/api/requests/' + r.body.id)).body; expect(d.minutes).toBe(75); expect(+d.hours).toBeCloseTo(1.25, 4);
    expect((await ot(a, { hours: 1.5, endTime: '18:30' })).status).toBe(201); expect((await ot(a, { hours: 1.2345 })).body.error).toBe('bad_duration');
  });
  test('limits: more than 12 hours is refused, the minutes cannot exceed the time range, bad durations are refused', async () => {
    const a = await as('a@example.test');
    expect((await ot(a, { minutes: 721, startTime: '06:00', endTime: '23:00' })).body.error).toBe('overtime_over_12_hours'); expect((await ot(a, { minutes: 720, startTime: '06:00', endTime: '23:00' })).status).toBe(201);
    expect((await ot(a, { minutes: 61, startTime: '17:00', endTime: '18:00' })).body.error).toBe('hours_exceed_time_range'); expect((await ot(a, { minutes: 60, startTime: '17:00', endTime: '18:00' })).status).toBe(201);
    for (const m of [0, -1, 1.5, 'x']) expect((await ot(a, { minutes: m })).body.error).toBe('bad_duration');
  });
  test('the 46-hour monthly cap is counted in minutes: 2760 fits exactly, one more minute does not', async () => {
    await db.query("INSERT INTO employees (id,name,email,unit_id,role,manager_id,hired_at) VALUES ('J020010','乙','b@example.test','J02','employee','J020001','2024-01-01') ON CONFLICT DO NOTHING"); const a = await as('b@example.test'), base = '2034-06', put = (d, m) => a.post('/api/overtime').send({ workDate: `${base}-${d}`, startTime: '06:00', endTime: '20:00', minutes: m, comp: 'pay', reason: 't' });
    for (const d of ['01', '02', '03']) expect((await put(d, 720)).status).toBe(201);          // 2160
    expect((await put('04', 600)).status).toBe(201);                                         // 2760 = 46 小時整
    const over = await put('05', 1); expect(over.status).toBe(422); expect(over.body).toMatchObject({ error: 'monthly_overtime_cap', cap: 46, usedMin: 2760, capMin: 2760 });
  });
  test('compensatory time earned from overtime is counted in minutes and can be taken as leave to the minute', async () => {
    const a = await as('a@example.test'), emp = 'J020003';
    const mgr = await as('manager@example.test'), hr = await as('hr@example.test');
    const r = await ot(a, { minutes: 95, comp: 'comp', endTime: '18:35' }); expect(r.status).toBe(201);
    await mgr.post(`/api/requests/${r.body.id}/approve`).send({}); await hr.post(`/api/requests/${r.body.id}/approve`).send({});
    const bal = (await a.get('/api/leave/balance')).body.find(x => x.code === 'comp'); expect(bal.quotaMin).toBeGreaterThanOrEqual(95); expect(emp).toBeTruthy();
    const y = new Date().getFullYear(), take = m => a.post('/api/leave').send({ leaveType: 'comp', start: `${y}-12-29T08:00:00+08:00`, end: `${y}-12-29T17:00:00+08:00`, minutes: m, reason: 't' });
    expect((await take(bal.leftMin + 1)).body.error).toBe('quota_exceeded'); expect((await take(bal.leftMin)).status).toBe(201);
  });
});
