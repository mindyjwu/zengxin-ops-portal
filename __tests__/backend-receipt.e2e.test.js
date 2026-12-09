/** （檔名用英文：這台機器的 LANG 不是 UTF-8 時，瀏覽器測試讀不到中文檔名的檔案；中文檔名由後端測試涵蓋。）
 * 病假收據的畫面：真的伺服器與瀏覽器。申請時有提醒 → 送出後帶到上傳頁 → 沒附檔有警示、人資的待補清單看得到 → 上傳 PDF 後警示消失 → 核准後還能補送。 */
const { test, expect } = require('@playwright/test');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const PORT = 8127, BASE = `http://localhost:${PORT}`;
let server, tmp;
test.beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'receipt-'));
  fs.writeFileSync(path.join(tmp, 'receipt.pdf'), '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n'); fs.writeFileSync(path.join(tmp, 'fake.pdf'), 'not really a pdf'); fs.writeFileSync(path.join(tmp, 'receipt.docx'), Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('zip')]));
  server = spawn('node', ['server/index.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT: String(PORT), SEED: '1', DEV_LOGIN: '1', NODE_ENV: 'development' }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/healthz')).ok) return; } catch (_) { /* 還沒好 */ } await new Promise(r => setTimeout(r, 500)); }
  throw new Error('server did not start');
});
test.afterAll(() => { if (server) server.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function login(browser, email) {
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.goto(BASE + '/'); await page.fill('#devEmail', email); await page.click('#devForm button');
  await expect(page.locator('#who')).toBeVisible(); return { ctx, page };
}
const fileSick = async (page, day) => {
  await page.goto(BASE + '/app.html#/apply/leave'); await page.selectOption('#lType', 'sick'); await page.fill('#lFrom', day); await page.fill('#lTo', day); await page.fill('#lReason', '感冒就醫'); await page.selectOption('#lDelegate', 'J020004');
};

test('sick leave: a reminder on the form, filing leads to the upload page, the banner says the receipt is missing, HR sees it listed, uploading clears it', async ({ browser }) => {
  const a = await login(browser, 'a@example.test');
  await a.page.goto(BASE + '/app.html#/apply/leave'); await expect(a.page.locator('#receiptNote')).toBeHidden();
  await a.page.selectOption('#lType', 'sick'); await expect(a.page.locator('#receiptNote')).toBeVisible(); await expect(a.page.locator('#receiptNote')).toContainText('診所收據');
  await a.page.selectOption('#lType', 'annual'); await expect(a.page.locator('#receiptNote')).toBeHidden();                    // 其他假別沒有這個提醒
  await fileSick(a.page, '2031-09-02'); await a.page.click('#applyForm button[type=submit]');
  await expect(a.page.locator('#receiptBanner')).toContainText('申請已送出'); await expect(a.page.locator('#receiptBanner')).toContainText('還沒有'); await expect(a.page.locator('#receiptBox')).toContainText('之後補送也可以');
  const reqId = (await a.page.url()).match(/request\/(\d+)/)[1];
  const hr = await login(browser, 'hr@example.test');
  await expect(hr.page.locator('#nav a', { hasText: '待補收據' })).toBeVisible(); await hr.page.goto(BASE + '/app.html#/receipts'); await expect(hr.page.locator(`#receiptsPending tr[data-req="${reqId}"]`)).toBeVisible();
  await a.page.setInputFiles('#receiptFile', path.join(tmp, 'receipt.pdf')); await a.page.click('#receiptUpload');
  await expect(a.page.locator('#receiptBanner')).toContainText('已附 1 個檔案'); await expect(a.page.locator('#receiptList')).toContainText('receipt.pdf');
  await hr.page.reload(); await expect(hr.page.locator(`#receiptsPending tr[data-req="${reqId}"]`)).toHaveCount(0);   // 同一個網址不會重畫，所以重新整理
  await a.ctx.close(); await hr.ctx.close();
});

test('only PDF or photos: a Word file or a fake PDF is refused with a clear message and nothing is attached', async ({ browser }) => {
  const a = await login(browser, 'a@example.test'); await fileSick(a.page, '2031-09-03'); await a.page.click('#applyForm button[type=submit]'); await expect(a.page.locator('#receiptBox')).toBeVisible();
  await a.page.setInputFiles('#receiptFile', path.join(tmp, 'receipt.docx')); await a.page.click('#receiptUpload'); await expect(a.page.locator('#receiptBox .msg.bad')).toContainText('PDF 或照片');
  await a.page.setInputFiles('#receiptFile', path.join(tmp, 'fake.pdf')); await a.page.click('#receiptUpload'); await expect(a.page.locator('#receiptBox .msg.bad')).toContainText('對不起來');
  await expect(a.page.locator('#receiptBanner')).toContainText('還沒有'); await a.ctx.close();
});

test('after approval the receipt can still be sent (補送), but not deleted; a non-sick leave has no receipt box', async ({ browser }) => {
  const a = await login(browser, 'a@example.test'); await fileSick(a.page, '2031-09-04'); await a.page.click('#applyForm button[type=submit]'); await expect(a.page.locator('#receiptBox')).toBeVisible();
  const id = (await a.page.url()).match(/request\/(\d+)/)[1];
  const mgr = await login(browser, 'manager@example.test'), hr = await login(browser, 'hr@example.test');
  const del = await login(browser, 'admin@example.test');                                                    // 先由職務代理人確認，再主管、人資
  for (const p of [del, mgr, hr]) { await p.page.goto(BASE + '/app.html#/request/' + id); await p.page.click('#btnApprove'); }
  await expect(hr.page.locator('#receiptBanner')).toContainText('還沒有');                                                                 // 簽核的人看得到「收據還沒補」，但沒有被擋住
  await a.page.goto(BASE + '/app.html#/request/' + id); await expect(a.page.locator('.chip').first()).toContainText('已核准');
  await a.page.setInputFiles('#receiptFile', path.join(tmp, 'receipt.pdf')); await a.page.click('#receiptUpload'); await expect(a.page.locator('#receiptBanner')).toContainText('已附 1 個檔案'); await expect(a.page.locator('[data-del]')).toHaveCount(0);
  await a.page.goto(BASE + '/app.html#/apply/leave'); await a.page.selectOption('#lType', 'annual'); await a.page.fill('#lFrom', '2031-09-08'); await a.page.fill('#lTo', '2031-09-08'); await a.page.selectOption('#lDelegate', 'J020004'); await a.page.click('#applyForm button[type=submit]');
  await expect(a.page.locator('.msg.ok')).toContainText('已送出'); await expect(a.page.locator('#receiptBox')).toHaveCount(0);
  await a.ctx.close(); await mgr.ctx.close(); await hr.ctx.close();
});

test('staff without the permission do not see the missing-receipt page', async ({ browser }) => {
  const a = await login(browser, 'a@example.test'); await expect(a.page.locator('#nav a', { hasText: '待補收據' })).toHaveCount(0);
  await a.page.goto(BASE + '/app.html#/receipts'); await expect(a.page.locator('.msg.bad')).toContainText('沒有這個權限'); await a.ctx.close();
});
