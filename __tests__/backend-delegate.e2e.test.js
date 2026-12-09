/** 職務代理人的畫面：真的伺服器與瀏覽器。申請人看到「正在等某某確認」→ 可以改選另一位 → 新代理人婉拒（要寫理由）→ 申請人看到結果；代理人同意後主管才看得到。 */
const { test, expect } = require('@playwright/test');
const { spawn } = require('child_process');
const path = require('path');

const PORT = 8128, BASE = `http://localhost:${PORT}`;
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
const file = async (page, day, delegate) => {
  await page.goto(BASE + '/app.html#/apply/leave'); await page.selectOption('#lType', 'personal'); await page.fill('#lFrom', day); await page.fill('#lTo', day); await page.fill('#lReason', '家裡有事');
  await page.selectOption('#lDelegate', delegate); await page.click('#applyForm button[type=submit]'); await expect(page.locator('.msg.ok')).toContainText('職務代理人確認');
  return (await page.locator('.msg.ok').innerText()).match(/L(\d+)/)[1];
};

test('the form says the delegate is required and how the flow goes; the picker lists colleagues but not yourself', async ({ browser }) => {
  const a = await login(browser, 'a@example.test'); await a.page.goto(BASE + '/app.html#/apply/leave');
  await expect(a.page.locator('label[for="lDelegate"]')).toContainText('必填'); const opts = await a.page.locator('#lDelegate option').allTextContents();
  expect(opts.join('|')).toContain('示範系統管理員（J020004）'); expect(opts.join('|')).not.toContain('J020003'); await a.ctx.close();
});

test('waiting for the delegate: the applicant swaps the delegate, the new one declines with a reason, the applicant sees why', async ({ browser }) => {
  const a = await login(browser, 'a@example.test'), id = await file(a.page, '2031-07-07', 'J020004');
  await a.page.goto(BASE + `/app.html#/request/${id}`);
  await expect(a.page.locator('h2').first()).toContainText('待代理人確認'); await expect(a.page.locator('#delegateName')).toContainText('示範系統管理員'); await expect(a.page.locator('#delegateBanner')).toContainText('正在等 示範系統管理員');
  await a.page.click('#btnChangeDelegate'); await expect(a.page.locator('#delegateBox .msg.bad')).toContainText('請先選一位同事');
  await a.page.selectOption('#newDelegate', 'J020002'); await a.page.click('#btnChangeDelegate');
  await expect(a.page.locator('#delegateName')).toContainText('示範人資');
  const oldD = await login(browser, 'admin@example.test'); await oldD.page.goto(BASE + '/app.html#/inbox'); await expect(oldD.page.locator('tr.click', { hasText: 'L' + id })).toHaveCount(0); await oldD.ctx.close();   // 舊代理人收不到了
  const newD = await login(browser, 'hr@example.test'); await newD.page.goto(BASE + '/app.html#/inbox'); await newD.page.locator('tr.click', { hasText: 'L' + id }).click();
  await expect(newD.page.locator('#btnApprove')).toContainText('同意代理'); await expect(newD.page.locator('#btnReject')).toContainText('婉拒代理');
  await newD.page.click('#btnReject'); await expect(newD.page.locator('.msg.bad')).toContainText('駁回要寫理由');
  await newD.page.fill('#comment', '那天我也請假'); await newD.page.click('#btnReject'); await expect(newD.page.locator('h2', { hasText: 'L' + id })).toContainText('已駁回');
  await a.page.goto(BASE + '/app.html#/mine'); await a.page.reload(); await a.page.locator('tr.click', { hasText: 'L' + id }).click();
  await expect(a.page.locator('tbody').last()).toContainText('那天我也請假'); await expect(a.page.locator('tbody').last()).toContainText('職務代理人'); await expect(a.page.locator('#delegateBox')).toHaveCount(0);   // 結束了就不能再改選
  await a.ctx.close(); await newD.ctx.close();
});

test('only after the delegate agrees does the manager see it; the manager cannot jump ahead', async ({ browser }) => {
  const a = await login(browser, 'a@example.test'), id = await file(a.page, '2031-07-08', 'J020004');
  const m = await login(browser, 'manager@example.test'); await m.page.goto(BASE + '/app.html#/inbox'); await expect(m.page.locator('tr.click', { hasText: 'L' + id })).toHaveCount(0);
  await m.page.goto(BASE + `/app.html#/request/${id}`); await expect(m.page.locator('#btnApprove')).toHaveCount(0);                           // 主管打開也沒有簽核鈕
  const d = await login(browser, 'admin@example.test'); await d.page.goto(BASE + `/app.html#/request/${id}`); await d.page.click('#btnApprove'); await expect(d.page.locator('h2').first()).toContainText('待主管簽核');
  await m.page.goto(BASE + '/app.html#/inbox'); await m.page.reload(); await expect(m.page.locator('tr.click', { hasText: 'L' + id })).toBeVisible();
  for (const c of [a, m, d]) await c.ctx.close();
});
