/**
 * 請假、加班、補打卡與簽核 API。
 *
 * 簽核路徑（沿用原型）：申請人送出 → 直屬主管核准（pending）→ 人資複核（countersign）→ 核准（approved）。
 * 任何待簽階段都可以駁回（要寫理由）或由申請人抽單；核准後可以銷假。
 * 規則都在伺服器執行：誰能簽、額度、重疊、加班上限，網頁只是介面。
 */
const express = require('express');
const { can } = require('./permissions');
const { leaveBalance, taipei, OT_MONTH_CAP_H } = require('./leave-rules');

const OPEN = ['delegate', 'pending', 'countersign'];   // 等代理人、等主管、等人資：都算「還在簽核中」
const DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const noPrefix = { leave: 'L', overtime: 'OT', punch_fix: 'F' };
const display = r => noPrefix[r.kind] + r.id;
/** 要收據的假別（病假）的收據狀態：沒附檔＝待補（可以事後補送，所以不擋簽核）；附了＝已提供。pendingDays＝送出後過了幾天還沒補（台北日期）。其他單回 null。
 *  補送期限與逾期怎麼處理，同事還沒回覆，所以這裡不判斷逾期，只列出來給人資看。 */
async function receiptInfo(q, row) {
  if (row.kind !== 'leave') return null;
  const t = (await q('SELECT t.receipt_required AS r FROM leave_requests l JOIN leave_types t ON t.code=l.leave_type WHERE l.request_id=$1', [row.id])).rows[0];
  if (!t || !t.r) return null;
  const n = +(await q("SELECT count(*)::int AS n FROM attachments WHERE owner_kind='request' AND owner_id=$1 AND deleted_at IS NULL", [String(row.id)])).rows[0].n;
  const days = Math.max(0, Math.round((new Date(taipei(new Date()).date) - new Date(taipei(new Date(row.filed_at)).date)) / 86400000));
  return { required: true, status: n ? 'provided' : 'pending', count: n, pendingDays: n ? 0 : days };
}
/** 請假與加班的時間長度：收 `minutes`（整數分鐘）或舊的 `hours`（小時，換算成分鐘後要剛好是整數分鐘）；回傳 { minutes } 或 { error }。不再要求半小時為單位（12/10）。 */
function parseDuration(b) {
  let m;
  if (b.minutes !== undefined && b.minutes !== null && b.minutes !== '') m = Number(b.minutes);
  else if (b.hours !== undefined && b.hours !== null && b.hours !== '') { const h = Number(b.hours); m = Math.round(h * 60); if (!Number.isFinite(h) || Math.abs(h * 60 - m) >= 0.01) return { error: 'bad_duration' }; }
  else return { error: 'bad_duration' };
  return Number.isInteger(m) && m > 0 && m <= 1e6 ? { minutes: m } : { error: 'bad_duration' };
}
const hoursOf = m => Math.round(m / 60 * 10000) / 10000;
const keepUntil = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear() + 5, d.getUTCMonth(), d.getUTCDate())).toISOString().slice(0, 10);

/** 這個人現在可不可以處理這張單（依狀態決定是代理人關、主管關還是人資關） */
function canAct(actor, r) {
  if (actor.id === r.emp_id) return false;                                   // 不能簽自己的單
  if (r.status === 'delegate') return r.delegate_id === actor.id;           // 只有被指定的代理人；主管與人資這時還不能動
  if (r.status === 'pending') return r.manager_id === actor.id || (can(actor.role, 'approve') && can(actor.role, 'mgmt') && can(actor.role, 'exportAll'));
  if (r.status === 'countersign') return can(actor.role, 'finalize');
  return false;
}
const canSee = (actor, r) => actor.id === r.emp_id || r.delegate_id === actor.id || canAct(actor, r) || r.manager_id === actor.id || (can(actor.role, 'mgmt') && can(actor.role, 'exportAll'));

function requestsRouter({ db, audit }) {
  const r = express.Router();
  const fail = (res, code, error, extra) => res.status(code).json({ error, ...extra });

  const load = async (q, id) => (await q(`SELECT r.*, e.manager_id, e.name AS emp_name, d.name AS delegate_name FROM requests r JOIN employees e ON e.id=r.emp_id LEFT JOIN employees d ON d.id=r.delegate_id WHERE r.id=$1`, [id])).rows[0];
  const detail = async (q, row) => {
    const d = row.kind === 'leave' ? (await q('SELECT l.leave_type, t.name AS leave_type_name, l.start_at, l.end_at, l.hours, l.minutes FROM leave_requests l JOIN leave_types t ON t.code=l.leave_type WHERE l.request_id=$1', [row.id])).rows[0]
      : row.kind === 'overtime' ? (await q('SELECT work_date, start_time, end_time, hours, minutes, comp FROM overtime_requests WHERE request_id=$1', [row.id])).rows[0]
        : (await q('SELECT fix_date, punch_kind, fix_time FROM punch_fix_requests WHERE request_id=$1', [row.id])).rows[0];
    return { no: display(row), id: +row.id, kind: row.kind, empId: row.emp_id, empName: row.emp_name, status: row.status, reason: row.reason, filedAt: row.filed_at, ...(row.kind === 'leave' ? { delegateId: row.delegate_id, delegateName: row.delegate_name } : {}), ...d, receipt: await receiptInfo(q, row) };
  };

  const submit = async (req, res, kind, body, validate, insertDetail) => {
    const me = (await db.query('SELECT id, name, hired_at FROM employees WHERE id=$1', [req.user.id])).rows[0];
    const v = await validate(me, body);
    if (v.error) return fail(res, v.code || 400, v.error, v.extra);
    try {
      const id = await db.tx(async q => {
        const ins = await q('INSERT INTO requests (kind, emp_id, reason, keep_until, delegate_id, status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [kind, me.id, String(body.reason || '').slice(0, 500) || null, keepUntil(), v.delegate || null, v.delegate ? 'delegate' : 'pending']);
        await insertDetail(q, ins.rows[0].id, v);
        await q("INSERT INTO approvals (request_id, step, action, actor_id) VALUES ($1,'applicant','submit',$2)", [ins.rows[0].id, me.id]);
        return ins.rows[0].id;
      });
      await audit(req, 'request_submit', noPrefix[kind] + id, { kind });
      res.status(201).json({ id: +id, no: noPrefix[kind] + id, status: v.delegate ? 'delegate' : 'pending', receipt: await receiptInfo(db.query, { id, kind, filed_at: new Date() }) });
    } catch (e) {
      if (/overlaps/.test(e.message)) return fail(res, 409, 'leave_overlaps');
      throw e;
    }
  };

  /* ---- 職務代理人（12/9 會議）：請假流程 申請人 → 職務代理人 → 主管 → 人資 ----
     暫定規則（同事還沒回覆，見 docs/DECISIONS.md）：代理人只能是在職的別人；「一定要選」是設定（預設要）；代理人可以同意或婉拒（婉拒要寫理由，單就結束，請申請人重送）；
     代理人沒回應就一直等，申請人可以改選另一位或抽單。 */
  const delegateRequired = async () => (await db.query('SELECT delegate_required AS r FROM leave_settings WHERE id=1')).rows[0].r;
  async function checkDelegate(meId, raw) {
    const id = raw == null || raw === '' ? null : String(raw).toUpperCase();
    if (!id) return (await delegateRequired()) ? { error: 'delegate_required' } : { id: null };
    if (id === meId) return { error: 'bad_delegate' };
    const d = (await db.query("SELECT id FROM employees WHERE id=$1 AND status='active'", [id])).rows[0];
    return d ? { id: d.id } : { error: 'bad_delegate' };
  }
  r.get('/leave/delegates', async (req, res) => res.json((await db.query("SELECT id, name FROM employees WHERE status='active' AND id <> $1 ORDER BY id", [req.user.id])).rows));   // 只給編號與姓名，讓人挑代理人
  r.get('/leave/settings', async (req, res) => res.json({ delegateRequired: await delegateRequired() }));
  r.put('/leave/settings', async (req, res) => {
    if (!can(req.user.role, 'finalize')) { await audit(req, 'denied', '/api/leave/settings', { need: 'finalize' }); return fail(res, 403, 'forbidden'); }
    const v = (req.body || {}).delegateRequired; if (typeof v !== 'boolean') return fail(res, 400, 'bad_setting');
    const before = await delegateRequired(); await db.query('UPDATE leave_settings SET delegate_required=$1 WHERE id=1', [v]);
    await audit(req, 'leave_settings_change', null, { delegateRequired: { before, after: v } }); res.json({ ok: true });
  });

  /* ---- 請假 ---- */
  r.post('/leave', (req, res) => submit(req, res, 'leave', req.body || {}, async (me, b) => {
    const start = new Date(b.start), end = new Date(b.end), dur = parseDuration(b);
    if (isNaN(start) || isNaN(end) || end <= start) return { error: 'bad_period' };
    if (dur.error) return dur;
    const minutes = dur.minutes;
    if (minutes > (end - start) / 60000 + 1e-6) return { error: 'hours_exceed_period' };
    const t = (await db.query('SELECT code, designated_only, active FROM leave_types WHERE code=$1', [b.leaveType])).rows[0];
    if (!t || !t.active) return { error: 'unknown_leave_type' };
    if (t.designated_only) return { error: 'leave_type_for_designated_staff_only', code: 403 };
    const delegate = await checkDelegate(me.id, b.delegateId);
    if (delegate.error) return delegate;
    const bal = await leaveBalance(db.query, me, t.code, start);
    const cap = (await db.query('SELECT quota_days, cap_scope FROM leave_types WHERE code=$1', [t.code])).rows[0];
    if (cap.cap_scope === 'event' && cap.quota_days != null && minutes > Math.round(+cap.quota_days * 8 * 60)) return { error: 'exceeds_per_event_limit', code: 422, extra: { limitHours: +cap.quota_days * 8, limitMinutes: Math.round(+cap.quota_days * 8 * 60) } };
    if (bal.leftMin != null && minutes > bal.leftMin) return { error: 'quota_exceeded', code: 422, extra: { left: bal.left, requested: hoursOf(minutes), leftMin: bal.leftMin, requestedMin: minutes } };
    return { type: t.code, start, end, minutes, delegate: delegate.id };
  }, (q, id, v) => q('INSERT INTO leave_requests (request_id, leave_type, start_at, end_at, hours, minutes) VALUES ($1,$2,$3,$4,$5,$6)', [id, v.type, v.start.toISOString(), v.end.toISOString(), hoursOf(v.minutes), v.minutes])));

  r.get('/leave/balance', async (req, res) => {
    const me = (await db.query('SELECT id, hired_at FROM employees WHERE id=$1', [req.user.id])).rows[0], now = new Date();
    const types = (await db.query('SELECT code, name, pay_ratio, receipt_required FROM leave_types WHERE active AND NOT designated_only ORDER BY code')).rows;
    const out = [];
    for (const t of types) { const b = await leaveBalance(db.query, me, t.code, now); out.push({ code: t.code, name: t.name, payRatio: +t.pay_ratio, receiptRequired: !!t.receipt_required, ...b }); }
    res.json(out);
  });

  /* ---- 加班 ---- */
  r.post('/overtime', (req, res) => submit(req, res, 'overtime', req.body || {}, async (me, b) => {
    const dur = parseDuration(b);
    if (!DATE.test(b.workDate || '') || !TIME.test(b.startTime || '') || !TIME.test(b.endTime || '')) return { error: 'bad_date_or_time' };
    if (!['pay', 'comp'].includes(b.comp)) return { error: 'comp_must_be_pay_or_comp' };
    if (dur.error) return dur;
    const minutes = dur.minutes;
    if (minutes > 720) return { error: 'overtime_over_12_hours' };
    const [sh, sm] = b.startTime.split(':').map(Number), [eh, em] = b.endTime.split(':').map(Number);
    if ((eh * 60 + em) - (sh * 60 + sm) < minutes) return { error: 'hours_exceed_time_range' };
    const month = b.workDate.slice(0, 7);
    const used = +(await db.query(`SELECT COALESCE(SUM(o.minutes),0) AS m FROM overtime_requests o JOIN requests r ON r.id=o.request_id WHERE r.emp_id=$1 AND to_char(o.work_date,'YYYY-MM')=$2 AND r.status IN ('pending','countersign','approved')`, [me.id, month])).rows[0].m;
    if (used + minutes > OT_MONTH_CAP_H * 60) return { error: 'monthly_overtime_cap', code: 422, extra: { cap: OT_MONTH_CAP_H, used: hoursOf(used), usedMin: used, capMin: OT_MONTH_CAP_H * 60 } };
    return { workDate: b.workDate, startTime: b.startTime, endTime: b.endTime, minutes, comp: b.comp };
  }, (q, id, v) => q('INSERT INTO overtime_requests (request_id, work_date, start_time, end_time, hours, minutes, comp) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, v.workDate, v.startTime, v.endTime, hoursOf(v.minutes), v.minutes, v.comp])));

  /* ---- 補打卡 ---- */
  r.post('/punch-fix', (req, res) => submit(req, res, 'punch_fix', req.body || {}, async (me, b) => {
    if (!DATE.test(b.fixDate || '') || !TIME.test(b.fixTime || '')) return { error: 'bad_date_or_time' };
    if (!['in', 'out'].includes(b.kind)) return { error: 'bad_kind' };
    if (b.fixDate > taipei(new Date()).date) return { error: 'cannot_fix_the_future' };
    return { fixDate: b.fixDate, fixTime: b.fixTime, kind: b.kind };
  }, (q, id, v) => q('INSERT INTO punch_fix_requests (request_id, fix_date, punch_kind, fix_time) VALUES ($1,$2,$3,$4)', [id, v.fixDate, v.kind, v.fixTime])));

  /* ---- 查詢 ---- */
  r.get('/requests', async (req, res) => {
    const rows = (await db.query('SELECT id, kind FROM requests WHERE emp_id=$1 ORDER BY id DESC LIMIT 100', [req.user.id])).rows;
    const out = []; for (const x of rows) out.push(await detail(db.query, await load(db.query, x.id)));
    res.json(out);
  });
  r.get('/requests/inbox', async (req, res) => {
    const rows = (await db.query(`SELECT r.id FROM requests r WHERE r.status IN ('delegate','pending','countersign') ORDER BY r.id LIMIT 500`)).rows;
    const out = [];
    for (const x of rows) { const row = await load(db.query, x.id); if (canAct(req.user, row)) out.push(await detail(db.query, row)); }
    res.json(out);
  });
  /* 待補收據清單（人資與管理階層）：要收據、還沒附檔、而且還有效（沒被駁回、抽單、銷假）的請假單，等最久的排前面 */
  r.get('/requests/receipts-pending', async (req, res) => {
    if (!(can(req.user.role, 'finalize') || (can(req.user.role, 'mgmt') && can(req.user.role, 'exportAll')))) { await audit(req, 'denied', '/api/requests/receipts-pending', { need: 'finalize' }); return fail(res, 403, 'forbidden'); }
    const rows = (await db.query(`SELECT r.id FROM requests r JOIN leave_requests l ON l.request_id=r.id JOIN leave_types t ON t.code=l.leave_type
      WHERE r.kind='leave' AND t.receipt_required AND r.status IN ('delegate','pending','countersign','approved')
        AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.owner_kind='request' AND a.owner_id=r.id::text AND a.deleted_at IS NULL) ORDER BY r.id LIMIT 300`)).rows;
    const out = []; for (const x of rows) out.push(await detail(db.query, await load(db.query, x.id)));
    res.json(out);
  });
  r.get('/requests/:id', async (req, res) => {
    const row = await load(db.query, +req.params.id || 0);
    if (!row || !canSee(req.user, row)) return fail(res, row ? 403 : 404, row ? 'forbidden' : 'not_found');
    const history = (await db.query(`SELECT a.step, a.action, a.actor_id, e.name AS actor_name, a.comment, a.at FROM approvals a JOIN employees e ON e.id=a.actor_id WHERE a.request_id=$1 ORDER BY a.id`, [row.id])).rows;
    res.json({ ...(await detail(db.query, row)), history, canAct: canAct(req.user, row) });
  });

  /* 申請人在「等代理人」時可以改選另一位（代理人沒回應、或選錯人），換人會留紀錄 */
  r.patch('/requests/:id/delegate', async (req, res) => {
    const id = /^\d+$/.test(req.params.id) ? +req.params.id : 0, row = id ? await load(db.query, id) : null;
    if (!row || row.kind !== 'leave') return fail(res, 404, 'not_found');
    if (row.emp_id !== req.user.id) { await audit(req, 'denied', '/api/requests/' + id + '/delegate', { why: 'not_applicant' }); return fail(res, 403, 'forbidden'); }
    if (row.status !== 'delegate') return fail(res, 409, 'not_waiting_for_delegate');
    const d = await checkDelegate(req.user.id, (req.body || {}).delegateId); if (d.error || !d.id) return fail(res, 400, d.error || 'delegate_required');
    if (d.id === row.delegate_id) return fail(res, 400, 'same_delegate');
    await db.query("UPDATE requests SET delegate_id=$1 WHERE id=$2 AND status='delegate'", [d.id, id]);
    await audit(req, 'request_change_delegate', display(row), { from: row.delegate_id, to: d.id });
    res.json({ ok: true, delegateId: d.id });
  });

  /* ---- 簽核動作 ---- */
  const act = (action) => async (req, res) => {
    const comment = String((req.body || {}).comment || '').trim().slice(0, 500);
    try {
      const out = await db.tx(async q => {
        const row = (await q(`SELECT r.*, e.manager_id FROM requests r JOIN employees e ON e.id=r.emp_id WHERE r.id=$1 FOR UPDATE OF r`, [+req.params.id || 0])).rows[0];
        if (!row) return { code: 404, error: 'not_found' };
        const isApplicant = row.emp_id === req.user.id;
        let to, step;
        if (action === 'withdraw') { if (!isApplicant || !OPEN.includes(row.status)) return { code: isApplicant ? 409 : 403, error: isApplicant ? 'not_open' : 'forbidden' }; to = 'withdrawn'; step = 'applicant'; }
        else if (action === 'cancel') {
          const future = row.kind === 'leave' && new Date((await q('SELECT start_at FROM leave_requests WHERE request_id=$1', [row.id])).rows[0].start_at) > new Date();
          if (row.status !== 'approved') return { code: 409, error: 'only_approved_can_be_cancelled' };
          if (!((isApplicant && future) || can(req.user.role, 'finalize'))) return { code: 403, error: 'forbidden' };
          to = 'cancelled'; step = isApplicant ? 'applicant' : 'hr';
        } else {
          if (!OPEN.includes(row.status)) return { code: 409, error: 'not_open' };
          if (!canAct(req.user, row)) return { code: 403, error: 'forbidden' };
          step = row.status === 'delegate' ? 'delegate' : row.status === 'pending' ? 'manager' : 'hr';
          if (action === 'reject') { if (!comment) return { code: 400, error: 'reject_needs_reason' }; to = 'rejected'; }
          else to = row.status === 'delegate' ? 'pending' : row.status === 'pending' ? 'countersign' : 'approved';
        }
        await q('UPDATE requests SET status=$1 WHERE id=$2', [to, row.id]);
        await q('INSERT INTO approvals (request_id, step, action, actor_id, comment) VALUES ($1,$2,$3,$4,$5)', [row.id, step, action, req.user.id, comment || null]);
        if (to === 'approved' && row.kind === 'punch_fix') {   // 補打卡核准：把這一筆補進打卡紀錄（標示來源是補打卡）
          const f = (await q('SELECT fix_date, punch_kind, fix_time FROM punch_fix_requests WHERE request_id=$1', [row.id])).rows[0];
          const d = f.fix_date instanceof Date ? f.fix_date.toISOString().slice(0, 10) : String(f.fix_date).slice(0, 10);
          await q("INSERT INTO punches (emp_id, kind, at, net_kind, source, keep_until) VALUES ($1,$2,($3::date + $4::time) AT TIME ZONE 'Asia/Taipei','fix','fix',$5)", [row.emp_id, f.punch_kind, d, f.fix_time, keepUntil()]);
        }
        return { ok: true, status: to, row };
      });
      if (out.error) { await audit(req, 'denied', '/api/requests/' + req.params.id, { action, why: out.error }); return fail(res, out.code, out.error); }
      await audit(req, 'request_' + action, display(out.row), { to: out.status });
      res.json({ ok: true, status: out.status });
    } catch (e) { throw e; }
  };
  r.post('/requests/:id/approve', act('approve'));
  r.post('/requests/:id/reject', act('reject'));
  r.post('/requests/:id/withdraw', act('withdraw'));
  r.post('/requests/:id/cancel', act('cancel'));

  return r;
}

module.exports = { requestsRouter, canAct, canSee, OPEN };
