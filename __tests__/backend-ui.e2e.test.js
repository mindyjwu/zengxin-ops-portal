/** 連後端版網站的端到端測試：真的啟動伺服器，用瀏覽器走一遍登入、申請、簽核、打卡。 */
const { test, expect } = require('@playwright/test');
const { spawn } = require('child_process');
const path = require('path');

const PORT = 8123, BASE = `http://localhost:${PORT}`;
let server;

test.beforeAll(async () => {
  server = spawn('node', ['server/index.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT: String(PORT), SEED: '1', DEV_LOGIN: '1', NODE_ENV: 'development' }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { const r = await fetch(BASE + '/healthz'); if (r.ok) return; } catch (_) { /* 還沒好 */ } await new Promise(r => setTimeout(r, 500)); }
  throw new Error('server did not start');
});
test.afterAll(() => { if (server) server.kill(); });

async function login(browser, email) {
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.goto(BASE + '/');
  await page.fill('#devEmail', email);
  await page.click('#devForm button');
  await expect(page.locator('#who')).toBeVisible();
  return { ctx, page };
}


/** 測試用：做一個最小的 .xlsx（不壓縮、字串用 inlineStr），多張工作表。 */
function makeXlsx(sheets) {
  const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;'), col = i => String.fromCharCode(65 + i);
  const sheetXml = rows => '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => `<c r="${col(ci)}${ri + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`).join('') + '</row>').join('') + '</sheetData></worksheet>';
  const files = { '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
    'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + '</Relationships>' };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s.rows); });
  const parts = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const nb = Buffer.from(name), data = Buffer.from(text), lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, nb, data); central.push(ch, nb); off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

test.describe('connected web app', () => {
  test('a person who is not an employee is refused with a clear message', async ({ browser }) => {
    const ctx = await browser.newContext(), page = await ctx.newPage();
    await page.goto(BASE + '/');
    await page.fill('#devEmail', 'stranger@example.test');
    await page.click('#devForm button');
    await expect(page.locator('#loginMsg')).toContainText('不在員工名單');
    await ctx.close();
  });

  test('punching in shows the time but never the location', async ({ browser }) => {
    const { ctx, page } = await login(browser, 'a@example.test');
    await page.click('#btnIn');
    await expect(page.locator('.msg.ok')).toContainText('上班打卡成功');
    await expect(page.locator('tbody tr').first()).toContainText('上班');
    await expect(page.locator('body')).not.toContainText('IP');
    await ctx.close();
  });

  test('leave: employee files, manager approves, HR countersigns, employee sees it approved', async ({ browser }) => {
    const emp = await login(browser, 'a@example.test');
    await emp.page.goto(BASE + '/app.html#/apply/leave');
    await emp.page.selectOption('#lType', 'personal');
    await emp.page.fill('#lFrom', '2031-05-05'); await emp.page.fill('#lTo', '2031-05-05');
    await emp.page.fill('#lReason', 'e2e');
    expect(await emp.page.locator('#lDelegate').evaluate(el => el.required && el.validity.valueMissing)).toBe(true);   // 沒選職務代理人：表單不讓送出（必填）
    await emp.page.selectOption('#lDelegate', 'J020004');
    await emp.page.click('#applyForm button[type=submit]');
    await expect(emp.page.locator('.msg.ok')).toContainText('已送出：L'); await expect(emp.page.locator('.msg.ok')).toContainText('職務代理人確認');
    const no = (await emp.page.locator('.msg.ok').innerText()).match(/L\d+/)[0];

    const del = await login(browser, 'admin@example.test');                                   // 職務代理人先確認，主管才看得到
    const mgr0 = await login(browser, 'manager@example.test'); await mgr0.page.goto(BASE + '/app.html#/inbox'); await expect(mgr0.page.locator('tr.click', { hasText: no })).toHaveCount(0); await mgr0.ctx.close();
    await del.page.goto(BASE + '/app.html#/inbox'); await del.page.locator('tr.click', { hasText: no }).click();
    await expect(del.page.locator('h2', { hasText: no })).toContainText('待代理人確認'); await del.page.click('#btnApprove');
    await expect(del.page.locator('h2', { hasText: no })).toContainText('待主管簽核'); await del.ctx.close();

    const mgr = await login(browser, 'manager@example.test');
    await mgr.page.goto(BASE + '/app.html#/inbox');
    await expect(mgr.page.locator('.badge')).toBeVisible();
    await mgr.page.locator('tr.click', { hasText: no }).click();
    await expect(mgr.page.locator('dl.kv')).toContainText('事假');                      // 假別顯示中文名稱，不是代碼
    await mgr.page.fill('#comment', '同意');
    await mgr.page.click('#btnApprove');
    await expect(mgr.page.locator('h2', { hasText: no })).toContainText('待人資複核');

    const hr = await login(browser, 'hr@example.test');
    await hr.page.goto(BASE + '/app.html#/inbox');
    await hr.page.locator('tr.click', { hasText: no }).click();
    await hr.page.click('#btnApprove');
    await expect(hr.page.locator('h2', { hasText: no })).toContainText('已核准');

    await emp.page.goto(BASE + '/app.html#/mine');
    await expect(emp.page.locator('tr', { hasText: no })).toContainText('已核准');
    await emp.page.locator('tr.click', { hasText: no }).click();
    await expect(emp.page.locator('tbody').last()).toContainText('直屬主管'); await expect(emp.page.locator('tbody').last()).toContainText('職務代理人');
    for (const c of [emp, mgr, hr]) await c.ctx.close();
  });

  test('errors are explained in Chinese: overlap, quota, reject needs a reason', async ({ browser }) => {
    const emp = await login(browser, 'a@example.test');
    const file = async (from, hours) => { await emp.page.goto(BASE + '/app.html#/apply/leave'); await emp.page.selectOption('#lType', 'family'); await emp.page.fill('#lFrom', from); await emp.page.fill('#lTo', from); await emp.page.fill('#lHours', String(hours)); await emp.page.selectOption('#lDelegate', 'J020004'); await emp.page.click('#applyForm button[type=submit]'); };
    await file('2031-06-02', 4); await expect(emp.page.locator('.msg.ok')).toBeVisible();
    await file('2031-06-02', 4); await expect(emp.page.locator('.msg.bad')).toContainText('已經有請假申請');
    const del = await login(browser, 'admin@example.test'); await del.page.goto(BASE + '/app.html#/inbox'); await del.page.locator('tr.click').first().click();
    await del.page.click('#btnReject'); await expect(del.page.locator('.msg.bad')).toContainText('駁回要寫理由');    // 代理人婉拒也要寫理由
    await del.page.click('#btnApprove'); await expect(del.page.locator('h2').first()).toContainText('待主管簽核'); await del.ctx.close();   // 代理人同意後，單才送到主管
    const mgr = await login(browser, 'manager@example.test');
    await mgr.page.goto(BASE + '/app.html#/inbox');
    await mgr.page.locator('tr.click').first().click();
    await mgr.page.click('#btnReject');
    await expect(mgr.page.locator('.msg.bad')).toContainText('駁回要寫理由');
    for (const c of [emp, mgr]) await c.ctx.close();
  });

  test('overtime and punch correction forms submit; the applicant can withdraw', async ({ browser }) => {
    const emp = await login(browser, 'a@example.test');
    await emp.page.goto(BASE + '/app.html#/apply/overtime');
    await emp.page.fill('#oDate', '2031-07-01');
    await emp.page.click('#applyForm button[type=submit]');
    await expect(emp.page.locator('.msg.ok')).toContainText('已送出：OT');
    await emp.page.goto(BASE + '/app.html#/apply/punchfix');
    await emp.page.fill('#fDate', '2020-01-02');
    await emp.page.click('#applyForm button[type=submit]');
    await expect(emp.page.locator('.msg.ok')).toContainText('已送出：F');
    await emp.page.goto(BASE + '/app.html#/mine');
    await emp.page.locator('tr.click', { hasText: '補打卡' }).first().click();
    await emp.page.click('#btnWithdraw');
    await expect(emp.page.locator('h2').first()).toContainText('已抽單');
    await emp.ctx.close();
  });

  test('menus follow the role: employee sees no admin links; administrator sees the audit log', async ({ browser }) => {
    const emp = await login(browser, 'a@example.test');
    await expect(emp.page.locator('nav')).not.toContainText('員工管理');
    await expect(emp.page.locator('nav')).not.toContainText('稽核紀錄');
    const admin = await login(browser, 'admin@example.test');
    await expect(admin.page.locator('nav')).toContainText('稽核紀錄');
    await admin.page.goto(BASE + '/app.html#/audit');
    await expect(admin.page.locator('table tbody tr').first()).toBeVisible();
    for (const c of [emp, admin]) await c.ctx.close();
  });

  test('the pages load with no script errors and no CSP violations', async ({ browser }) => {
    const ctx = await browser.newContext(), page = await ctx.newPage(), errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/.test(m.text())) errs.push(m.text()); });
    await page.goto(BASE + '/'); await page.fill('#devEmail', 'hr@example.test'); await page.click('#devForm button');
    await expect(page.locator('#who')).toBeVisible();                    // 等登入後的跳轉完成，再開始逐頁檢查
    for (const h of ['#/home', '#/apply/leave', '#/apply/overtime', '#/apply/punchfix', '#/mine', '#/inbox']) { await page.goto(BASE + '/app.html' + h); await expect(page.locator('main')).not.toBeEmpty(); }
    await page.goto(BASE + '/admin.html'); await expect(page.locator('#rows tr').first()).toBeVisible();
    expect(errs).toEqual([]);
    await ctx.close();
  });
  test('仁寶: a manager imports a CSV in the browser, dashboard and pay show, an employee sees no menu', async ({ browser }) => {
    const head = '案號,服務項目代碼,服務項目類別,項目服務次數,居服員姓名,服務日期,服務時間長度(分),項目單價,加班類型,居住(區),服務單位,服務狀態';
    const csv = [head, 'T-1,BA20,陪伴服務,1,測試員甲,2031-06-03,60,175,正常班,竹北市,機構一,已簽退', 'T-2,BA20,陪伴服務,1,測試員甲,2031-06-04,60,175,正常班,竹北市,機構一,已簽退'].join('\n');
    const errs = [], hr = await login(browser, 'manager@example.test');
    hr.page.on('pageerror', e => errs.push(e.message));
    hr.page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/.test(m.text())) errs.push(m.text()); });
    await hr.page.goto(BASE + '/app.html#/svc/import');
    await hr.page.setInputFiles('#svcFile', { name: 'svc.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + csv, 'utf8') });
    await expect(hr.page.locator('.tiles')).toContainText('2031-06');
    await expect(hr.page.locator('body')).not.toContainText('T-1');            // 案號不會顯示、也不會送出
    await hr.page.click('#svcCommit');
    await expect(hr.page.locator('.msg.ok')).toContainText('2031-06');
    await hr.page.goto(BASE + '/app.html#/svc');
    await hr.page.selectOption('#dmonth', '2031-06');
    await expect(hr.page.locator('svg.chart rect.bar').first()).toBeVisible();
    await expect(hr.page.locator('.tiles')).toContainText('服務人數');
    await hr.page.goto(BASE + '/app.html#/svc/workers');
    await hr.page.selectOption('#wmonth', '2031-06');
    await expect(hr.page.locator('tbody')).toContainText('測試員甲');
    expect(errs).toEqual([]);
    await hr.ctx.close();
    const emp = await login(browser, 'a@example.test');
    await expect(emp.page.locator('#nav')).not.toContainText('仁寶');
    await emp.ctx.close();
  });
  test('時薪制: HR imports a template, sees results, changes the rules from a month on; the manager only views', async ({ browser }) => {
    const errs = [], hr = await login(browser, 'hr@example.test');
    hr.page.on('pageerror', e => errs.push(e.message));
    hr.page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/.test(m.text())) errs.push(m.text()); });
    await hr.page.goto(BASE + '/app.html#/pay/import');
    const cols = await hr.page.evaluate(() => SvcParse.oxCols({ ot: Array.from({ length: 14 }, (_, i) => ({ day: ['平日加班', '平日加班', '國定假日加班', '國定假日加班', '國定假日加班', '國定假日加班', '休息日加班', '休息日加班', '休息日加班', '休息日加班', '例假日加班', '例假日加班', '例假日加班', '例假日加班'][i], band: ['第9-10小時', '第11-12小時', '第0-2小時', '第3-8小時', '第9-10小時', '第11-12小時', '第0-2小時', '第3-8小時', '第9-10小時', '第11-12小時', '第0-2小時', '第3-8小時', '第9-10小時', '第11-12小時'][i] })) }).map(c => c[1]));
    const val = { 工號: 'OXHR951', 姓名: '測試', '平日服務分鐘數（本薪）': '6000', 平日交通分鐘: '1200', '勞保自付額': '600', '健保自付額': '400' };
    const csv = [cols.join(','), cols.map(c => val[c] || '0').join(',')].join('\n');
    await hr.page.fill('#imonth', '2031-06');
    await hr.page.setInputFiles('#payFile', { name: 'pay.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + csv, 'utf8') });
    await expect(hr.page.locator('main')).toContainText('讀到 1 人');
    await hr.page.click('#payCommit');
    await expect(hr.page.locator('.msg.ok')).toContainText('已匯入 1 人');
    await hr.page.goto(BASE + '/app.html#/pay');
    await hr.page.fill('#pmonth', '2031-06');
    const row = hr.page.locator('tbody tr', { hasText: 'OXHR951' });
    await expect(row).toContainText('33,000');                                                    // 範例規則：100 小時 × 300 ＋ 轉場 20 小時 × 200 － 代扣 1,000
    await hr.page.goto(BASE + '/app.html#/pay/rules');
    await hr.page.fill('#rmonth', '2031-07');
    await hr.page.fill('#effFrom', '2031-07');
    await hr.page.locator('table').nth(0).locator('input').nth(1).fill('310');                  // 第一列「其他人員」時薪 300 → 310（範例規則）
    await hr.page.locator('table').nth(0).locator('input').nth(1).dispatchEvent('change');
    await hr.page.click('#saveRules');
    await expect(hr.page.locator('.msg.ok')).toContainText('2031-07 起適用');
    expect(errs).toEqual([]);
    await hr.ctx.close();
    const mgr = await login(browser, 'manager@example.test');
    await mgr.page.goto(BASE + '/app.html#/pay');
    await mgr.page.fill('#pmonth', '2031-06');
    await expect(mgr.page.locator('tbody tr', { hasText: 'OXHR951' })).toContainText('33,000');
    await expect(mgr.page.locator('.tabs')).not.toContainText('匯入');
    await mgr.page.goto(BASE + '/app.html#/pay/rules');
    await expect(mgr.page.locator('main')).toContainText('只有人資能改規則');
    await mgr.ctx.close();
    const emp = await login(browser, 'a@example.test');
    await expect(emp.page.locator('#nav')).not.toContainText('時薪制');
    await emp.ctx.close();
  });
  test('仁寶: service hours are shown as hours + minutes (52 + 100 minutes = 2 小時 32 分), never 2.5', async ({ browser }) => {
    const head = '案號,服務項目代碼,服務項目類別,項目服務次數,居服員姓名,服務日期,服務時間長度(分),項目單價,加班類型,居住(區),服務單位,服務狀態';
    const csv = [head, 'T-1,BA20,陪伴服務,1,測試員甲,2031-07-03,52,175,正常班,竹北市,機構一,已簽退', 'T-2,BA20,陪伴服務,1,測試員甲,2031-07-04,100,175,正常班,竹北市,機構一,已簽退'].join('\n');
    const hr = await login(browser, 'manager@example.test');
    await hr.page.goto(BASE + '/app.html#/svc/import');
    await hr.page.setInputFiles('#svcFile', { name: 'svc.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + csv, 'utf8') });
    await hr.page.click('#svcCommit');
    await expect(hr.page.locator('.msg.ok')).toContainText('2031-07');
    await hr.page.goto(BASE + '/app.html#/svc');
    await hr.page.selectOption('#dmonth', '2031-07');
    await expect(hr.page.locator('.tiles')).toContainText('2 小時 32 分');
    await expect(hr.page.locator('.tiles')).not.toContainText('2.5');
    await expect(hr.page.locator('table').first()).toContainText('2 小時 32 分');           // 服務單位表
    await hr.page.goto(BASE + '/app.html#/svc/workers');
    await hr.page.selectOption('#wmonth', '2031-07');
    await expect(hr.page.locator('tbody')).toContainText('2 小時 32 分');                    // 居服員表：當月合計
    await expect(hr.page.locator('tbody')).not.toContainText('2.5');
    await hr.ctx.close();
  });

  test('時薪制: 分鐘數由 Portal 用仁寶服務紀錄算，看不懂的加班類型要人資歸類，寫入後結果頁有數字', async ({ browser }) => {
    const head = '案號,服務項目代碼,服務項目類別,項目服務次數,居服員姓名,服務日期,服務時間長度(分),項目單價,加班類型,居住(區),服務單位,服務狀態';
    const L = (day, min, type) => `C-${day}-${type},BA20,陪伴服務,1,示範員工甲,${day},${min},175,${type},竹北市,機構一,已簽退`;
    const csv = [head, L('2031-08-04', 600, '正常班'), L('2031-08-09', 300, '休息日加班'), L('2031-08-10', 30, '怪標籤')].join('\n');
    const mgr = await login(browser, 'manager@example.test');
    await mgr.page.goto(BASE + '/app.html#/svc/import');
    await mgr.page.setInputFiles('#svcFile', { name: 'svc.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + csv, 'utf8') });
    await mgr.page.click('#svcCommit');
    await expect(mgr.page.locator('.msg.ok')).toContainText('2031-08');
    await mgr.ctx.close();
    const errs = [], hr = await login(browser, 'hr@example.test');
    hr.page.on('pageerror', e => errs.push(e.message));
    hr.page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/.test(m.text())) errs.push(m.text()); });
    await hr.page.goto(BASE + '/app.html#/pay/import');
    await hr.page.fill('#imonth', '2031-08');
    await hr.page.click('#svcPreview');
    await expect(hr.page.locator('main')).toContainText('怪標籤');                                  // 看不懂的標籤要列出來，不猜
    await expect(hr.page.locator('tbody tr', { hasText: '示範員工甲' })).toContainText('J020003');
    await hr.page.locator('select[aria-label="歸類 怪標籤"]').selectOption('national');
    await hr.page.locator('select[aria-label="歸類 怪標籤"]').locator('xpath=..').locator('button', { hasText: '歸類' }).click();
    await expect(hr.page.locator('main')).not.toContainText('系統看不懂');
    await hr.page.click('#svcWrite');
    await expect(hr.page.locator('.msg.ok').last()).toContainText('已寫入 1 人');
    await hr.page.goto(BASE + '/app.html#/pay');
    await hr.page.fill('#pmonth', '2031-08');
    const row = hr.page.locator('tbody tr', { hasText: 'J020003' });
    await expect(row).toContainText('15.50');                                                     // 480 ＋ 120（平日 9–10 小時）＋ 300 ＋ 30 分鐘 ＝ 930 分鐘
    await expect(row).toContainText('2,400');                                                     // 本薪 480 分鐘 ÷ 60 × 300（範例規則）
    await expect(hr.page.locator('main')).toContainText('國定假日加班第0-2小時 30 分');
    expect(errs).toEqual([]);
    await hr.ctx.close();
  });
  test('薪資單: HR previews a draft, publishes and locks, the employee sees only their own, reopening hides it again', async ({ browser }) => {
    const errs = [], hr = await login(browser, 'hr@example.test');
    hr.page.on('pageerror', e => errs.push(e.message));
    hr.page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/.test(m.text())) errs.push(m.text()); });
    const cols = await hr.page.evaluate(() => SvcParse.oxCols({ ot: Array.from({ length: 14 }, (_, i) => ({ day: ['平日加班', '平日加班', '國定假日加班', '國定假日加班', '國定假日加班', '國定假日加班', '休息日加班', '休息日加班', '休息日加班', '休息日加班', '例假日加班', '例假日加班', '例假日加班', '例假日加班'][i], band: ['第9-10小時', '第11-12小時', '第0-2小時', '第3-8小時', '第9-10小時', '第11-12小時', '第0-2小時', '第3-8小時', '第9-10小時', '第11-12小時', '第0-2小時', '第3-8小時', '第9-10小時', '第11-12小時'][i] })) }).map(c => c[1]));
    const val = { 工號: 'J020003', 姓名: '示範員工甲', '平日服務分鐘數（本薪）': '6000', 平日交通分鐘: '1200', 勞保自付額: '600', 健保自付額: '400' };
    // 真實規則不在程式裡：沒有輸入規則的月份不能發布，所以先由人資輸入一版（這裡用範例規則的內容）
    expect(await hr.page.evaluate(async () => { const g = await (await fetch('/api/pay/hourly/rules?month=2031-09')).json(); const r = await fetch('/api/pay/hourly/rules', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ effectiveFrom: '2031-01', config: g.config }) }); return r.status; })).toBe(201);
    await hr.page.goto(BASE + '/app.html#/pay/import');
    await hr.page.fill('#imonth', '2031-09');
    await hr.page.setInputFiles('#payFile', { name: 'pay.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + [cols.join(','), cols.map(c => val[c] || '0').join(',')].join('\n'), 'utf8') });
    await hr.page.click('#payCommit');
    await expect(hr.page.locator('.msg.ok')).toContainText('已匯入 1 人');
    await hr.page.goto(BASE + '/payslip.html?month=2031-09&emp=J020003');                         // 草稿預覽
    await expect(hr.page.locator('.slip')).toContainText('牛津居家長照機構');
    await expect(hr.page.locator('.slipdraft')).toContainText('草稿');
    await expect(hr.page.locator('.slip')).toContainText('實發金額');
    await expect(hr.page.locator('.slip')).toContainText('NT$33,000');
    const emp = await login(browser, 'a@example.test');
    await emp.page.goto(BASE + '/app.html#/payslips');
    await expect(emp.page.locator('main')).toContainText('目前沒有已發布的薪資單');                    // 草稿員工看不到
    await expect(emp.page.locator('#nav')).not.toContainText('我的薪資單');
    await hr.page.goto(BASE + '/app.html#/pay');
    await hr.page.fill('#pmonth', '2031-09');
    await expect(hr.page.locator('main')).toContainText('草稿：員工還看不到');
    await hr.page.click('#payPublish');
    await expect(hr.page.locator('.msg.ok').last()).toContainText('已發布並鎖定');
    await expect(hr.page.locator('main')).toContainText('已發布並鎖定（版本 1）');
    await hr.page.goto(BASE + '/app.html#/pay/import');                                          // 鎖定後不能再匯入
    await hr.page.fill('#imonth', '2031-09');
    await hr.page.setInputFiles('#payFile', { name: 'pay.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + [cols.join(','), cols.map(c => val[c] || '0').join(',')].join('\n'), 'utf8') });
    await hr.page.click('#payCommit');
    await expect(hr.page.locator('.msg.bad')).toContainText('已發布並鎖定');
    await emp.page.goto(BASE + '/app.html#/payslips'); await emp.page.reload();
    await expect(emp.page.locator('#nav')).toContainText('我的薪資單');
    await expect(emp.page.locator('main')).toContainText('2031-09');
    await emp.page.goto(BASE + '/payslip.html?month=2031-09&mine=1');
    await expect(emp.page.locator('.slip')).toContainText('示範員工甲');
    await expect(emp.page.locator('.slipdraft')).toHaveCount(0);
    await emp.page.emulateMedia({ media: 'print' });
    await expect(emp.page.locator('.slipbar')).toBeHidden();                                      // 列印時不顯示按鈕列
    await emp.page.goto(BASE + '/payslip.html?month=2031-09&emp=J020003');                        // 看別人的／HR 的端點：沒有權限
    await expect(emp.page.locator('main')).toContainText('沒有權限');
    await hr.page.goto(BASE + '/app.html#/pay'); await hr.page.fill('#pmonth', '2031-09');
    await hr.page.fill('#reopenReason', '更正轉場分鐘');
    await hr.page.click('#payReopen');
    await expect(hr.page.locator('.msg.ok').last()).toContainText('已退回');
    await emp.page.goto(BASE + '/payslip.html?month=2031-09&mine=1');
    await expect(emp.page.locator('main')).toContainText('找不到這張薪資單');                          // 退回後員工立刻看不到
    expect(errs).toEqual([]);
    await hr.ctx.close(); await emp.ctx.close();
  });
  test('拆帳制: 讀仁寶活頁簿的 AA 碼、交通津貼、其他加扣項與投保資料，對到人、取代那幾項、算出實發與勞健退核對', async ({ browser }) => {
    const head = '案號,服務項目代碼,服務項目類別,項目服務次數,居服員姓名,服務日期,服務時間長度(分),項目單價,加班類型,居住(區),服務單位,服務狀態';
    const L = (day, type) => `C-${day},BA07,協助沐浴及洗頭,1,示範員工甲,${day},60,325,${type},竹北市,機構一,已簽退`;
    const mgr = await login(browser, 'manager@example.test');
    await mgr.page.goto(BASE + '/app.html#/svc/import');
    await mgr.page.setInputFiles('#svcFile', { name: 'svc.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + [head, L('2032-10-06', '正常班'), L('2032-10-11', '國定假日')].join('\n'), 'utf8') });
    await mgr.page.click('#svcCommit'); await expect(mgr.page.locator('.msg.ok')).toContainText('2032-10'); await mgr.ctx.close();
    const book = makeXlsx([{ name: '服務紀錄總表', rows: [['x']] },
      { name: '員工AA碼拆帳明細', rows: [['姓名', '分配金額', '服務日期'], ['示範 員工甲', '1,200', '121年10月05日'], ['外部人員', '99', '121年10月05日'], ['示範員工甲', '9999', '121年09月05日']] },
      { name: '交通津貼', rows: [['居服員姓名', '交通津貼', '金額'], ['示範員工甲', '10公里', '60']] },
      { name: '其他加項', rows: [['員工', '計薪月份', '發放項目', '發放金額'], ['示範員工甲', '121年10月', '介紹費', '1000'], ['示範員工甲', '121年10月', '組長津貼', '800']] },
      { name: '其他扣項', rows: [['員工', '計薪月份', '扣除項目', '扣除金額'], ['示範員工甲', '121年10月', '勞保自付額', '700'], ['示範員工甲', '121年10月', '健保自付額', '900'], ['示範員工甲', '121年10月', '責任險', '60']] },
      { name: '投保資料', rows: [['姓名', '勞保投保薪資', '健保投保金額', '眷屬口數', '勞退提繳工資', '自提%', '投保日數'], ['示範員工甲', '30300', '30300', '1', '30300', '3', '15']] }]);
    const errs = [], hr = await login(browser, 'hr@example.test');
    hr.page.on('pageerror', e => errs.push(e.message));
    hr.page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/.test(m.text())) errs.push(m.text()); });
    await hr.page.goto(BASE + '/app.html#/split/import'); await hr.page.fill('#imonth', '2032-10'); await hr.page.locator('#imonth').dispatchEvent('change');
    await hr.page.setInputFiles('#splitWb', { name: 'payroll.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: book });
    await expect(hr.page.locator('main')).toContainText('對到 2032-10 的 1 人');
    await expect(hr.page.locator('main')).toContainText('外部人員');                                            // 對不到的姓名要列出來
    await expect(hr.page.locator('main')).toContainText('交通津貼表沒有月份');
    const prow = hr.page.locator('tbody tr', { hasText: 'J020003' }); await expect(prow).toContainText('NT$1,200'); await expect(prow).toContainText('NT$1,660');   // AA 碼 1,200（九月的 9,999 不算）；扣項 700＋900＋60
    await hr.page.click('#splitWbCommit'); await expect(hr.page.locator('.msg.ok')).toContainText('已匯入 1 人');
    const res = await (await hr.page.request.get(BASE + '/api/pay/split/results?month=2032-10')).json(), p = res.people.find(x => x.empNo === 'J020003');
    expect(p.extras).toMatchObject({ aaReward: 1200, transport10: 60, intro: 1000, lead: 800, labor: 700, health: 900, liability: 60 });
    expect(p.result.itemPay).toBe(163 + 195);
    expect(p.result.A).toBe(358 + 1200 + 60 + 1000 + 800); expect(p.result.C).toBe(700 + 900 + 60); expect(p.result.net).toBe(358 + 3060 - 1660);   // 拆帳薪資＋加項－扣項
    expect(p.insurance).toMatchObject({ labor: 30300, days: 15 }); expect(p.result.ins).toMatchObject({ mode: 'ledger', ledger: { total: 1600 }, auto: { total: 1789 }, differs: true });   // 預設照清冊；自動金額並列供核對（2032 年用 116 年起的費率：勞保 364＋30、健保 940、勞退 455）
    expect(errs).toEqual([]); await hr.ctx.close();
  });

  test('拆帳制: 仁寶資料算出拆帳薪資，指定員編、匯入加扣項、發布後員工看到服務項目明細', async ({ browser }) => {
    const head = '案號,服務項目代碼,服務項目類別,項目服務次數,居服員姓名,服務日期,服務時間長度(分),項目單價,加班類型,居住(區),服務單位,服務狀態';
    const L = (who, day, min, type, code, name, n) => `C-${who}-${day},${code},${name},${n},${who},${day},${min},325,${type},竹北市,機構一,已簽退`;
    const csv = [head, L('示範員工甲', '2031-10-06', 60, '正常班', 'BA07', '協助沐浴及洗頭', 1), L('示範員工甲', '2031-10-11', 60, '國定假日', 'BA07', '協助沐浴及洗頭', 1), L('外部居服員', '2031-10-07', 30, '正常班', 'BA20', '陪伴服務', 2)].join('\n');
    const mgr = await login(browser, 'manager@example.test');
    await mgr.page.goto(BASE + '/app.html#/svc/import');
    await mgr.page.setInputFiles('#svcFile', { name: 'svc.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + csv, 'utf8') });
    await mgr.page.click('#svcCommit');
    await expect(mgr.page.locator('.msg.ok')).toContainText('2031-10');
    await mgr.ctx.close();
    const errs = [], hr = await login(browser, 'hr@example.test');
    hr.page.on('pageerror', e => errs.push(e.message));
    hr.page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/.test(m.text())) errs.push(m.text()); });
    await hr.page.goto(BASE + '/app.html#/split');
    await hr.page.fill('#smonth', '2031-10');
    const row = hr.page.locator('tbody tr', { hasText: 'J020003' });
    await expect(row).toBeVisible();
    await expect(hr.page.locator('main')).toContainText('外部居服員');                                  // 對不到員編的要列出來
    await hr.page.locator('input[aria-label="指定員編 外部居服員"]').fill('OX0400');
    await hr.page.locator('input[aria-label="指定員編 外部居服員"]').locator('xpath=..').locator('button', { hasText: '指定' }).click();
    await expect(hr.page.locator('tbody tr', { hasText: 'OX0400' })).toBeVisible();
    await hr.page.goto(BASE + '/app.html#/split/import');
    await hr.page.fill('#imonth', '2031-10');
    const cols = ['工號', '姓名', '方案（A／B，空白＝依身分）', '交通津貼（10 公里）（金額）', '勞保自付額（金額）'];
    await hr.page.evaluate(() => 0);
    const extrasCols = await hr.page.evaluate(() => SvcParse.splitCols([{ k: 'transport10', label: '交通津貼（10 公里）' }, { k: 'labor', label: '勞保自付額' }]).map(c => c[1]));
    expect(extrasCols).toEqual(['工號', '姓名', '方案（A／B，空白＝依身分）', '交通津貼（10 公里）（金額）', '勞保自付額（金額）']);
    await hr.page.setInputFiles('#splitFile', { name: 'split.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + cols.join(',') + '\nJ020003,示範員工甲,,300,600\n', 'utf8') });
    await expect(hr.page.locator('main')).toContainText('讀到 1 人');
    await hr.page.click('#splitCommit');
    await expect(hr.page.locator('.msg.ok')).toContainText('已匯入 1 人');
    await hr.page.goto(BASE + '/app.html#/split');
    await hr.page.fill('#smonth', '2031-10');
    await hr.page.click('#payPublish');
    await expect(hr.page.locator('.msg.ok').last()).toContainText('已發布並鎖定');
    const emp = await login(browser, 'a@example.test');
    await emp.page.goto(BASE + '/app.html#/payslips');
    await expect(emp.page.locator('main')).toContainText('2031-10（拆帳制）');
    await emp.page.goto(BASE + '/payslip.html?kind=split&month=2031-10&mine=1');
    await expect(emp.page.locator('.slip')).toContainText('服務項目明細');
    await expect(emp.page.locator('.slip')).toContainText('協助沐浴及洗頭');
    await expect(emp.page.locator('.slip')).toContainText('交通津貼（10 公里）');
    await expect(emp.page.locator('.slip')).toContainText('實發金額');
    await expect(emp.page.locator('.slipdraft')).toHaveCount(0);
    await hr.page.goto(BASE + '/payslip.html?kind=split&month=2031-10&all=1');
    await expect(hr.page.locator('.slip')).toHaveCount(2);                                            // 兩位都有薪資單
    expect(errs).toEqual([]);
    await hr.ctx.close(); await emp.ctx.close();
  });
  test('月薪資料: HR imports base pay and allowance from a template, adds a raise and a correction, the manager only views', async ({ browser }) => {
    const errs = [], hr = await login(browser, 'hr@example.test');
    hr.page.on('pageerror', e => errs.push(e.message));
    hr.page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/.test(m.text())) errs.push(m.text()); });
    await hr.page.goto(BASE + '/app.html#/salary/import');
    const serial = await hr.page.evaluate(() => SvcParse.salaryFromFlat([['員工編號', '生效日（YYYY-MM-DD）', '底薪', '專業加給', '其他加給'], ['J020003', 46023, '32,000', '', '1,200']]).rows[0]);
    expect(serial).toEqual({ empNo: 'J020003', effectiveFrom: '2026-01-01', baseSalary: 32000, professionalAllowance: 0, otherAllowance: 1200 });   // Excel 的日期數字也讀得懂；其他加給欄也讀得懂
    const csv = '員工編號,生效日（YYYY-MM-DD）,底薪,專業加給,其他加給\nJ020003,2026-01-01,32000,2500,0\nJ020004,2026-01-01,34000,1000,800\n';
    await hr.page.setInputFiles('#salFile', { name: 'salary.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + csv, 'utf8') });
    await expect(hr.page.locator('main')).toContainText('讀到 2 列');
    await hr.page.click('#salCommit');
    await expect(hr.page.locator('.msg.bad')).toContainText('要寫原因（至少 2 個字）');                  // 沒寫說明不能匯入，訊息不能是退回薪資單那句
    await hr.page.fill('#impReason', '2026 年度調薪');
    await hr.page.click('#salCommit');
    await expect(hr.page.locator('.msg.ok')).toContainText('已新增 2 筆');
    await hr.page.goto(BASE + '/app.html#/salary');
    await hr.page.fill('#asOf', '2026-06-01');
    const row = hr.page.locator('tbody tr', { hasText: 'J020003' });
    await expect(row).toContainText('34,500');                                                       // 32,000 + 2,500 + 0
    await expect(hr.page.locator('tbody tr', { hasText: 'J020004' })).toContainText('35,800');       // 34,000 + 1,000 + 800（其他加給）
    await expect(hr.page.locator('main')).toContainText('還沒有登錄薪資');
    await row.locator('button', { hasText: '歷史' }).click();
    await expect(hr.page.locator('section.card', { hasText: '薪資歷史' })).toContainText('2026 年度調薪');
    await hr.page.fill('#sDate', '2026-10-16'); await hr.page.fill('#sBase', '33000'); await hr.page.fill('#sAllow', '2500'); await hr.page.fill('#sOther', '500');
    await hr.page.click('#sSave');
    await expect(hr.page.locator('.msg.bad').last()).toContainText('原因');                           // 原因必填
    await hr.page.fill('#sReason', '年度調薪');
    await hr.page.click('#sSave');
    await expect(hr.page.locator('.msg.ok').last()).toContainText('已新增');
    await hr.page.locator('section.card', { hasText: '薪資歷史' }).locator('tr', { hasText: '2026-10-16' }).locator('button', { hasText: '更正' }).click();
    await hr.page.fill('#sBase', '33500'); await hr.page.fill('#sReason', '打錯底薪');
    await hr.page.click('#sSave');
    await expect(hr.page.locator('.msg.ok').last()).toContainText('已新增');
    await expect(hr.page.locator('section.card', { hasText: '薪資歷史' })).toContainText('更正');
    await hr.page.fill('#asOf', '2026-10-20');
    await expect(hr.page.locator('tbody tr', { hasText: 'J020003' })).toContainText('36,500');         // 以更正後為準：33,500 + 2,500 ＋ 其他加給 500（更正時其他加給沿用舊的）
    expect(errs).toEqual([]);
    await hr.ctx.close();
    const mgr = await login(browser, 'manager@example.test');
    await mgr.page.goto(BASE + '/app.html#/salary');
    await mgr.page.fill('#asOf', '2026-10-20');
    await expect(mgr.page.locator('tbody tr', { hasText: 'J020003' })).toContainText('36,500');
    await expect(mgr.page.locator('.tabs')).not.toContainText('匯入');
    await expect(mgr.page.locator('button', { hasText: '歷史' }).first()).toBeVisible();
    await mgr.ctx.close();
    const emp = await login(browser, 'a@example.test');
    await expect(emp.page.locator('#nav')).not.toContainText('月薪資料');
    await emp.ctx.close();
  });
});
