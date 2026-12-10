/** 請假與加班精確到分鐘的畫面：真的伺服器與瀏覽器。輸入小時＋分鐘、時間長度一律顯示「X 小時 Y 分」、起訖時間自動算到分鐘。 */
const { test, expect } = require('@playwright/test');
const { spawn } = require('child_process');
const path = require('path');

const PORT = 8129, BASE = `http://localhost:${PORT}`;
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

test('leave: hours and minutes fields, 2 小時 32 分 is kept and shown that way everywhere', async ({ browser }) => {
  const a = await login(browser, 'a@example.test'); await a.page.goto(BASE + '/app.html#/apply/leave');
  await expect(a.page.locator('label[for="lHours"]')).toContainText('小時'); await expect(a.page.locator('label[for="lMinutes"]')).toContainText('分鐘');
  const day = `${new Date().getFullYear()}-12-21`;                                                          // 餘額看的是今年，所以用今年的日期
  await a.page.selectOption('#lType', 'personal'); await a.page.fill('#lFrom', day); await a.page.fill('#lTo', day);
  await a.page.fill('#lHours', '2'); await a.page.fill('#lMinutes', '32'); await a.page.selectOption('#lDelegate', 'J020004'); await a.page.fill('#lReason', '看診');
  await a.page.click('#applyForm button[type=submit]'); await expect(a.page.locator('.msg.ok')).toContainText('已送出：L');
  const no = (await a.page.locator('.msg.ok').innerText()).match(/L\d+/)[0];
  await a.page.goto(BASE + '/app.html#/mine'); await a.page.reload(); await expect(a.page.locator('tr', { hasText: no })).toContainText('2 小時 32 分');
  await a.page.locator('tr.click', { hasText: no }).click(); await expect(a.page.locator('dl.kv')).toContainText('2 小時 32 分');
  await a.page.goto(BASE + '/app.html#/home'); await a.page.reload();                                         // 假別餘額也是小時＋分鐘（事假 14 天＝112 小時，待簽 2 小時 32 分）
  await expect(a.page.locator('tr', { hasText: '事假' }).first()).toContainText('2 小時 32 分'); await expect(a.page.locator('#view')).not.toContainText(/\d+\.\d+ 小時/);
  await a.ctx.close();
});

test('leave: the quick buttons fill hours and minutes; minutes outside 0–59 are blocked by the form; a too-long leave is explained', async ({ browser }) => {
  const a = await login(browser, 'a@example.test'); await a.page.goto(BASE + '/app.html#/apply/leave');
  await a.page.click('button:has-text("上午 4 小時")'); await expect(a.page.locator('#lHours')).toHaveValue('4'); await expect(a.page.locator('#lMinutes')).toHaveValue('0');
  await a.page.fill('#lMinutes', '75'); expect(await a.page.locator('#lMinutes').evaluate(el => el.validity.rangeOverflow)).toBe(true);
  await a.page.fill('#lMinutes', '0'); await a.page.fill('#lHours', '10'); await a.page.selectOption('#lDelegate', 'J020004'); await a.page.fill('#lFrom', '2031-08-05'); await a.page.fill('#lTo', '2031-08-05');
  await a.page.click('#applyForm button[type=submit]'); await expect(a.page.locator('.msg.bad')).toContainText('超過起訖時間');
  await a.ctx.close();
});

test('overtime: the time range fills hours and minutes to the minute (17:00–19:32 is 2 小時 32 分), and it is shown that way', async ({ browser }) => {
  const a = await login(browser, 'a@example.test'); await a.page.goto(BASE + '/app.html#/apply/overtime');
  await a.page.fill('#oDate', '2031-08-06'); await a.page.fill('#oFrom', '17:00'); await a.page.fill('#oTo', '19:32'); await a.page.dispatchEvent('#oTo', 'change');
  await expect(a.page.locator('#oHours')).toHaveValue('2'); await expect(a.page.locator('#oMinutes')).toHaveValue('32');
  await a.page.fill('#oReason', '臨時支援'); await a.page.click('#applyForm button[type=submit]'); await expect(a.page.locator('.msg.ok')).toContainText('已送出：OT');
  const no = (await a.page.locator('.msg.ok').innerText()).match(/OT\d+/)[0];
  await a.page.goto(BASE + '/app.html#/mine'); await a.page.reload(); await expect(a.page.locator('tr', { hasText: no })).toContainText('2 小時 32 分');
  await a.ctx.close();
});

test('the monthly overtime limit message and the quota message show hours and minutes', async ({ browser }) => {
  const a = await login(browser, 'a@example.test');
  const put = async (d, from, to, h, m) => { await a.page.goto(BASE + '/app.html#/apply/overtime'); await a.page.fill('#oDate', d); await a.page.fill('#oFrom', from); await a.page.fill('#oTo', to); await a.page.fill('#oHours', String(h)); await a.page.fill('#oMinutes', String(m)); await a.page.fill('#oReason', 'x'); await a.page.click('#applyForm button[type=submit]'); };
  for (const d of ['07', '08', '09']) { await put(`2031-09-${d}`, '06:00', '18:00', 12, 0); await expect(a.page.locator('.msg.ok')).toBeVisible(); }       // 36 小時
  await put('2031-09-10', '06:00', '16:30', 10, 0); await expect(a.page.locator('.msg.ok')).toBeVisible();                                               // 46 小時整
  await put('2031-09-11', '06:00', '06:30', 0, 1); await expect(a.page.locator('.msg.bad')).toContainText('46 小時');                                      // 多 1 分鐘就超過
  await a.ctx.close();
});
