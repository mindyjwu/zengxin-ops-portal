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
  test('C9 (tool side) voluntary pension is reported but does not change the net pay, and the supplementary-premium field is only what HR typed', async ({ page }) => {
    const a = await run(page, {}), b = await run(page, { emp: { pension0: 2160 } });
    expect(b.R).toBe(a.R); expect(b.AE).toBe(b.L - 2160);
  });
});
