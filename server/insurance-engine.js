/**
 * 勞保、健保、勞退（與職災保險）的計算：純函式，規則和營運入口（ltc-portal.html 的 insCalc、insLab、insToolDays、insToolCalc）一致，
 * 分級表與費率放在 insurance-config.json（__tests__ 會和網站的 INS_TABLES、INS_RATES 比對，不能各改各的）。
 *
 * 規則（來源：勞保局「保費計算說明」115、116 年 1 月起；健保法第 30 條與健保署作業要點；勞動部勞退說明）
 *  - 勞保：普通事故與就業保險「分開」算：每一項先取到小數第 4 位（第 5 位無條件捨去），再角以下四捨五入成整數元（小於 1 元算 1 元），最後相加。個人 20%、單位 70%。
 *  - 日數：不分大小月都以 30 日計。加保當月：加保日起算到月底（30、31 日加保都算 1 日）；退保當月：當月 1 日起算到退保日（31 日退保算 30 日）；同月加退保：加保日算到退保日。
 *  - 健保：加保當月收整月（不按日數）、退保當月免繳，但月底最後一天退保，生效日算次月 1 日，仍收整月。同月加保又退保暫算 0（待健保署確認）；眷屬跟著被保險人。
 *  - 勞退：級距照月薪，雇主提繳金額 × 投保日數 ÷ 30，四捨五入到元；自願提繳最多 6%。
 *  - 職災：災保投保薪資下限 29,500、上限 72,800；勞保薪資 29,500–45,800 同一薪資、11,100–28,590 帶 29,500；高於 45,800 要另外填。費率由投保單位決定（沒填＝待設定）。
 * 沒有官方明文、目前是暫定的部分，見 docs/UAT_PRECHECK.md。
 */
const CONFIG = require('./insurance-config.json');
const OCC_MIN = 29500, OCC_MAX = 72800;

const insDate = m => (m.length === 7 ? m + '-01' : m);
const trunc4 = x => Math.floor(x * 10000 + 1e-7) / 10000;                                // 取到小數第 4 位（第 5 位無條件捨去）；加一點點避免浮點誤差
const isMonth = v => /^\d{4}-(0[1-9]|1[0-2])$/.test(v || '');
const lastDay = month => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };

function makeEngine(cfg = CONFIG) {
  const tables = kind => cfg.tables[kind].filter(x => !x.void);
  /** 該月份適用的分級表版本；早於所有版本時用最早的 */
  const ver = (kind, month) => { const d = insDate(month), v = tables(kind).filter(x => x.eff <= d).sort((a, b) => (a.eff < b.eff ? 1 : -1))[0]; return v || tables(kind).slice().sort((a, b) => (a.eff < b.eff ? -1 : 1))[0]; };
  const rate = month => { const live = cfg.rates.filter(x => !x.void), d = insDate(month), r = live.filter(x => x.eff <= d).sort((a, b) => (a.eff < b.eff ? 1 : -1))[0]; return r || live.slice().sort((a, b) => (a.eff < b.eff ? -1 : 1))[0]; };
  const amounts = (kind, month) => ver(kind, month).rows.map(r => r[2]);
  /** 薪資落在哪一級：第一個「上限 ≥ 薪資」的級距；超過最高級用最高級 */
  const grade = (v, pay) => { const rows = v.rows; let i = rows.findIndex(r => r[1] == null || pay <= r[1]); if (i < 0) i = rows.length - 1; return { level: i + 1, lo: rows[i][0], hi: rows[i][1], amt: rows[i][2] }; };

  /** 勞保個人與單位負擔（普通事故、就保分開進位）。days 預設整月 30 日 */
  function lab(month, labor, days = 30) {
    const L = rate(month).labor; if (!labor || !days) return { ee: 0, er: 0 };
    const part = (r, share) => { const v = trunc4(labor * r * share * days / 30); return v > 0 ? Math.max(1, Math.round(v)) : 0; };
    return { ee: part(L.ord, L.ee) + part(L.emp, L.ee), er: part(L.ord, L.er) + part(L.emp, L.er) };
  }
  const occBase = (labor, occSalary) => (labor ? Math.min(OCC_MAX, Math.max(OCC_MIN, +occSalary > 0 ? +occSalary : labor)) : 0);

  /** 整月的勞保、健保、勞退（與職災）。occ：投保單位的職災費率 {industry, commute}（小數，例如 0.0012）；沒填＝待設定（er 為 null） */
  function calc(month, { labor = 0, health = 0, pension = 0, dep = 0, selfPct = 0, occ: oc = {}, occSalary = 0 } = {}) {
    const R = rate(month), L = R.labor, H = R.health, P = R.pension, hd = Math.min(Math.max(+dep || 0, 0), H.maxDep);
    const lb = Object.assign({ amt: labor, rate: L.ord + L.emp }, lab(month, labor, 30));
    const e1 = health ? Math.round(health * H.rate * H.ee) : 0;
    const hel = { amt: health, rate: H.rate, dep: hd, ee1: e1, ee: e1 * (1 + hd), er: health ? Math.round(health * H.rate * H.er * (1 + H.avgDep)) : 0 };
    const pen = { amt: pension, rate: P.er, selfPct: +selfPct || 0, er: pension ? Math.round(pension * P.er) : 0, ee: pension && selfPct ? Math.round(pension * selfPct / 100) : 0 };
    const has = v => v != null && v !== '', set = has(oc.industry) || has(oc.commute), orate = (has(oc.industry) ? +oc.industry : 0) + (has(oc.commute) ? +oc.commute : 0);
    const ob = occBase(labor, occSalary), occ = { rate: set ? orate : null, base: ob, er: set && labor ? Math.round(ob * orate) : null };
    return { rates: R, lab: lb, hel, pen, occ, ee: lb.ee + hel.ee + pen.ee, er: lb.er + hel.er + pen.er + (occ.er || 0) };
  }

  /** 某月的投保日數（30 日制）；start、end 是 YYYY-MM-DD，可空。沒有在保＝0 */
  function days(month, start, end) {
    if ((start && start.slice(0, 7) > month) || (end && end.slice(0, 7) < month)) return 0;
    const dn = d => Math.min(+d.slice(8, 10), 30);
    const a = start && start.slice(0, 7) === month ? dn(start) : 1, b = end && end.slice(0, 7) === month ? dn(end) : 30;
    return Math.max(0, b - a + 1);
  }
  /** 退保日不是該月最後一天（健保：退保當月免繳） */
  const midLeave = (month, end) => !!(end && end.slice(0, 7) === month && +end.slice(8, 10) < lastDay(month));

  /**
   * 試算（離職預扣等）：回傳 { errs:[代碼], rows, tot }。inp：from、to（YYYY-MM）、start、end、labor、health、pension、dep、selfPct、hmode（rule 預設｜full｜prorate｜none）
   * 代碼：bad_months、months_order、months_too_many、end_before_start、no_grade
   */
  function estimate(inp) {
    const errs = [], rows = [], hmode = inp.hmode || 'rule';
    if (!isMonth(inp.from) || !isMonth(inp.to)) errs.push('bad_months');
    else if (inp.to < inp.from) errs.push('months_order');
    else { const [fy, fm] = inp.from.split('-').map(Number), [ty, tm] = inp.to.split('-').map(Number); if ((ty - fy) * 12 + (tm - fm) > 23) errs.push('months_too_many'); }
    if (inp.start && inp.end && inp.end < inp.start) errs.push('end_before_start');
    if (!(+inp.labor || +inp.health || +inp.pension)) errs.push('no_grade');
    if (errs.length) return { errs, rows: [], tot: null };
    let [y, m] = inp.from.split('-').map(Number); const [ty, tm] = inp.to.split('-').map(Number);
    while (y < ty || (y === ty && m <= tm)) {
      const month = y + '-' + String(m).padStart(2, '0'), d = days(month, inp.start, inp.end), f = d / 30;
      const c = calc(month, { labor: +inp.labor || 0, health: +inp.health || 0, pension: +inp.pension || 0, dep: Math.min(Math.max(+inp.dep || 0, 0), rate(month).health.maxDep), selfPct: Math.min(Math.max(+inp.selfPct || 0, 0), 6) });
      const lb = lab(month, +inp.labor || 0, d), pen = { ee: Math.round(c.pen.ee * f), er: Math.round(c.pen.er * f) };
      const hel = d === 0 || hmode === 'none' || (hmode === 'rule' && midLeave(month, inp.end)) ? { ee: 0, er: 0 } : hmode === 'prorate' ? { ee: Math.round(c.hel.ee * f), er: Math.round(c.hel.er * f) } : { ee: c.hel.ee, er: c.hel.er };
      rows.push({ month, days: d, lab: lb, hel, pen, ee: lb.ee + hel.ee + pen.ee, er: lb.er + hel.er + pen.er });
      m++; if (m > 12) { m = 1; y++; }
    }
    const sum = fn => rows.reduce((a, r) => a + fn(r), 0);
    return { errs, rows, tot: { lab: { ee: sum(r => r.lab.ee), er: sum(r => r.lab.er) }, hel: { ee: sum(r => r.hel.ee), er: sum(r => r.hel.er) }, pen: { ee: sum(r => r.pen.ee), er: sum(r => r.pen.er) }, ee: sum(r => r.ee), er: sum(r => r.er), days: sum(r => r.days) } };
  }
  return { cfg, ver, rate, amounts, grade, lab, calc, occBase, days, midLeave, estimate };
}

module.exports = { makeEngine, ...makeEngine(), OCC_MIN, OCC_MAX, trunc4, insDate };
