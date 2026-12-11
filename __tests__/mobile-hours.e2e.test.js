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

  test('overtime is kept to the minute and shown as hours and minutes (also across midnight and in the month total)', async ({ page }) => {
    await page.goto(M); await page.click('#tabs button[data-tab="hours"]');
    await page.fill('#otFrom', '17:00'); await page.fill('#otTo', '19:32'); await page.fill('#otWhy', '臨時協助'); await page.click('#otForm .btn');
    await expect(page.locator('#view')).toContainText('17:00–19:32（2 小時 32 分）');                                  // 以前會變成 2.5 小時
    await page.fill('#otFrom', '23:30'); await page.fill('#otTo', '00:15'); await page.fill('#otWhy', '夜間'); await page.click('#otForm .btn');
    await expect(page.locator('#view')).toContainText('23:30–00:15（45 分）');
    await expect(page.locator('.stat', { hasText: '已申請加班' }).locator('.v')).toHaveText('3 小時 17 分');            // 152 + 45 分鐘
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem(KEY)).ot.map(o => o.mins))).toEqual([152, 45]);
  });

  test('the monthly overtime limit (46 hours) is counted in minutes and the message shows hours and minutes', async ({ page }) => {
    await page.goto(M);
    await page.evaluate(() => { const d = todayStr(); S.ot = [{ date: d.slice(0, 8) + (d.endsWith('-01') ? '02' : '01'), from: '08:00', to: '20:00', mins: 45 * 60 + 30, reason: '示範', status: '待簽核' }]; save(); render(); });
    await page.click('#tabs button[data-tab="hours"]');
    await page.fill('#otFrom', '08:00'); await page.fill('#otTo', '08:31'); await page.fill('#otWhy', '再一點'); await page.click('#otForm .btn');
    await expect(page.locator('#otErr')).toContainText('超過每月 46 小時'); await expect(page.locator('#otErr')).toContainText('45 小時 30 分');   // 45:30 ＋ 0:31 ＝ 46:01，剛好超過
    await page.fill('#otTo', '08:30'); await page.click('#otForm .btn'); await expect(page.locator('.toast')).toContainText('加班單已送出');            // 45:30 ＋ 0:30 ＝ 46:00，剛好可以
  });

  test('overtime saved before this change (decimal hours) still reads correctly', async ({ page }) => {
    await page.goto(M);
    await page.evaluate(() => { S.ot = [{ date: todayStr(), from: '17:00', to: '19:30', hours: 2.5, reason: '舊資料', status: '待簽核' }]; save(); render(); });
    await page.click('#tabs button[data-tab="hours"]'); await expect(page.locator('#view')).toContainText('2 小時 30 分'); await expect(page.locator('#view')).not.toContainText('2.5');
  });

  test('leave time shows days, hours and minutes without decimals (half an hour is 30 分)', async ({ page }) => {
    await page.goto(M);
    expect(await page.evaluate(() => [0, 0.5, 2.5, 4, 8, 8.5, 10, 10.5, 16, 40, -2.5].map(fmtDH))).toEqual(['0小時', '30分', '2小時30分', '4小時', '1天', '1天30分', '1天2小時', '1天2小時30分', '2天', '5天', '-2小時30分']);
    await page.click('#tabs button[data-tab="leave"]'); await page.fill('#lvH', '2'); await page.fill('#lvM', '32'); await expect(page.locator('#lvCalc')).toContainText('2小時32分'); await page.fill('#lvM', '0'); await page.fill('#lvH', '10'); await expect(page.locator('#lvCalc')).toContainText('1天2小時');
  });

  test('leave form takes hours + minutes: 2 小時 32 分 is saved and listed, bad minutes and zero time are refused', async ({ page }) => {
    await page.goto(M); await page.click('#tabs button[data-tab="leave"]');
    await expect(page.locator('#lvM')).toBeVisible();
    await page.fill('#lvFrom', '2026-10-20'); await page.fill('#lvTo', '2026-10-20'); await page.fill('#lvWhy', '回診');
    await page.fill('#lvH', '2'); await page.fill('#lvM', '60'); await page.click('#lvForm .btn'); await expect(page.locator('#lvErr')).toContainText('0–59');
    await page.fill('#lvM', '30.5'); await page.click('#lvForm .btn'); await expect(page.locator('#lvErr')).toContainText('整數');
    await page.fill('#lvH', '0'); await page.fill('#lvM', '0'); await page.click('#lvForm .btn'); await expect(page.locator('#lvErr')).toContainText('請填時數');
    await page.fill('#lvH', '8'); await page.fill('#lvM', '1'); await page.click('#lvForm .btn'); await expect(page.locator('#lvErr')).toContainText('上班時數');   // 8 小時 1 分 > 一天
    await page.fill('#lvH', '2'); await page.fill('#lvM', '32'); await page.click('#lvForm .btn');
    await expect(page.locator('.toast')).toContainText('請假已送出');
    await expect(page.locator('#view')).toContainText('2小時32分'); await expect(page.locator('#view')).not.toContainText('2.5');
    expect(await page.evaluate(() => Math.round(S.leave[S.leave.length - 1].hours * 60))).toBe(152);
    await page.fill('#lvFrom', '2026-10-20'); await page.fill('#lvTo', '2026-10-20'); await page.fill('#lvWhy', '第二張');
    await page.fill('#lvH', '5'); await page.fill('#lvM', '29'); await page.click('#lvForm .btn'); await expect(page.locator('#lvErr')).toContainText('已經有假單');   // 152 + 329 = 481 分 > 480
    await page.fill('#lvM', '28'); await page.click('#lvForm .btn'); await expect(page.locator('.toast')).toContainText('請假已送出');                   // 剛好 480
  });
});
