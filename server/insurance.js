/**
 * 勞保、健保、勞退 API（目前是「查費率與分級表」與「試算」；每位員工的月保費要等後端算薪接上員工資料後再做）。
 * 權限同其他薪資功能：薪資權限＋「薪資試算」頁不是「不可」。試算不存任何資料；稽核紀錄只記月份範圍與天數，不記級距金額。
 */
const express = require('express');
const { can, canViewPage } = require('./permissions');
const E = require('./insurance-engine');

const PAGE = 'pay.run';
const KINDS = ['labor', 'health', 'pension'];
const int = v => (v === '' || v == null ? 0 : Number.isFinite(+v) ? Math.round(+v) : NaN);
const day = v => { const s = String(v || ''); if (!s) return ''; const d = new Date(s + 'T00:00:00Z'); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s ? s : null; };

function insuranceRouter({ audit }) {
  const r = express.Router();
  r.use((req, res, next) => (can(req.user.role, 'salary') && canViewPage(req.user.role, PAGE) ? next()
    : audit(req, 'denied', req.originalUrl, { need: PAGE }).then(() => res.status(403).json({ error: 'forbidden' }))));

  /** 某個月適用的費率與分級表（各級金額）；未查證的版本會標 verified:false */
  r.get('/rates', (req, res) => {
    const month = String(req.query.month || ''); if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return res.status(400).json({ error: 'bad_month' });
    const R = E.rate(month);
    res.json({ month, effective: R.eff, verified: !!R.ok, labor: R.labor, health: R.health, pension: R.pension, note: R.note,
      tables: Object.fromEntries(KINDS.map(k => { const v = E.ver(k, month); return [k, { effective: v.eff, doc: v.doc, amounts: v.rows.map(x => x[2]) }]; })), occupational: { min: E.OCC_MIN, max: E.OCC_MAX } });
  });

  /** 試算：{ from, to, start?, end?, labor, health, pension, dep?, selfPct?, hmode? } → { rows, tot } 或 400 { error, errs } */
  r.post('/estimate', async (req, res) => {
    const b = req.body || {}, start = day(b.start), end = day(b.end);
    if (start === null || end === null) return res.status(400).json({ error: 'bad_date' });
    const inp = { from: String(b.from || ''), to: String(b.to || ''), start, end, labor: int(b.labor), health: int(b.health), pension: int(b.pension), dep: int(b.dep), selfPct: int(b.selfPct), hmode: String(b.hmode || 'rule') };
    if ([inp.labor, inp.health, inp.pension, inp.dep, inp.selfPct].some(Number.isNaN) || [inp.labor, inp.health, inp.pension, inp.dep, inp.selfPct].some(x => x < 0)) return res.status(400).json({ error: 'bad_amount' });
    if (!['rule', 'full', 'prorate', 'none'].includes(inp.hmode)) return res.status(400).json({ error: 'bad_hmode' });
    const out = E.estimate(inp); if (out.errs.length) return res.status(400).json({ error: out.errs[0], errs: out.errs });
    await audit(req, 'pay_ins_estimate', inp.from + '..' + inp.to, { months: out.rows.length, days: out.tot.days });
    res.json({ rows: out.rows, tot: out.tot });
  });
  return r;
}

module.exports = { insuranceRouter };
