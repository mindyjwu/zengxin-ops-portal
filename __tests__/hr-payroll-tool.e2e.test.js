/**
 * 人資計薪小幫手（hr-payroll-tool.html）：全部用虛構的人與數字。
 * 這個頁面只在人資自己的電腦處理真實檔案，所以測試也要證明：不連網、不存檔、公式跟人資的原始計薪檔一致。
 */
const { test, expect } = require('@playwright/test');
const path = require('path');
const TOOL = 'file://' + path.resolve(__dirname, '../hr-payroll-tool.html');

/* 在頁面裡用頁面自己的 buildXlsxBook 做出虛構的 104 檔、勞健退檔、原始計薪檔 */
const makeFixtures = () => {
  const head = ['部門', '工號', '屬性', '姓名', '全薪\n(底薪+專業加給)', '底薪', '津貼\n(督導訪案費)', '專業加給', '獎金\n(日照AA獎金)', '激勵獎金\n或其他', '請假扣薪', '應稅合計', '加班費', '勞保自付', '健保自付', '兼職二代健保2.11%', '其他', '實領費用', '加班時數', '事假/家庭照顧\n天數', '病假/生理假\n天數', '公假天數', '已請補休', '剩餘補休', '已請特休', '剩餘特休', '特休計算日', '假別核准日期', '其他', '勞退提撥\n（自提）', '應稅合計薪資'];
  const emp = (dept, id, attr, name, base, visit, prof, aa, inc, labor, health) => { const r = new Array(31).fill(''); Object.assign(r, { 0: dept, 1: id, 2: attr, 3: name, 5: base, 6: visit, 7: prof, 8: aa, 9: inc, 13: labor, 14: health }); return r; };
  const payroll = [{ name: '測試機構', rows: [['虛構照顧機構'], [], ['月份', '115年11月'], head,
    emp('日照', 'TS001', '全職', '王小明', 30000, 1000, 6000, 500, 0, '', ''),
    emp('日照', 'TS002', '全職', '陳啟華', 25000, 0, 0, 0, 0, '', ''),
    emp('居服', 'TS003', '兼職', '張同名', 26000, 0, 0, 0, 0, '', ''),
    ['總計']] }];
  const d104 = [
    { name: '打卡', rows: [['資料類型：打卡資料'], ['匯出日期：2026/12/01'], ['匯出資料條件：起訖時間：2026/10/26～2026/11/25'], ['#', '員工編號', '姓名'], ['1', 'TS001', '王小明'], ['2', 'TS777', '新來的人']] },
    { name: '請假', rows: [['資料類型：請假申請明細'], ['匯出日期：2026/12/01'], ['匯出資料條件：起訖時間：2026/10/26～2026/11/25'],
      ['員工編號', '姓名', '部門', '假勤項目', '事件發生日', '假勤\n開始\n日期', '假勤\n開始\n時間', '假勤\n結束\n日期', '時數\n結束\n時間', '請假\n時數', '請假\n單位', '來源', '銷假', '請假原因'],
      ['TS001', '王小明', '日照', '事假', '', '2026/11/02', '08:00', '2026/11/02', '17:00', 8, '小時', '表單', '', ''],
      ['TS001', '王小明', '日照', '病假', '', '2026/11/03', '08:00', '2026/11/03', '12:00', 4, '小時', '表單', '', ''],
      ['TS001', '王小明', '日照', '公假', '', '2026/11/04', '08:00', '2026/11/04', '17:00', 1, '天', '表單', '', ''],
      ['TS001', '王小明', '日照', '事假', '', '2026/11/05', '08:00', '2026/11/05', '17:00', 8, '小時', '表單', '已銷假', ''],
      ['TS001', '王小明', '日照', '特休假', '', '2026/11/06', '08:00', '2026/11/06', '12:00', 4, '小時', '表單', '', ''],
      ['TS001', '王小明', '日照', '婚假', '', '2026/11/09', '08:00', '2026/11/09', '17:00', 8, '小時', '表單', '', ''],
      ['TS999', '沒在名單', '日照', '事假', '', '2026/11/10', '08:00', '2026/11/10', '17:00', 8, '小時', '表單', '', '']] },
    { name: '加班', rows: [['資料類型：加班申請明細'], ['匯出日期：2026/12/01'], ['匯出資料條件：起訖時間：2026/10/26～2026/11/25'],
      ['員工編號', '姓名', '部門', '加班開始日期', '加班\n開始\n時間', '加班\n結束\n日期', '加班\n結束\n時間', '加班歸屬日', '加班\n類型', '加班\n時數', '加班\n單位', '折換\n加班費', '折換\n補休', '實際\n補休', '加班原因', '來源'],
      ['TS001', '王小明', '日照', '2026/11/03', '17:00', '2026/11/03', '20:00', '2026/11/03', '工作日', 3, '小時', 3, 0, 0, '月會', '表單'],
      ['TS001', '王小明', '日照', '2026/11/08', '08:00', '2026/11/08', '13:00', '2026/11/08', '休息日', 5, '小時', 5, 0, 0, '活動', '表單'],
      ['TS001', '王小明', '日照', '2026/11/11', '17:00', '2026/11/11', '19:00', '2026/11/11', '工作日', 2, '小時', 0, 2, 0, '換補休', '表單'],
      ['TS001', '王小明', '日照', '2026/11/10', '08:00', '2026/11/10', '12:00', '2026/11/10', '國定假日', 4, '小時', 4, 0, 0, '活動', '表單']] }];
  const ins = [
    { name: '勞保', rows: [['序號', '姓名', '身分證號', '出生日期', '個人應繳', '單位應繳'], [1, '王小明', 'A100000001', '070/01/01', 900, 3000], [2, '陳華', 'A100000002', '075/05/05', 700, 2400], [3, '張同名', 'A100000003', '080/01/01', 600, 2000], [4, '張同名', 'A100000004', '081/01/01', 610, 2010]] },
    { name: '員工自提', rows: [['序號', '勞工姓名', '提繳身分別', '身分證號', '月提繳工資', '提繳率(%)', '退休金', '資料月份', '提繳狀況'], [1, '王小明', '1', 'A100000001', 36000, 6, 2160, '11510', '']] },
    { name: '健保', rows: [['計費年月', '單位代號', '序號', '投保金額/平均保險費', '身分證號', '出生日期', '身分別', '異動別', '計費註記', '本月保費(自付)', '本月保費(單位負擔)', '本月保費(合計)', '追溯異動', '起始年月', '計費年月', '追溯更調保費(自付)', '追溯更調保費(單位負擔)', '追溯更調保費(合計)', '自付保費合計', '被保險人長姓名註記', '被保險人姓名'],
      ['115/10', 1, 1, 36300, 'A100000001', 700101, 2, '', '', 458, 1428, 1886, '', '', '', 0, 0, 0, 458, '', '王小明'],
      ['115/10', 1, 2, 25000, 'A100000003', 800101, 2, '', '', 400, 1200, 1600, '', '', '', 50, 0, 50, 450, '', '張同名'],
      ['計費年月', '單位代號', '本月計費人數-被保險人人數合計'], ['115/10', 1, 2]] }];
  return { payroll, d104, ins };
};

test.describe('HR payroll helper (hr-payroll-tool.html)', () => {
  const load = async page => { await page.goto(TOOL); await expect(page.locator('#run')).toBeDisabled(); };
  const attach = (page, id, name, sheets) => page.evaluate(([id, name, sheets]) => { const f = new File([buildXlsxBook(sheets)], name); const dt = new DataTransfer(); dt.items.add(f); const el = document.getElementById(id); el.files = dt.files; el.dispatchEvent(new Event('change')); }, [id, name, sheets]);
  const runAll = async page => { const F = await page.evaluate(makeFixtures); await attach(page, 'f104', '104.xlsx', F.d104); await attach(page, 'fins', '勞健退.xlsx', F.ins); await attach(page, 'fpay', '原始計薪檔.xlsx', F.payroll); await expect(page.locator('#run')).toBeEnabled(); await page.click('#run'); await expect(page.locator('#out table')).toBeVisible(); };

  test('the page cannot reach the network or store anything: a locked-down CSP, no storage, no requests', async ({ page }) => {
    const reqs = []; page.on('request', r => { if (!/^(file|blob|data):/.test(r.url())) reqs.push(r.url()); });
    await load(page);
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(csp).toContain("default-src 'none'"); expect(csp).toContain("connect-src 'none'"); expect(csp).toContain("form-action 'none'");
    expect(await page.evaluate(() => /fetch\(|XMLHttpRequest|localStorage|sessionStorage|indexedDB|navigator\.sendBeacon|document\.cookie/.test(document.documentElement.outerHTML))).toBe(false);
    await expect(page.locator('.banner')).toContainText('檔案不會離開這台電腦');
    expect(reqs).toEqual([]);
  });

  test('the Run button waits for all three kinds of file', async ({ page }) => {
    await load(page); const F = await page.evaluate(makeFixtures);
    await attach(page, 'f104', 'a.xlsx', F.d104); await expect(page.locator('#run')).toBeDisabled();
    await attach(page, 'fins', 'b.xlsx', F.ins); await expect(page.locator('#run')).toBeDisabled();
    await attach(page, 'fpay', 'c.xlsx', F.payroll); await expect(page.locator('#run')).toBeEnabled();
  });

  test('the numbers follow HR’s sheet formulas, worked out by hand', async ({ page }) => {
    await load(page); await runAll(page);
    // TS001：全薪 = 30,000 + 6,000 = 36,000；日薪 = 1,200；事假 1 日（已銷假那筆不算）、病假 0.5 日 → 1,200 + 1,200×0.5×0.5 = 1,500
    // 加班：時薪 150；ROUND(150×1.34) = 201、ROUND(150×1.67) = 251（250.5）；工作日 3 小時 = 2 小時 1.34 + 1 小時 1.67；休息日 5 小時 = 2 小時 1.34 + 3 小時 1.67
    //       換補休的 2 小時不算加班費、國定假日 4 小時不自動算 → 201×4 + 251×4 = 1,808
    // 應稅 = 30,000 + 1,000 + 6,000 + 500 − 1,500 = 36,000；實領 = 36,000 + 1,808 − 900 − 458 = 36,450
    const row = page.locator('#out tbody tr', { hasText: 'TS001' });
    const cells = await row.locator('td').allTextContents();
    expect(cells.slice(0, 9)).toEqual(['TS001', '王小明', '36,000', '1,500', '1,808', '36,000', '900', '458', '36,450']);
    await expect(row).toContainText('國定假日／例假日加班未計入');
    await expect(row).toContainText('婚假 8 小時');
    const r = await page.evaluate(() => S.res.sheets[0].rows[0]);
    expect(r.AE).toBe(36000 - 2160);                                                                  // 申報薪資 = 應稅 − 勞退自提
    expect(r.ot.h).toEqual([4, 4, 0]);
    expect([r.leave.dPersonal, r.leave.dSick, r.leave.dPublic, r.leave.annual]).toEqual([1, 0.5, 1, 4]);
  });

  test('names with unreadable characters still match; same names and missing people are flagged instead of guessed', async ({ page }) => {
    await load(page); await runAll(page);
    const b = page.locator('#out tbody tr', { hasText: 'TS002' });
    expect((await b.locator('td').allTextContents()).slice(6, 9)).toEqual(['700', '0', '24,300']);        // 勞保 700（罕見字當萬用字配到）；健保檔沒有他 → 0 並提醒；實領 25,000 − 700
    await expect(b).toContainText('健保檔找不到這個人');
    const c = page.locator('#out tbody tr', { hasText: 'TS003' });
    await expect(c).toContainText('勞保檔有同名的 2 筆');
    await expect(page.locator('#out')).toContainText('檢查有無新人未計薪到');
    await expect(page.locator('#out')).toContainText('TS999'); await expect(page.locator('#out')).toContainText('TS777');   // 請假、打卡裡有、原始計薪檔沒有
  });

  test('the cycle and the insurance month are shown for HR to check', async ({ page }) => {
    await load(page); await runAll(page);
    await expect(page.locator('#out')).toContainText('2026/10/26～2026/11/25');
    await expect(page.locator('#out')).toContainText('115/10');
  });

  test('the result workbook has one sheet per place, a 104 paste sheet and a review sheet; retroactive health premium is flagged', async ({ page }) => {
    await load(page); await runAll(page);
    const book = await page.evaluate(async () => { let blob = null; window.saveBlob = b => { blob = b; }; document.getElementById('dl').click();
      const sh = await xlsxRead(await blob.arrayBuffer(), null, true); return sh.map(s => ({ name: s.name, rows: s.rows })); });
    expect(book.map(s => s.name)).toEqual(['測試機構', '104 貼上用', '核對與提醒']);
    const main = book[0].rows, ts001 = main.find(r => r && r[1] === 'TS001');
    expect([ts001[4], ts001[10], ts001[11], ts001[12], ts001[13], ts001[14], ts001[17], ts001[29], ts001[30]].map(Number)).toEqual([36000, 1500, 36000, 1808, 900, 458, 36450, 2160, 33840]);
    const paste = book[1].rows, p = paste.find(r => r && r[0] === 'TS001');
    expect(paste[0].slice(0, 4)).toEqual(['員工編號', '員工姓名', '部門（原始計薪檔）', '基本薪資']);
    expect(paste[0]).toContain('勞健保補扣（追溯）');
    expect(paste[0][4]).toBe('職務津貼（＝專業加給）');                                                 // 專業加給貼 104 的「職務津貼」欄（人資 12/8 決定）
    expect(Number(p[4])).toBe(6000);
    // 應發 = 30,000 + 6,000 + 1,000 + 500 + 0 + 1,808；應減 = 900 + 458 + 1,500；實發 = 應發 − 應減（和原始計薪檔算法一致）
    expect([p[13], p[14], p[15], p[16]].map(Number)).toEqual([39308, 2858, 36450, 36450]);
    const review = book[2].rows.map(r => (r || []).join('|')).join('\n');
    expect(review).toContain('2026/10/26～2026/11/25'); expect(review).toContain('勞保檔有同名的 2 筆'); expect(review).toContain('TS999');
    // 張同名（健保有追溯 50 元）：被提醒要人工處理 104 的「勞健保補扣」；同名重複的勞保不猜
    expect(await page.evaluate(() => S.res.sheets[0].rows[2].flags.join('；'))).toContain('健保有追溯更調 50 元');
  });

  test('insurance month lag is checked against the pay month, and the 104 pay items that have amounts are listed', async ({ page }) => {
    await load(page); await runAll(page);
    // 薪資月份 115年11月，勞健保帳單 115/10：早一個月，符合現行做法
    await expect(page.locator('#out')).toContainText('比薪資月份（115年11月）早一個月，符合現行做法');
    const r = await page.evaluate(() => ({ notes: S.res.notes, items: S.res.items104 }));
    expect(r.items).toEqual(['基本薪資', '職務津貼（＝專業加給）', '訪案津貼', 'AA獎金', '免稅加班費', '勞保費', '健保費', '請假扣款(應稅)', '勞健保補扣']);   // 沒人有「其他獎金」
    await expect(page.locator('#out')).toContainText('要勾選涵蓋所有相關員工的薪資科目');
    // 帳單月份不是早一個月（例如拿到兩個月前的帳單）：提醒
    const F = await page.evaluate(makeFixtures); F.ins.find(x => x.name === '健保').rows.forEach(row => { if (row[0] === '115/10') row[0] = '115/09'; });
    await page.click('#clear');
    await attach(page, 'f104', '104.xlsx', F.d104); await attach(page, 'fins', '勞健退.xlsx', F.ins); await attach(page, 'fpay', '原始計薪檔.xlsx', F.payroll); await page.click('#run');
    await expect(page.locator('#out')).toContainText('相差 2 個月');
    // 104 貼上用最後一欄：勞退自提（人資說放在「勞健保補扣」欄，是否從實領扣待核對，所以只列出來不動實領）
    const book = await page.evaluate(async () => { let blob = null; window.saveBlob = b => { blob = b; }; document.getElementById('dl').click(); return (await xlsxRead(await blob.arrayBuffer(), null, true)).map(s => ({ name: s.name, rows: s.rows })); });
    const paste = book.find(x => x.name === '104 貼上用').rows, p = paste.find(row => row && row[0] === 'TS001');
    expect(paste[0][18]).toContain('勞退自提'); expect(Number(p[18])).toBe(2160); expect(Number(p[16])).toBe(36450);
    expect(book.find(x => x.name === '核對與提醒').rows.map(row => (row || []).join('|')).join('\n')).toContain('相差 2 個月');
  });

  test('Clear removes everything from the screen and memory', async ({ page }) => {
    await load(page); await runAll(page);
    await page.click('#clear');
    await expect(page.locator('#out')).toBeEmpty(); await expect(page.locator('#run')).toBeDisabled();
    expect(await page.evaluate(() => [S.res, Object.keys(S.files).length])).toEqual([null, 0]);
  });
});
