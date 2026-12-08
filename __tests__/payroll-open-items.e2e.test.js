/** 待確認事項頁（payroll-open-items.html）：只有規則與問題，沒有任何員工或薪資資料；規則清單與設計文件編號一致。 */
const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');
const PAGE = 'file://' + path.resolve(__dirname, '../payroll-open-items.html');
const DOC = fs.readFileSync(path.resolve(__dirname, '../docs/PAYROLL_104_DESIGN.md'), 'utf8');

test.describe('104 payroll open items page', () => {
  test('rules are split into confirmed / pending / conflicting, with owner, evidence, date and source on every line', async ({ page }) => {
    await page.goto(PAGE);
    const R = await page.evaluate(() => REGISTER);
    const by = s => R.rules.filter(r => r.status === s).map(r => r.id);
    expect(by('有衝突')).toEqual(['OT-06', 'L-09', 'A-11']);
    expect(by('公司作業說明（待核准）')).toEqual(['L-05', 'L-06']);
    for (const id of ['OT-01', 'OT-04', 'OT-05', 'L-01', 'P-01', 'P-02', 'A-04', 'X-06', 'A-03', 'X-07', 'X-08', 'D-06']) expect(by('已確認')).toContain(id);
    for (const id of ['OT-07', 'A-13', 'A-06', 'A-07', 'L-03', 'X-02', 'A-09']) expect(by('待確認')).toContain(id);       // 這些不能被當成已確認
    for (const r of R.rules) { for (const k of ['source', 'owner', 'evidence', 'date', 'text']) expect(String(r[k] || '').length, r.id + ' ' + k).toBeGreaterThan(0);
      if (r.status === '已確認') expect(r.date, r.id).toMatch(/^\d{4}-\d{2}-\d{2}$/); else expect(r.date, r.id).toBe('—'); }       // 沒確認就沒有確認日期
    await expect(page.locator('#rulesTbl tbody tr')).toHaveCount(R.rules.length);
  });

  test('12/8 answers: .xlsx can be uploaded but the format still has to be verified; the supplementary premium and the AA bonus stay pending with their facts recorded', async ({ page }) => {
    await page.goto(PAGE);
    const R = Object.fromEntries((await page.evaluate(() => REGISTER.rules)).map(r => [r.id, r]));
    expect(R['X-05'].status).toBe('已確認'); expect(R['X-05'].text).toContain('尚未驗證為 104 可上傳格式');         // .xlsx 可上傳，但我們的格式還沒驗證
    expect(R['X-02'].status).toBe('待確認'); expect(R['X-02'].text).toContain('完整匯入步驟');
    expect(R['A-07'].status).toBe('待確認');
    for (const w of ['2.11%', '29,500', '20,000', '兩個門檻不能混用', '不得直接啟用自動扣款', '尚未讀原文']) expect(R['A-07'].text, w).toContain(w);   // 兩個不同門檻不混用，且標明查證程度
    expect(R['A-03'].status).toBe('已確認');                                                                    // 12/8 同事說明：兩個池與出席天數分配公式
    for (const w of ['AA11', '50% 與 20% 兩個池', '出席天數比例', '53%', '47%']) expect(R['A-03'].text, w).toContain(w);
    expect(R['A-13'].status).toBe('待確認'); for (const w of ['核銷總額的來源', '哪些假別算「請假」', '居家員工 50%', '二館']) expect(R['A-13'].text, w).toContain(w);
    // 二代健保與 AA 獎金的資料表設計都在設計文件裡
    expect(DOC).toContain('supplementary_premium_inputs'); expect(DOC).toContain('aa_allocations');
    expect(await page.evaluate(() => 29500 * 0.0211)).toBeCloseTo(622.45, 2);                                   // 單次 29,500 元的 2.11%
    expect(Math.round(30000 * 0.0211)).toBe(633);                                                                // 單次 30,000 元的 2.11% ＝ 633
  });

  test('12/8 files: the professional-allowance column and the leave-deduction rounding are recorded as conflicts, the three-way check as confirmed, and the pension / catch-up example is kept as evidence only', async ({ page }) => {
    await page.goto(PAGE);
    const R = Object.fromEntries((await page.evaluate(() => REGISTER.rules)).map(r => [r.id, r]));
    expect(R['A-11'].status).toBe('有衝突'); for (const w of ['職務津貼', '10 個加給欄', '不任選一個']) expect(R['A-11'].text, w).toContain(w);
    expect(R['L-09'].status).toBe('有衝突'); for (const w of ['日薪', '先無條件捨去', '每一類先乘天數再無條件捨去', '差 1 元']) expect(R['L-09'].text, w).toContain(w);
    expect(R['X-06'].status).toBe('已確認'); for (const w of ['三方核對', 'A 到 Z', '104']) expect(R['X-06'].text, w).toContain(w);
    expect(R['A-06'].status).toBe('待確認'); for (const w of ['只有一筆', '勞健保補扣', '仍待人資確認']) expect(R['A-06'].text, w).toContain(w);       // 一筆範例不當定案
    expect(R['A-07'].text).toContain('1.91%'); expect(R['A-09'].status).toBe('待確認');
    expect(DOC).toContain('三方核對一致');
    // 銀行匯款檔與代收出帳單：只有格式，沒有任何帳號或身分證號
    for (const w of ['EB 付款檔', '79 欄', 'HEADER／PAYMENT／TRAILER', '手續費識別記號']) expect(R['X-07'].text, w).toContain(w);
    for (const w of ['長照責任險自付額', '公告欄 1～5']) expect(R['X-08'].text, w).toContain(w);
    expect(R['D-06'].text).toContain('不從樣式推測');
    for (const id of ['X-07', 'X-08', 'D-06', 'A-13']) expect(DOC.includes(id), id).toBe(true);
  });

  test('the status filter and search work', async ({ page }) => {
    await page.goto(PAGE);
    const n = await page.evaluate(() => REGISTER.rules.filter(r => r.status === '待確認').length);
    await page.click('[data-filter="待確認"]');
    await expect(page.locator('#rulesTbl tbody tr')).toHaveCount(n);
    expect(await page.locator('#rulesTbl tbody tr').evaluateAll(rs => rs.every(r => r.dataset.status === '待確認'))).toBe(true);
    await page.click('[data-filter="有衝突"]'); await expect(page.locator('#rulesTbl tbody tr')).toHaveCount(3); await expect(page.locator('#rulesTbl')).toContainText('OT-06'); await expect(page.locator('#rulesTbl')).toContainText('A-11');
    await page.click('[data-filter=""]'); await page.fill('#q', '二代健保'); await expect(page.locator('#rulesTbl tbody tr')).toHaveCount(1); await expect(page.locator('#rulesTbl')).toContainText('A-07');
  });

  test('the two versions of the rest-day (例假日) rule are shown side by side and neither is applied or preselected', async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.locator('#verA')).toContainText('1,800'); await expect(page.locator('#verA')).toContainText('1,200'); await expect(page.locator('#verA')).toContainText('600');
    await expect(page.locator('#verB')).toContainText('3,000'); await expect(page.locator('#verB')).toContainText('2,400'); await expect(page.locator('#verB')).toContainText('600');
    await expect(page.locator('#diffNote')).toContainText('差 1,200 元'); await expect(page.locator('#diffNote')).toContainText('系統不預設');
    await expect(page.locator('#conflict input[type=radio], #conflict input:checked')).toHaveCount(0);                       // 沒有預選
    // 版本 A 的算式：8×150 = 1,200；2×150×2 = 600；版本 B：1,200×2 = 2,400、600；合計 3,000
    expect([8 * 150, 2 * 150 * 2, 8 * 150 + 2 * 150 * 2, 1200 * 2, 1200 * 2 + 600]).toEqual([1200, 600, 1800, 2400, 3000]);
  });

  test('the 12 open items each carry an owner, evidence, a date column and a status, and point at the rules they block', async ({ page }) => {
    await page.goto(PAGE);
    const I = await page.evaluate(() => REGISTER.items);
    expect(I.map(i => i.id)).toEqual(Array.from({ length: 12 }, (_, k) => 'Q-' + String(k + 1).padStart(2, '0')));
    for (const i of I) { for (const k of ['topic', 'owner', 'evidence', 'date', 'status', 'blocks']) expect(String(i[k] || '').length, i.id + ' ' + k).toBeGreaterThan(0); expect(i.status).not.toBe('已確認'); }
    const ruleIds = new Set(await page.evaluate(() => REGISTER.rules.map(r => r.id)));
    for (const i of I) for (const b of i.blocks.split('、')) expect(ruleIds.has(b), `${i.id} → ${b}`).toBe(true);        // 指到的規則都存在
    await expect(page.locator('#itemsTbl tbody tr')).toHaveCount(12);
  });

  test('every rule and open-item number on the page appears in the design document, and the page carries the no-upload-claim notice', async ({ page }) => {
    await page.goto(PAGE);
    const ids = await page.evaluate(() => [...REGISTER.rules.map(r => r.id), ...REGISTER.items.map(i => i.id)]);
    for (const id of ids) expect(DOC.includes(id), id).toBe(true);
    await expect(page.locator('.note')).toContainText('沒有任何員工或薪資資料');
    await expect(page.locator('.note')).toContainText('不可宣稱能直接上傳 104');
    expect(DOC).toContain('尚未驗證為 104 可上傳格式');
  });

  test('the page makes no network request, stores nothing and holds no personal data patterns', async ({ page }) => {
    const reqs = []; page.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) reqs.push(r.url()); });
    await page.goto(PAGE);
    expect(await page.evaluate(() => /fetch\(|XMLHttpRequest|localStorage|sessionStorage|indexedDB|document\.cookie/.test(document.documentElement.outerHTML))).toBe(false);
    const html = await page.content();
    expect(/[A-Z][12]\d{8}/.test(html)).toBe(false);                                           // 沒有身分證號格式
    expect(reqs).toEqual([]);
  });

  test('phone width: no horizontal page scroll and the filter buttons are easy to tap', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(PAGE);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    for (const b of await page.locator('[data-filter]').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
  });
});
