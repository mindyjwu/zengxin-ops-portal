/**
 * 手機版離線開啟：Service Worker 只在 http(s) 下才會註冊，所以其他手機版測試（用本機檔案開）碰不到這條路徑。
 * 這裡用一個很小的本機 http 伺服器把整個專案資料夾提供出來，測：第一次連線會把畫面存起來、沒有網路也能開、
 * 離線時還能打卡、有網路時拿到最新版（不會永遠卡在舊畫面）。
 */
const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

test.describe('Mobile app offline start (service worker over http)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  let server, base, hits;
  test.beforeAll(async () => {
    hits = [];
    server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://x'), rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html', file = path.join(ROOT, rel);
      hits.push(rel);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
      let body = fs.readFileSync(file);
      if (rel === 'mobile.html' && server.stamp) body = Buffer.from(body.toString('utf8').replace('</body>', `<!--${server.stamp}--></body>`));    // 模擬「網站有新版」
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(body);
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}/`;
  });
  test.afterAll(async () => { await new Promise(r => server.close(r)); });
  test.beforeEach(() => { server.stamp = ''; });

  const firstVisit = async page => {
    await page.goto(base + 'mobile.html');
    await expect(page.locator('#punchBtn')).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready);                                 // 等 Service Worker 裝好
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  };

  test('the first visit registers the service worker and caches the phone app’s own files', async ({ page }) => {
    await firstVisit(page);
    const info = await page.evaluate(async () => { const reg = await navigator.serviceWorker.getRegistration(), keys = await caches.keys(), c = await caches.open(keys[0]);
      return { scope: reg.scope, files: (await c.keys()).map(r => new URL(r.url).pathname.replace(/^\//, '')).sort() }; });
    expect(info.scope).toBe(base);
    expect(info.files).toEqual(['icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'manifest.webmanifest', 'mobile.html']);
  });

  test('with no network the app still opens from the cache, shows the offline notice and keeps working', async ({ page, context }) => {
    await firstVisit(page);
    await page.reload(); await page.evaluate(() => navigator.serviceWorker.ready);          // 第二次載入起由 Service Worker 接手
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#punchBtn')).toBeVisible();                                   // 沒有網路仍然打得開
    await expect(page.locator('#net')).toContainText('目前沒有網路');
    await page.click('#punchBtn');                                                           // 離線打卡先存在手機
    await expect(page.locator('.toast')).toContainText('連上網路後自動上傳');
    await expect(page.locator('#view .chip.warn', { hasText: '待上傳' })).toBeVisible();
    await page.reload();                                                                     // 離線重開，資料還在
    await expect(page.locator('#view .chip.warn', { hasText: '待上傳' })).toBeVisible();
    await context.setOffline(false);
    await page.reload();
    await expect(page.locator('#view .chip.warn', { hasText: '待上傳' })).toHaveCount(0);   // 連上網路後自動「上傳」
  });

  test('when the network is back the app asks the network first, so a new version is picked up and replaces the cached copy', async ({ page, context }) => {
    await firstVisit(page);
    server.stamp = 'NEW-VERSION-MARK';
    await page.reload();
    expect(await page.evaluate(() => document.documentElement.outerHTML.includes('NEW-VERSION-MARK'))).toBe(true);
    await expect.poll(async () => page.evaluate(async () => { const keys = await caches.keys(); const r = await (await caches.open(keys[0])).match('mobile.html'); return (await r.text()).includes('NEW-VERSION-MARK'); })).toBe(true);
    await context.setOffline(true); await page.reload();                                     // 之後離線看到的是這個新版，不是舊版
    expect(await page.evaluate(() => document.documentElement.outerHTML.includes('NEW-VERSION-MARK'))).toBe(true);
  });

  test('the service worker only handles the phone app’s own files and never caches the backend or other pages', async ({ page }) => {
    await firstVisit(page);
    await page.evaluate(() => fetch('ltc-portal.html').then(r => r.text()));                 // 另一個頁面
    await page.evaluate(() => fetch('/api/punch', { method: 'POST', body: '{}' }).catch(() => {}));
    const cached = await page.evaluate(async () => { const keys = await caches.keys(); return (await (await caches.open(keys[0])).keys()).map(r => new URL(r.url).pathname); });
    expect(cached.some(p => /ltc-portal|api\//.test(p))).toBe(false);
  });
});
