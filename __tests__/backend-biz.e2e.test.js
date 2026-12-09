/** 簽核申請單的畫面：真的伺服器與瀏覽器。送出前看路徑預覽（空缺的職位標示略過）→ 送出 → 主管簽核 → 申請人結案；駁回要寫理由；金額規則只有管權限的人能改。 */
const { test, expect } = require('@playwright/test');
const { spawn } = require('child_process');
const path = require('path');

const PORT = 8126, BASE = `http://localhost:${PORT}`;
let server;
test.beforeAll(async () => {
  server = spawn('node', ['server/index.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT: String(PORT), SEED: '1', DEV_LOGIN: '1', NODE_ENV: 'development' }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/healthz')).ok) return; } catch (_) { /* 還沒好 */ } await new Promise(r => setTimeout(r, 500)); }
  throw new Error('server did not start');
});
test.afterAll(() => { if (server) server.kill(); });

async function login(browser, email) {
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.goto(BASE + '/'); await page.fill('#devEmail', email); await page.click('#devForm button');
  await expect(page.locator('#who')).toBeVisible(); return { ctx, page };
}
const fillQuote = async (page, who, amount) => { await page.goto(BASE + '/app.html#/biz/new-quote'); await page.fill('#f-who', who); await page.fill('#f-amount', String(amount)); };

test('file → manager approves → applicant closes, with the path preview and badges on the way', async ({ browser }) => {
  const a = await login(browser, 'a@example.test');
  await fillQuote(a.page, 'e2e 案名', 85000);
  const pv = a.page.locator('#bizPreview'); await expect(pv).toContainText('管理者'); await expect(pv).toContainText('空缺（略過）'); await expect(pv).toContainText('示範管理者');   // 日照社工、日照主管、老闆都沒人
  await a.page.click('#btnSubmit');
  await expect(a.page.locator('h2').first()).toContainText('簽核中'); await expect(a.page.locator('.bizsteps')).toContainText('示範管理者'); await expect(a.page.locator('#btnApprove')).toHaveCount(0);   // 申請人看不到簽核鈕
  await expect(a.page.locator('#btnWithdraw')).toBeVisible();
  const m = await login(browser, 'manager@example.test');
  await expect(m.page.locator('#nav a', { hasText: '簽核申請單' }).locator('.badge')).toHaveText('1');
  await m.page.goto(BASE + '/app.html#/biz'); await expect(m.page.locator('#bizInbox')).toContainText('e2e 案名'); await m.page.click('#bizInbox tr[data-biz]');
  await expect(m.page.locator('#btnApprove')).toBeVisible(); await m.page.fill('#bizComment', '同意'); await m.page.click('#btnApprove');
  await expect(m.page.locator('#bizInbox')).not.toContainText('e2e 案名'); await expect(m.page.locator('#nav a', { hasText: '簽核申請單' }).locator('.badge')).toHaveCount(0);
  await a.page.goto(BASE + '/app.html#/biz'); await expect(a.page.locator('#bizMine')).toContainText('已核准'); await a.page.click('#bizMine tr[data-biz]');
  await expect(a.page.locator('.bizsteps')).toContainText('✓'); await expect(a.page.locator('table').last()).toContainText('同意');
  await a.page.click('#btnClose'); await a.page.goto(BASE + '/app.html#/biz'); await expect(a.page.locator('#bizMine')).toContainText('已結案');
  await a.ctx.close(); await m.ctx.close();
});

test('a rejection needs a reason (the button says so without calling the server); then it ends the request', async ({ browser }) => {
  const a = await login(browser, 'a@example.test'); await fillQuote(a.page, '駁回案', 500); await a.page.click('#btnSubmit'); await expect(a.page.locator('.bizsteps')).toBeVisible();
  const m = await login(browser, 'manager@example.test'); await m.page.goto(BASE + '/app.html#/biz'); await m.page.locator('#bizInbox tr[data-biz]', { hasText: '駁回案' }).click();
  await m.page.click('#btnReject'); await expect(m.page.locator('.msg.bad')).toContainText('駁回一定要寫理由');
  await m.page.fill('#bizComment', '金額不合理'); await m.page.click('#btnReject'); await m.page.goto(BASE + '/app.html#/biz'); await expect(m.page.locator('#bizInbox')).not.toContainText('駁回案');
  await a.page.goto(BASE + '/app.html#/biz'); await expect(a.page.locator('#bizMine tr', { hasText: '駁回案' })).toContainText('已駁回');
  await a.ctx.close(); await m.ctx.close();
});

test('a missing required field or a bad amount is explained and nothing is filed', async ({ browser }) => {
  const a = await login(browser, 'a@example.test'); await a.page.goto(BASE + '/app.html#/biz/new-zero'); await a.page.fill('#f-amount', '300'); await a.page.click('#btnSubmit');
  await expect(a.page.locator('.msg.bad')).toContainText('必填欄位'); await expect(a.page.locator('.msg.bad')).toContainText('對象／案名');
  await a.page.fill('#f-who', 'x'); await a.page.fill('#f-note', 'y'); await a.page.fill('#f-amount', '-3'); await a.page.click('#btnSubmit'); await expect(a.page.locator('.msg.bad')).toContainText('整數');
  await a.page.goto(BASE + '/app.html#/biz'); await expect(a.page.locator('#bizMine')).not.toContainText('300'); await a.ctx.close();
});

test('only someone who manages permissions can change the amount rules and due period; everyone else sees them read-only', async ({ browser }) => {
  const adm = await login(browser, 'admin@example.test'); await adm.page.goto(BASE + '/app.html#/biz');
  await expect(adm.page.locator('#bizDue')).toBeEnabled(); await adm.page.fill('#bizDue', '5'); await adm.page.click('#bizSave'); await expect(adm.page.locator('#bizSettings .msg')).toContainText('已儲存');
  await adm.page.reload(); await expect(adm.page.locator('#bizDue')).toHaveValue('5');
  const emp = await login(browser, 'a@example.test'); await emp.page.goto(BASE + '/app.html#/biz'); await expect(emp.page.locator('#bizDue')).toBeDisabled(); await expect(emp.page.locator('#bizSave')).toHaveCount(0); await expect(emp.page.locator('#bizDue')).toHaveValue('5');
  await adm.page.fill('#bizDue', '3'); await adm.page.click('#bizSave'); await expect(adm.page.locator('#bizSettings .msg')).toContainText('已儲存');
  await adm.ctx.close(); await emp.ctx.close();
});

test('the staff page shows a job-title picker and a manager box to HR, and a change sticks', async ({ browser }) => {
  const hr = await login(browser, 'hr@example.test'); await hr.page.goto(BASE + '/admin.html');
  const sel = hr.page.locator('select[aria-label="職稱 示範員工甲"]'); await expect(sel).toHaveValue('ca'); await sel.selectOption('sw'); await hr.page.reload();
  await expect(hr.page.locator('select[aria-label="職稱 示範員工甲"]')).toHaveValue('sw'); await hr.page.locator('select[aria-label="職稱 示範員工甲"]').selectOption('ca');
  await expect(hr.page.locator('input[aria-label="直屬主管員編 示範員工甲"]')).toHaveValue('J020001'); await hr.ctx.close();
});
