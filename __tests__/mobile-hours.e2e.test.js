/** 手機版工時一律「小時＋分鐘」：2 小時 32 分，不是 2.5 小時（12/9 專案負責人要求）。用假時鐘走一次完整的上班、下班，並檢查每個顯示工時的地方。 */
const { test, expect } = require('@playwright/test');
const path = require('path');

const M = 'file://' + path.resolve(__dirname, '../mobile.html');
test.describe('Mobile worked time is shown as hours and minutes', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, timezoneId: 'Asia/Taipei', locale: 'zh-TW' });

  test('the formatter: minutes become "H 小時 M 分", under an hour is just minutes, bad input is 0, never a decimal', async ({ page }) => {
    await page.goto(M);
    const out = await page.evaluate(() => [0, 1, 59, 60, 61, 152, 480, 481, 1439, -5, NaN, undefined, 151.6].map(fmtHM));
    expect(out).toEqual(['0 分', '1 分', '59 分', '1 小時 0 分', '1 小時 1 分', '2 小時 32 分', '8 小時 0 分', '8 小時 1 分', '23 小時 59 分', '0 分', '0 分', '0 分', '2 小時 32 分']);
    for (const s of out) expect(s).not.toMatch(/\d\.\d/);
  });

  test('punch at 08:00, look at 10:32: the punch button, the finished day, the hours tab and the calendar all say 2 小時 32 分', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-09T08:00:00+08:00') });
    await page.goto(M); await expect(page.locator('#punchBtn')).toBeVisible();
    await page.click('#punchBtn'); await expect(page.locator('#punchBtn')).toContainText('下班打卡');
    await expect(page.locator('#punchBtn')).toContainText('已上班 0 分');
    await page.clock.fastForward(152 * 60 * 1000);                                    // 08:00 → 10:32
    await page.click('#tabs button[data-tab="hours"]'); await page.click('#tabs button[data-tab="punch"]');
    await expect(page.locator('#punchBtn')).toContainText('已上班 2 小時 32 分');
    await page.click('#punchBtn');
    await expect(page.locator('#view')).toContainText('今日已完成'); await expect(page.locator('#view')).toContainText('工時 2 小時 32 分');
    await page.click('#tabs button[data-tab="hours"]');
    await expect(page.locator('.stat', { hasText: '總工時' }).locator('.v')).toHaveText(/^\d+ 小時 \d+ 分$/);    // 整個月的合計（含示範資料），一樣是小時加分鐘
    await expect(page.locator('#view')).toContainText('2 小時 32 分');                                           // 今天那一列
    const hoursText = await page.locator('#view').innerText(); expect(hoursText.split('\n').filter(l => /已申請加班/.test(l) === false).join('\n')).not.toMatch(/\d+\.\d 小時/);
    await page.click('#tabs button[data-tab="cal"]'); await page.click('[data-day="2026-12-09"]');
    await expect(page.locator('.row', { hasText: '工時' })).toContainText('2 小時 32 分');                         // 月曆點當天
  });

  test('a short stay (45 minutes) reads "45 分", an exact hour reads "1 小時 0 分"', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-09T08:00:00+08:00') });
    await page.goto(M); await page.click('#punchBtn'); await page.clock.fastForward(45 * 60 * 1000);
    await page.click('#tabs button[data-tab="hours"]'); await page.click('#tabs button[data-tab="punch"]'); await expect(page.locator('#punchBtn')).toContainText('已上班 45 分');
    await page.clock.fastForward(15 * 60 * 1000); await page.click('#tabs button[data-tab="hours"]'); await page.click('#tabs button[data-tab="punch"]'); await expect(page.locator('#punchBtn')).toContainText('已上班 1 小時 0 分');
  });
});
