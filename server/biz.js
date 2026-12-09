/**
 * 簽核申請單 API（報價單、出差申請、零佣金申請）：依組織圖 V3 逐層往上簽。路徑與金額規則見 server/biz-chain.js。
 * 欄位、金額門檻、辦理期限都是暫定（需求端還沒提供），畫面與文件都標示。
 *
 * 規則都在伺服器：申請人不能簽自己的單、只有「輪到的人」能簽、駁回要寫理由、只有申請人能抽單、核准後由申請人或人資結案。
 * 送出時把簽核路徑存起來（biz_steps），之後組織或職稱改了不會改變已送出的單；每個動作寫進只能新增的 biz_log 與稽核紀錄。
 */
const express = require('express');
const { can } = require('./permissions');
const { chainFor, checkRules, V3 } = require('./biz-chain');
const { taipei } = require('./leave-rules');

const KINDS = {
  quote: { zh: '報價單', prefix: 'B', fields: [
    { k: 'who', zh: '對象／案名', req: true }, { k: 'amount', zh: '報價金額（元）', type: 'number', req: true }, { k: 'note', zh: '說明', long: true }] },
  trip: { zh: '出差申請', prefix: 'B', fields: [
    { k: 'dest', zh: '出差地點', req: true }, { k: 'from', zh: '出發日', type: 'date', req: true }, { k: 'to', zh: '返回日', type: 'date', req: true },
    { k: 'amount', zh: '預估費用（元）', type: 'number', req: true }, { k: 'note', zh: '事由', req: true, long: true }] },
  zero: { zh: '零佣金申請', prefix: 'B', fields: [
    { k: 'who', zh: '對象／案名', req: true }, { k: 'amount', zh: '涉及金額（元）', type: 'number', req: true }, { k: 'note', zh: '原因', req: true, long: true }] }
};
const DATE = /^\d{4}-\d{2}-\d{2}$/, MAX_AMOUNT = 999_999_999;
const no = id => 'B' + id;
const keepUntil = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear() + 5, d.getUTCMonth(), d.getUTCDate())).toISOString().slice(0, 10);
const ymd = v => v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? null : String(v).slice(0, 10);
const isRealDate = s => { if (!DATE.test(s)) return false; const d = new Date(s + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === s; };

/** 檢查並整理表單欄位；回傳 { fields, amount } 或 { error } */
function checkFields(kind, input) {
  const def = KINDS[kind]; if (!def) return { error: 'unknown_kind' };
  const b = input && typeof input === 'object' ? input : {}, fields = {}; let amount = 0;
  for (const f of def.fields) {
    const raw = b[f.k], v = raw == null ? '' : String(raw).trim();
    if (f.req && !v) return { error: 'field_required', field: f.k };
    if (f.type === 'number') {
      const n = Number(v); if (!/^\d+$/.test(v) || !Number.isSafeInteger(n) || n > MAX_AMOUNT) return { error: 'bad_amount', field: f.k };
      amount = n; continue;
    }
    if (f.type === 'date') { if (!isRealDate(v)) return { error: 'bad_date', field: f.k }; fields[f.k] = v; continue; }
    if (v.length > (f.long ? 1000 : 200)) return { error: 'too_long', field: f.k };
    if (v) fields[f.k] = v;
  }
  if (kind === 'trip' && fields.to < fields.from) return { error: 'trip_ends_before_it_starts' };
  return { fields, amount };
}

function bizRouter({ db, audit }) {
  const r = express.Router();
  const fail = (res, code, error, extra) => res.status(code).json({ error, ...extra });
  const today = () => taipei(new Date()).date;

  const settings = async q => { const s = (await q('SELECT due_days, rules FROM biz_settings WHERE id=1')).rows[0]; return { dueDays: s.due_days, rules: s.rules }; };
  const staffList = async q => (await q('SELECT id, name, unit_id, title, manager_id, status FROM employees ORDER BY id')).rows;   // 含已停用的人：直屬主管離職時要穿過他往上找，但他不會被排進簽核
  const seeAll = u => can(u.role, 'mgmt') && can(u.role, 'exportAll');

  const shape = (row, steps, nameOf) => {
    const late = row.status === 'pending' && today() > ymd(row.due_on);
    return {
      no: no(row.id), id: +row.id, kind: row.kind, kindName: KINDS[row.kind].zh, empId: row.emp_id, empName: row.emp_name || null, amount: +row.amount, fields: row.fields,
      status: row.status, cur: row.cur, fallback: row.fallback, filedOn: ymd(row.filed_on), dueOn: ymd(row.due_on), late, lateDays: late ? Math.round((new Date(today()) - new Date(ymd(row.due_on))) / 86400000) : 0,
      closedOn: ymd(row.closed_on),
      steps: steps.map(s => ({ idx: s.idx, role: s.role_label, approverId: s.approver_id, approverName: s.approver_id ? nameOf(s.approver_id) : null, state: s.state, actedOn: ymd(s.acted_on), note: s.note }))
    };
  };
  const names = async q => { const m = new Map((await q('SELECT id, name FROM employees')).rows.map(x => [x.id, x.name])); return id => m.get(id) || id; };
  const loadRow = (q, id, lock) => q(`SELECT b.*, e.name AS emp_name FROM biz_requests b JOIN employees e ON e.id=b.emp_id WHERE b.id=$1${lock ? ' FOR UPDATE OF b' : ''}`, [id]).then(x => x.rows[0]);
  const loadSteps = (q, id) => q('SELECT idx, role_label, approver_id, state, acted_on, note FROM biz_steps WHERE request_id=$1 ORDER BY idx', [id]).then(x => x.rows);
  const canSee = (u, row, steps) => u.id === row.emp_id || steps.some(s => s.approver_id === u.id) || seeAll(u);

  /* ---- 表單與設定 ---- */
  r.get('/config', async (req, res) => {
    const s = await settings(db.query);
    res.json({ kinds: Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, { zh: v.zh, fields: v.fields }])), dueDays: s.dueDays, rules: s.rules, canEditSettings: can(req.user.role, 'perms'),
      chains: V3.chains.map(c => ({ zh: c.zh, chain: c.chain })), provisional: ['金額門檻（預設每一層都要簽）', '辦理期限天數', '表單欄位', '同一職位有多人時由誰簽', '誰能結案'] });
  });
  r.put('/settings', async (req, res) => {
    if (!can(req.user.role, 'perms')) { await audit(req, 'denied', '/api/biz/settings', { need: 'perms' }); return fail(res, 403, 'forbidden'); }
    const b = req.body || {}, dueDays = Number(b.dueDays);
    if (!Number.isInteger(dueDays) || dueDays < 1 || dueDays > 60) return fail(res, 400, 'bad_due_days');
    const bad = checkRules(b.rules); if (bad) return fail(res, 400, bad);
    const before = await settings(db.query);
    await db.query('UPDATE biz_settings SET due_days=$1, rules=$2::jsonb WHERE id=1', [dueDays, JSON.stringify(b.rules)]);
    await audit(req, 'biz_settings_change', null, { before, after: { dueDays, rules: b.rules } });
    res.json({ ok: true });
  });

  /* ---- 路徑預覽（送出前先看會簽給誰） ---- */
  r.get('/path', async (req, res) => {
    const amount = Number(req.query.amount || 0);
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_AMOUNT) return fail(res, 400, 'bad_amount');
    const staff = await staffList(db.query), me = staff.find(s => s.id === req.user.id && s.status === 'active'), s = await settings(db.query);
    if (!me) return fail(res, 403, 'forbidden');
    const c = chainFor(me, staff, amount, s.rules), nm = new Map(staff.map(x => [x.id, x.name]));
    res.json({ fallback: c.fallback, levels: c.levels, steps: c.steps.map(x => ({ role: x.label, approverId: x.approverId, approverName: x.approverId ? nm.get(x.approverId) : null })), hasApprover: c.steps.some(x => x.approverId), top: !c.fallback && c.steps.length === 0 });
  });

  /* ---- 送出 ---- */
  r.post('/requests', async (req, res) => {
    const b = req.body || {}, v = checkFields(b.kind, b.fields); if (v.error) return fail(res, 400, v.error, v.field ? { field: v.field } : undefined);
    const out = await db.tx(async q => {
      const staff = await staffList(q), me = staff.find(s => s.id === req.user.id && s.status === 'active'); if (!me) return { code: 403, error: 'forbidden' };
      const set = await settings(q), c = chainFor(me, staff, v.amount, set.rules);
      /* 路徑上沒有任何人可以簽：申請人真的在圖上的最上層（老闆）才直接核准；其他情況（職稱沒設、上面全是空缺、沒有直屬主管）不自動核准，
         資料有問題時寧可擋下，請人資補職稱或直屬主管 */
      const top = !c.fallback && c.steps.length === 0, hasApprover = c.steps.some(x => x.approverId);
      if (!top && !hasApprover) return { code: 422, error: 'no_approver' };
      const day = today();
      const ins = await q('INSERT INTO biz_requests (kind, emp_id, amount, fields, filed_on, due_on, keep_until, fallback, status, cur) VALUES ($1,$2,$3,$4::jsonb,$5::date,$5::date + $6::int,$7,$8,$9,-1) RETURNING id', [b.kind, me.id, v.amount, JSON.stringify(v.fields), day, set.dueDays, keepUntil(), c.fallback, top ? 'approved' : 'pending']);
      const id = ins.rows[0].id; let first = -1;
      for (let i = 0; i < c.steps.length; i++) {
        const s = c.steps[i]; if (s.approverId && first < 0) first = i;
        await q('INSERT INTO biz_steps (request_id, idx, role_label, approver_id, state) VALUES ($1,$2,$3,$4,$5)', [id, i, s.label, s.approverId, s.approverId ? 'wait' : 'skip']);
      }
      if (!top) await q('UPDATE biz_requests SET cur=$1 WHERE id=$2', [first, id]);
      await q("INSERT INTO biz_log (request_id, action, actor_id) VALUES ($1,'submit',$2)", [id, me.id]);
      return { id, steps: c.steps.length, top };
    });
    if (out.error) { if (out.code === 403) await audit(req, 'denied', '/api/biz/requests', { why: out.error }); return fail(res, out.code, out.error); }
    await audit(req, 'biz_submit', no(out.id), { kind: b.kind, amount: v.amount });
    res.status(201).json({ id: +out.id, no: no(out.id), status: out.top ? 'approved' : 'pending' });
  });

  /* ---- 查詢 ---- */
  r.get('/requests', async (req, res) => {
    const rows = (await db.query('SELECT id FROM biz_requests WHERE emp_id=$1 ORDER BY id DESC LIMIT 200', [req.user.id])).rows, nm = await names(db.query), out = [];
    for (const x of rows) out.push(shape(await loadRow(db.query, x.id), await loadSteps(db.query, x.id), nm));
    res.json(out);
  });
  r.get('/requests/inbox', async (req, res) => {
    const rows = (await db.query(`SELECT b.id FROM biz_requests b JOIN biz_steps s ON s.request_id=b.id AND s.idx=b.cur WHERE b.status='pending' AND s.approver_id=$1 AND b.emp_id <> $1 ORDER BY b.id LIMIT 200`, [req.user.id])).rows, nm = await names(db.query), out = [];
    for (const x of rows) out.push(shape(await loadRow(db.query, x.id), await loadSteps(db.query, x.id), nm));
    res.json(out);
  });
  r.get('/requests/:id', async (req, res) => {
    const id = /^\d+$/.test(req.params.id) ? +req.params.id : 0, row = id ? await loadRow(db.query, id) : null;
    if (!row) return fail(res, 404, 'not_found');
    const steps = await loadSteps(db.query, id);
    if (!canSee(req.user, row, steps)) { await audit(req, 'denied', '/api/biz/requests/' + id, { need: 'see' }); return fail(res, 403, 'forbidden'); }
    const log = (await db.query('SELECT l.action, l.actor_id, e.name AS actor_name, l.step_idx, l.comment, l.at FROM biz_log l JOIN employees e ON e.id=l.actor_id WHERE l.request_id=$1 ORDER BY l.id', [id])).rows;
    const mineTurn = row.status === 'pending' && row.cur >= 0 && (steps[row.cur] || {}).approver_id === req.user.id && row.emp_id !== req.user.id;
    res.json({ ...shape(row, steps, await names(db.query)), log, canAct: mineTurn, canWithdraw: row.status === 'pending' && row.emp_id === req.user.id, canClose: row.status === 'approved' && (row.emp_id === req.user.id || can(req.user.role, 'finalize')) });
  });

  /* ---- 動作 ---- */
  const act = action => async (req, res) => {
    const comment = String((req.body || {}).comment || '').trim().slice(0, 500), id = /^\d+$/.test(req.params.id) ? +req.params.id : 0;
    const out = await db.tx(async q => {
      const row = id ? await loadRow(q, id, true) : null; if (!row) return { code: 404, error: 'not_found' };
      const steps = await loadSteps(q, id), day = today();
      if (action === 'withdraw') {
        if (row.emp_id !== req.user.id) return { code: 403, error: 'forbidden' };
        if (row.status !== 'pending') return { code: 409, error: 'not_open' };
        await q("UPDATE biz_requests SET status='withdrawn' WHERE id=$1", [id]);
        await q("INSERT INTO biz_log (request_id, action, actor_id, comment) VALUES ($1,'withdraw',$2,$3)", [id, req.user.id, comment || null]);
        return { status: 'withdrawn', row };
      }
      if (action === 'close') {
        if (row.status !== 'approved') return { code: 409, error: 'only_approved_can_be_closed' };
        if (!(row.emp_id === req.user.id || can(req.user.role, 'finalize'))) return { code: 403, error: 'forbidden' };
        await q("UPDATE biz_requests SET status='closed', closed_on=$1::date, closed_by=$2 WHERE id=$3", [day, req.user.id, id]);
        await q("INSERT INTO biz_log (request_id, action, actor_id, comment) VALUES ($1,'close',$2,$3)", [id, req.user.id, comment || null]);
        return { status: 'closed', row };
      }
      // approve / reject：只有「輪到的人」，而且不是申請人自己
      if (row.status !== 'pending') return { code: 409, error: 'not_open' };
      const s = steps[row.cur];
      if (row.emp_id === req.user.id) return { code: 403, error: 'cannot_approve_own_request' };
      if (!s || s.approver_id !== req.user.id) return { code: 403, error: 'not_your_turn' };
      if (action === 'reject' && !comment) return { code: 400, error: 'reject_needs_reason' };
      await q('UPDATE biz_steps SET state=$1, acted_on=$2::date, note=$3 WHERE request_id=$4 AND idx=$5', [action === 'approve' ? 'ok' : 'no', day, comment || null, id, s.idx]);
      let to = 'rejected';
      if (action === 'approve') {
        const next = steps.find(x => x.idx > s.idx && x.state === 'wait');
        if (next) { await q('UPDATE biz_requests SET cur=$1 WHERE id=$2', [next.idx, id]); to = 'pending'; } else to = 'approved';
      }
      if (to !== 'pending') await q('UPDATE biz_requests SET status=$1 WHERE id=$2', [to, id]);
      await q('INSERT INTO biz_log (request_id, action, actor_id, step_idx, comment) VALUES ($1,$2,$3,$4,$5)', [id, action, req.user.id, s.idx, comment || null]);
      return { status: to, row };
    });
    if (out.error) { await audit(req, 'denied', '/api/biz/requests/' + req.params.id, { action, why: out.error }); return fail(res, out.code, out.error); }
    await audit(req, 'biz_' + action, no(out.row.id), { to: out.status });
    res.json({ ok: true, status: out.status });
  };
  r.post('/requests/:id/approve', act('approve'));
  r.post('/requests/:id/reject', act('reject'));
  r.post('/requests/:id/withdraw', act('withdraw'));
  r.post('/requests/:id/close', act('close'));

  return r;
}

module.exports = { bizRouter, KINDS, checkFields };
