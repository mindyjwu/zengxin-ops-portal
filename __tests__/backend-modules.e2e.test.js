/** 模組開關的畫面：只開 core 時，連後端版網站的選單沒有薪資與仁寶；全開時有（對照組，確認測試真的看得到差別）。 */
const { test, expect } = require('@playwright/test');
const { spawn } = require('child_process');
const path = require('path');

const servers = [];
async function start(port, extra) {
  const s = spawn('node', ['server/index.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT: String(port), SEED: '1', DEV_LOGIN: '1', NODE_ENV: 'development', ...extra }, stdio: 'ignore' });
  servers.push(s);
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${port}/healthz`)).ok) return; } catch (_) { /* 還沒好 */ } await new Promise(r => setTimeout(r, 500)); }
  throw new Error('server did not start');
}
test.beforeAll(async () => { await start(8124, { ENABLED_MODULES: 'core' }); await start(8125, {}); });
test.afterAll(() => servers.forEach(s => s.kill()));

async function nav(browser, port, email) {
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.goto(`http://localhost:${port}/`); await page.fill('#devEmail', email); await page.click('#devForm button');
  await expect(page.locator('#who')).toBeVisible(); await expect(page.locator('#nav a', { hasText: '首頁' })).toBeVisible();
  const links = await page.locator('#nav a').allTextContents(); await ctx.close(); return links;
}

test('only core: HR and a manager see no pay or 仁寶 menu items; the core ones stay', async ({ browser }) => {
  for (const email of ['hr@example.test', 'manager@example.test']) {
    const links = await nav(browser, 8124, email);
    for (const t of ['時薪制', '拆帳制', '月薪資料', '我的薪資單', '仁寶']) expect(links).not.toContain(t);
    for (const t of ['首頁', '申請', '我的申請', '待我簽核']) expect(links).toContain(t);
  }
});
test('everything on (control): HR sees the pay items and a manager sees 仁寶', async ({ browser }) => {
  expect(await nav(browser, 8125, 'hr@example.test')).toEqual(expect.arrayContaining(['時薪制', '拆帳制', '月薪資料']));
  expect(await nav(browser, 8125, 'manager@example.test')).toContain('仁寶');
});
test('with only core, the pay APIs answer 404 over real HTTP too', async ({ request }) => {
  const r = await request.post('http://localhost:8124/auth/dev-login', { data: { email: 'hr@example.test' } }); expect(r.ok()).toBeTruthy();
  for (const p of ['/api/pay/salary', '/api/payslips/mine', '/api/svc/months']) expect((await request.get('http://localhost:8124' + p)).status()).toBe(404);
});
