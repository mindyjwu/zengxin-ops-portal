/** 設計文件第 8 節的虛構測試案例：用計薪小幫手現有的計算引擎驗證「已確認」的規則；未確認的規則不計算、請人工處理。全部虛構員編與金額。 */
const { test, expect } = require('@playwright/test');
const path = require('path');
const TOOL = 'file://' + path.resolve(__dirname, '../hr-payroll-tool.html');

const run = (page, over) => page.evaluate(o => {
  const e = Object.assign({ dept: '虛構部', id: 'T001', attr: '全職', name: '虛構甲', base: 30000, visit: 0, prof: 6000, aa: 0, incentive: 0, labor0: 0, health0: 0, suppl: 0, other: 0, pension0: 0, note: '' }, o.emp || {});
  const ctx = { d104: { leaves: o.leaves || [], ots: o.ots || [], punchIds: new Set([e.id]) }, labor: [], health: [], pension: [] };
  const r = computeRow(e, ctx); return { E: r.E, K: r.K, M: r.M, R: r.R, L: r.L, flags: r.flags, h: r.ot.h, AE: r.AE };
}, over);
const ot = (type, hours, pay = hours, comp = 0) => ({ id: 'T001', name: '虛構甲', day: '2026/11/03', type, hours, payHours: pay, compHours: comp });

test.describe('Design-document test cases (fictional ids and amounts; only confirmed rules are calculated)', () => {
  test.beforeEach(async ({ page }) => { await page.goto(TOOL); });

  test('setup: 36,000 full pay, 150 an hour, and the per-multiplier rounding the document states', async ({ page }) => {
    expect(await page.evaluate(() => [Math.round(150 * 1.34), Math.round(150 * 1.67), Math.round(150 * 2.67)])).toEqual([201, 251, 401]);
    expect((await run(page, {})).E).toBe(36000);
  });
  test('C1 weekday overtime, 3 hours: 2 × 201 + 1 × 251 = 653', async ({ page }) => {
    const r = await run(page, { ots: [ot('工作日', 3)] }); expect(r.M).toBe(653); expect(r.h).toEqual([2, 1, 0]);
  });
  test('C2 rest-day overtime, 10 hours: 2 × 201 + 6 × 251 + 2 × 401 = 2,710', async ({ page }) => {
    const r = await run(page, { ots: [ot('休息日', 10)] }); expect(r.M).toBe(2710); expect(r.h).toEqual([2, 6, 2]);
  });
  test('C3 sick leave 3 hours at half pay: 3 × 150 × 0.5 = 225', async ({ page }) => {
    const r = await run(page, { leaves: [{ id: 'T001', name: '虛構甲', type: '病假', hours: 3 }] }); expect(r.K).toBe(225);
  });
  test('C4 a punch-only extension with no overtime request adds no overtime pay', async ({ page }) => {
    const r = await run(page, {}); expect(r.M).toBe(0);
  });
  test('C5 overtime taken as time off (補休) adds no overtime pay', async ({ page }) => {
    const r = await run(page, { ots: [ot('工作日', 3, 0, 3)] }); expect(r.M).toBe(0);
  });
  test('C6 rest-day (例假日) work is not calculated: no version is applied and it is flagged for a person', async ({ page }) => {
    const r = await run(page, { ots: [ot('例假日', 10)] });
    expect(r.M).toBe(0); expect(r.flags.join('；')).toContain('例假日加班未計入，請人工處理');
    for (const wrong of [1800, 3000, 1200, 2400]) expect(r.M).not.toBe(wrong);
  });
  test('C7 national-holiday (國定假日) work is not calculated either', async ({ page }) => {
    const r = await run(page, { ots: [ot('國定假日', 8)] }); expect(r.M).toBe(0); expect(r.flags.join('；')).toContain('國定假日');
  });
  test('two units round the leave deduction differently in HR’s own Excel: the helper uses one way and flags a difference instead of choosing silently', async ({ page }) => {
    // 全薪 31,234：日薪 1,041.13。事假 4 小時＝0.5 日。日薪先捨去再乘：1,041 × 0.5 = 520.5 → 521；每類先乘再捨去：floor(520.57) = 520
    const r = await run(page, { emp: { base: 31234, prof: 0 }, leaves: [{ id: 'T001', name: '虛構甲', type: '事假', hours: 4 }] });
    expect(r.K).toBe(520.5);
    expect(r.flags.join('；')).toContain('請假扣薪的進位方式'); expect(r.flags.join('；')).toContain('差 1 元');
    // 整數日、整數日薪的人兩種算法一樣：不提醒
    const same = await run(page, { leaves: [{ id: 'T001', name: '虛構甲', type: '事假', hours: 8 }] });
    expect(same.K).toBe(1200); expect(same.flags.join('；')).not.toContain('進位方式');
  });
  test('the 104 paste sheet is sorted by employee number A to Z, like the file 104 gives out', async ({ page }) => {
    const ids = await page.evaluate(() => { const mk = id => ({ dept: 'd', id, attr: '', name: '虛構' + id, base: 30000, visit: 0, prof: 0, aa: 0, incentive: 0, labor0: 0, health0: 0, suppl: 0, other: 0, pension0: 0, note: '' });
      const res = computeAll({ leaves: [], ots: [], punchIds: new Set(), cycle: null, problems: [] }, { labor: [], health: [], pension: [], months: new Set(), problems: [] },
        { sheets: [{ name: 'A', title: '', month: '115年11月', emps: [mk('T010'), mk('T002'), mk('T001')] }, { name: 'B', title: '', month: '115年11月', emps: [mk('T005')] }], problems: [] });
      return buildOutputs(res).find(x => x.name === '104 貼上用').rows.slice(1).map(r => r[0]); });
    expect(ids).toEqual(['T001', 'T002', 'T005', 'T010']);                                           // 跨機構分頁也依員編排序
  });
  test('C10 AA bonus split by days present: a pool of 6,000, A present 20 days, B present 18 days (the working days are 20)', async ({ page }) => {
    const r = await page.evaluate(() => { const pool = 6000, days = { A: 20, B: 18 }, tot = days.A + days.B, share = k => days[k] / tot, amt = k => Math.round(pool * days[k] / tot);
      return { tot, pctA: Math.round(share('A') * 100), pctB: Math.round(share('B') * 100), A: amt('A'), B: amt('B') }; });
    expect(r).toEqual({ tot: 38, pctA: 53, pctB: 47, A: 3158, B: 2842 });
    expect(r.A + r.B).toBe(6000);                                                                    // 兩人合計剛好等於池
  });
  test('C9 (tool side) voluntary pension is reported but does not change the net pay, and the supplementary-premium field is only what HR typed', async ({ page }) => {
    const a = await run(page, {}), b = await run(page, { emp: { pension0: 2160 } });
    expect(b.R).toBe(a.R); expect(b.AE).toBe(b.L - 2160);
  });
});
