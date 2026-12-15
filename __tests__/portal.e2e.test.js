/**
 * End-to-end UI tests for the 誠馨日照 operations portal (ltc-portal.html).
 *
 * The page is a single-file prototype with in-memory data and a fixed demo
 * date of 2026-09-08. Built roles: admin (H005, HQ), hr (H003, HQ),
 * manager (A001, director of O1 竹北日照中心) and employee (A004, care
 * attendant at O1, self-service 私人秘書 only).
 */

const fs = require('fs');
const http = require('http');
const path = require('path');
const { test, expect } = require('@playwright/test');

const PORTAL = 'file://' + path.resolve(__dirname, '../ltc-portal.html') + '?demoDate=2026-09-08';

/* ---------- helpers ---------- */
async function openPortal(page) {
  await page.goto(PORTAL);
  await expect(page.locator('.brand')).toBeVisible();   // 手機上篩選列收起，所以不等身分下拉
}
async function setRole(page, role) {
  await page.selectOption('#roleSel', role);
  await expect(page.locator('#roleSel')).toHaveValue(role);
}
async function go(page, mod, tab) {
  await page.click(`[data-mod="${mod}"]`);
  if (tab) {
    /* 「更多頁面」預設收起；要去的分頁不在畫面上時先展開 */
    if (!(await page.locator(`[data-tab="${tab}"]`).count()) && (await page.locator('#moreToggle').count())) await page.click('#moreToggle');
    await page.click(`[data-tab="${tab}"]`);
  }
}
const empRows = page => page.locator('#view tbody tr[data-emp]');
const editPerms = async page => { await page.click('[data-perm-edit]'); };   // 權限對照表平常唯讀，按右上角「編輯」才能改
const requestRow = (page, id) =>
  page.locator('#view tbody tr').filter({ has: page.locator('td.mono', { hasText: new RegExp(`^${id}$`) }) });
const drawer = page => page.locator('aside.drawer');

/* ================================================================ */
test.describe('Shell & role switching', () => {
  test.beforeEach(async ({ page }) => { await openPortal(page); });

  test('loads with brand and admin as default role', async ({ page }) => {
    await expect(page.locator('.brand')).toContainText('誠馨日照');
    await expect(page.locator('#roleSel')).toHaveValue('admin');
  });

  test('role selector offers only the built roles', async ({ page }) => {
    const values = await page.locator('#roleSel option').evaluateAll(os => os.map(o => o.value));
    expect(values).toEqual(['admin', 'hr', 'manager', 'employee', 'boss', 'training', 'accountant', 'daydir', 'daysw',
      'homelead', 'homesup', 'cmlead', 'cm', 'driver', 'hca']);   // 4 original + 11 from the title matrix columns
  });

  test('switching role updates the persona chip', async ({ page }) => {
    const chip = page.locator('.pagehead .chip.acc');
    await setRole(page, 'hr');
    await expect(chip).toContainText('人資');
    await setRole(page, 'manager');
    await expect(chip).toContainText('管理者');
    await setRole(page, 'daydir');
    await expect(chip).toContainText('日照主管');
  });

  test('the top bar stays on a single line on desktop widths, in both languages', async ({ page }) => {
    for (const w of [1920, 1440, 1280, 1100]) {
      await page.setViewportSize({ width: w, height: 800 });
      for (const lang of ['zh', 'en']) {
        await page.click(`[data-lang="${lang}"]`);
        for (const role of ['admin', 'hr', 'manager', 'employee']) {
          await setRole(page, role);
          const r = await page.evaluate(() => {
            const u = document.querySelector('.utility'), kids = [...u.children].filter(k => k.getBoundingClientRect().width > 0);
            const mids = kids.map(k => { const b = k.getBoundingClientRect(); return b.top + b.height / 2; });
            return { h: u.getBoundingClientRect().height, spread: Math.max(...mids) - Math.min(...mids), over: u.scrollWidth > u.clientWidth + 1 };
          });
          expect(r.h, `${w} ${lang} ${role} height`).toBeLessThan(64);
          expect(r.spread, `${w} ${lang} ${role} rows`).toBeLessThan(10);
          expect(r.over, `${w} ${lang} ${role} overflow`).toBe(false);
        }
      }
    }
    await page.click('[data-lang="zh"]');
  });

  test('HR module exposes its tabs and opens on the to-do page', async ({ page }) => {
    await go(page, 'hr');
    for (const t of ['todo', 'emp', 'mylog', 'att', 'leave']) {
      await expect(page.locator(`[data-tab="${t}"]`)).toBeVisible();
    }
    await expect(page.locator('[data-tab="todo"]')).toHaveAttribute('aria-selected', 'true');
  });
});

/* ================================================================ */
test.describe('Data scope', () => {
  test.beforeEach(async ({ page }) => { await openPortal(page); });

  test('admin and hr see all 30 employees', async ({ page }) => {
    await go(page, 'hr', 'emp');
    await expect(empRows(page)).toHaveCount(30);
    await setRole(page, 'hr');
    await expect(empRows(page)).toHaveCount(30);
  });

  test('manager sees only O1 staff and the office filter is locked', async ({ page }) => {
    await setRole(page, 'daydir');
    await go(page, 'hr', 'emp');
    await expect(empRows(page)).toHaveCount(10);   // 誠馨: day care, home care and community center staff
    const ids = await empRows(page).evaluateAll(rs => rs.map(r => r.dataset.emp));
    expect(ids.every(id => id.startsWith('A'))).toBe(true);
    await expect(page.locator('#view tbody')).not.toContainText('誠芯');
    await expect(page.locator('#offSel')).toBeDisabled();
    await expect(page.locator('#view .note.q')).toContainText('隱藏了 20 位');
  });

  test('assumption toggle opens the manager to every facility', async ({ page }) => {
    await setRole(page, 'manager');
    await go(page, 'hr', 'emp');
    await page.click('#assumeBtn');
    await expect(page.locator('#assumeBtn')).toHaveAttribute('aria-pressed', 'true');
    await expect(empRows(page)).toHaveCount(30);
    await expect(page.locator('#offSel')).toBeEnabled();
  });

  test('office filter narrows admin to one facility', async ({ page }) => {
    await go(page, 'hr', 'emp');
    await page.selectOption('#offSel', 'O2');
    await expect(empRows(page)).toHaveCount(9);
  });

  test('manager attendance and leave views are limited to O1', async ({ page }) => {
    await setRole(page, 'daydir');
    await go(page, 'hr', 'att');
    await expect(page.locator('#view')).toContainText('誠馨');
    await expect(page.locator('#view')).not.toContainText('誠芯');

    await page.click('[data-tab="leave"]');
    await expect(requestRow(page, 'L241')).toHaveCount(1);   // A003, O1
    await expect(requestRow(page, 'L245')).toHaveCount(0);   // B003, O2
    await expect(requestRow(page, 'L234')).toHaveCount(0);   // H005, HQ
  });
});

/* ================================================================ */
test.describe('Settings & permission matrix', () => {
  test.beforeEach(async ({ page }) => { await openPortal(page); });

  test('settings is in the nav for admin only', async ({ page }) => {
    await expect(page.locator('[data-mod="set"]')).toBeVisible();
    for (const r of ['hr', 'manager', 'employee']) {
      await setRole(page, r);
      await expect(page.locator('[data-mod="set"]')).toHaveCount(0);
    }
  });

  test('switching away from admin while on settings returns to 原型說明', async ({ page }) => {
    await go(page, 'set');
    await setRole(page, 'hr');
    await expect(page.locator('[data-mod="arch"]')).toHaveAttribute('aria-current', 'true');
  });

  test('admin sees the full matrix, read-only until Edit is pressed (one merged tab)', async ({ page }) => {
    await go(page, 'perm', 'matrix');
    await expect(page.locator('[data-tab="titles"]')).toHaveCount(0);     // 10/20：「職稱對照」併入「權限對照表」
    await expect(page.locator('.permtable thead tr:first-child th')).toHaveCount(16);   // capability column + 15 roles
    await expect(page.locator('table.titlematrix thead tr:first-child th')).toHaveCount(16);
    await expect(page.locator('[data-perm]')).toHaveCount(0);            // 平常唯讀
    await expect(page.locator('[data-tcell]')).toHaveCount(0);
    await editPerms(page);
    await expect(page.locator('[data-perm]')).toHaveCount(180);          // 11 editable capabilities × 15 roles
    await expect(page.locator('[data-tcell]')).toHaveCount(465);         // 31 items × 15 columns
    await expect(page.locator('[data-perm="admin|perms"]')).toBeDisabled();
    await expect(page.locator('[data-perm="admin|mgmt"]')).toBeDisabled();
    await expect(page.locator('[data-perm="employee|mgmt"]')).toHaveAttribute('aria-pressed', 'false');
  });

  test('manager can edit the permission matrix too (20 Oct: manager and system administrator)', async ({ page }) => {
    await setRole(page, 'manager');
    await go(page, 'perm', 'matrix');
    await expect(page.locator('.permtable thead tr:first-child th')).toHaveCount(16);
    await expect(page.locator('[data-perm]')).toHaveCount(0);
    await editPerms(page);
    await expect(page.locator('[data-perm]')).toHaveCount(180);
    await page.click('[data-perm-cancel]');
    await expect(page.locator('[data-perm]')).toHaveCount(0);
  });
  for (const r of ['hr']) {
    test(`${r} sees only their own column, read-only, and still gets open questions`, async ({ page }) => {
      await setRole(page, r);
      await go(page, 'perm', 'matrix');
      await expect(page.locator('.permtable thead tr:first-child th')).toHaveCount(2);
      await expect(page.locator('[data-perm]')).toHaveCount(0);
      await expect(page.locator('[data-perm-edit]')).toHaveCount(0);
      await expect(page.locator('#view')).toContainText('只有管理者與系統管理員可以編輯');
      await expect(page.locator('[data-tab="open"]')).toHaveCount(0);   // 預設收在「更多頁面」
      await page.click('#moreToggle');
      await expect(page.locator('[data-tab="open"]')).toBeVisible();
    });
  }

  test('a change made by admin takes effect for that role and can be restored', async ({ page }) => {
    await go(page, 'perm', 'matrix');
    await editPerms(page);
    await page.click('[data-perm="manager|salary"]');                  // 管理者預設可看薪資（10/20）；關掉看看
    await page.click('[data-perm-save]');
    await expect(page.locator('#view')).toContainText('權限異動紀錄');

    await setRole(page, 'manager');
    await go(page, 'hr', 'emp');
    await expect(page.locator('#view tbody')).not.toContainText('NT$');

    await setRole(page, 'admin');
    await go(page, 'perm', 'matrix');
    await page.click('[data-permreset]');
    await expect(page.locator('[data-perm="manager|salary"]')).toHaveCount(0);
    await setRole(page, 'manager');
    await go(page, 'hr', 'emp');
    await expect(empRows(page).first()).toContainText('NT$');
  });
});

/* ================================================================ */
test.describe('Employee role & 私人秘書 (My Desk)', () => {
  test.beforeEach(async ({ page }) => { await openPortal(page); });
  const openForm = async (page, id) => { await page.click('[data-tab="forms"]'); await page.click(`[data-dform="${id}"]`); };
  const rowOf = (page, id) => page.locator('#view tr', { hasText: id });

  test('employee lands on 私人秘書 and sees only self-service modules', async ({ page }) => {
    await setRole(page, 'employee');
    await expect(page.locator('[data-mod="desk"]')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('[data-tab="home"]')).toHaveAttribute('aria-selected', 'true');
    const mods = await page.locator('[data-mod]').evaluateAll(n => n.map(x => x.dataset.mod));
    expect(mods).toEqual(['desk', 'ann', 'perm', 'fin']);   // 職稱對照 Excel：照服員 開放私人秘書、公告欄、內部通訊錄（在權限與範圍）、線上申請
    await expect(page.locator('#assumeBtn')).toHaveCount(0);
    await expect(page.locator('.pagehead .chip.acc')).toContainText('照服員');
  });

  test('page access follows the title matrix Excel and updates when the admin edits a cell', async ({ page }) => {
    const mods = async () => page.locator('[data-mod]').evaluateAll(n => n.map(x => x.dataset.mod));
    // admin (系統管理員): everything, payroll is view-only (confirmed 21 Oct)
    expect(await mods()).toEqual(['arch', 'desk', 'ann', 'hr', 'perm', 'doc', 'fin', 'svc', 'pay', 'rpt', 'set']);
    // HR (人資主管): no case-system pages, no system settings, payroll yes
    await setRole(page, 'hr');
    await expect(page.locator('[data-mod="pay"]')).toBeVisible();
    await expect(page.locator('[data-mod="set"]')).toHaveCount(0);
    await go(page, 'svc');
    await expect(page.locator('[data-tab="case"]')).toHaveCount(0);
    await page.click('#moreToggle');
    await expect(page.locator('[data-tab="assess"]')).toBeVisible();
    // manager (管理者): payroll is view-only in the Excel, so the module is there; no system settings
    await setRole(page, 'manager');
    await expect(page.locator('[data-mod="pay"]')).toBeVisible();
    await expect(page.locator('[data-mod="set"]')).toHaveCount(0);
    // the admin switches a cell off and the employee loses that tab
    await setRole(page, 'admin');
    await go(page, 'perm', 'matrix');
    const tm = page.locator('table.titlematrix');
    const idx = await tm.locator('thead th').evaluateAll(ths => ths.findIndex(h => h.textContent.includes('一般員工：照服員')));
    const row = tm.locator('tbody tr', { hasText: '私人秘書 › 課程' }).first();
    await editPerms(page);
    await row.locator('td').nth(idx).locator('button').click();     // 可 → 不可
    await page.click('[data-perm-save]');
    await setRole(page, 'employee');
    await expect(page.locator('[data-tab="course"]')).toHaveCount(0);
    await expect(page.locator('[data-tab="home"]')).toBeVisible();
    // the admin cannot lock themselves out of the matrix
    await setRole(page, 'admin');
    await go(page, 'perm', 'matrix');
    const adminIdx = await tm.locator('thead th').evaluateAll(ths => ths.findIndex(h => h.textContent.includes('系統管理員')));
    await editPerms(page);
    await tm.locator('tbody tr', { hasText: '權限與範圍 › 權限對照表' }).first().locator('td').nth(adminIdx).locator('button').click();
    await expect(page.locator('[data-mod="perm"]')).toBeVisible();
  });

  test('every title column in the matrix has a role to switch to, and its pages follow the Excel', async ({ page }) => {
    const expected = await page.evaluate(() => Object.keys(ROLE_COL).map(r => {
      const col = ROLE_COL[r];
      const mods = MODULES.filter(m => m.tabs.length ? m.tabs.filter(t => !t.virtual).some(t => ['可', '可檢視', '可編輯'].includes(titleCell(permItems().find(i => i.key === m.id + ':' + t.id), col)))
        : ['可', '可檢視', '可編輯'].includes(titleCell(permItems().find(i => i.key === m.id), col))).map(m => m.id);
      return { r, mods };
    }));
    expect(expected).toHaveLength(15);
    for (const { r, mods } of expected) {
      await setRole(page, r);
      const shown = await page.locator('[data-mod]').evaluateAll(n => n.map(x => x.dataset.mod));
      const want = r === 'admin' ? [...new Set([...mods, 'perm'])] : mods;
      expect(shown.sort(), r).toEqual(want.sort());
    }
    // the Excel columns without a role before this change
    await setRole(page, 'boss');
    await expect(page.locator('.pagehead .chip.acc')).toContainText('老闆');
    await expect(page.locator('[data-mod="set"]')).toHaveCount(0);        // 系統設定：老闆不可
    await expect(page.locator('[data-mod="pay"]')).toBeVisible();          // 薪資計算：可檢視
    await go(page, 'pay', 'ver');
    await expect(page.locator('#view')).toContainText('只有「可檢視」');
    await expect(page.locator('[data-savever]')).toHaveCount(0);           // not on this tab; the run tab holds the button
    await page.click('[data-tab="run"]');
    await expect(page.locator('[data-savever]')).toBeDisabled();
    await setRole(page, 'hr');
    await go(page, 'pay', 'run');
    await expect(page.locator('[data-savever]')).toBeEnabled();
    // borrowed demo persons show the role's own title
    await setRole(page, 'homelead');
    await expect(page.locator('.pagehead .chip.acc')).toContainText('居服主管');
    await setRole(page, 'cmlead');
    await expect(page.locator('.pagehead .chip.acc')).toContainText('A個管主管');
    // sub-category employees land on 私人秘書 and see only their own data
    await setRole(page, 'driver');
    await expect(page.locator('[data-mod="desk"]')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#assumeBtn')).toHaveCount(0);
  });

  test('home calendar shows each day’s status and punch times', async ({ page }) => {
    await setRole(page, 'employee');
    const day = d => page.locator(`[data-dday="2026-09-${d}"]`);
    await expect(day('07')).toContainText('正常');
    await expect(day('07')).toContainText(/\d\d:\d\d/);
    await expect(day('06')).toContainText('例假日');
    await expect(day('08')).toContainText('尚未打卡');
    await expect(day('25')).toContainText('中秋節');
    await expect(day('09')).toContainText('審核中');          // L242 sick leave is pending
  });

  test('an employee has nothing to sign and tracks their own open forms', async ({ page }) => {
    await setRole(page, 'employee');
    await expect(page.locator('section.card', { hasText: '未簽核表單' })).toContainText('太好了！您目前沒有待處理事項');
    const track = page.locator('section.card', { hasText: '追蹤表單' });
    await expect(track.locator('tr', { hasText: 'L242' })).toBeVisible();
    await expect(track.locator('tr', { hasText: 'OT31' })).toBeVisible();
  });

  test('withdrawing a pending leave closes it', async ({ page }) => {
    await setRole(page, 'employee');
    await page.click('[data-withdraw="L242"]');
    await openForm(page, 'track');
    await expect(rowOf(page, 'L242')).toContainText('已抽單');
    await expect(page.locator('[data-withdraw="L242"]')).toHaveCount(0);
  });

  test('clicking a calendar day prefills the leave form for that day', async ({ page }) => {
    await setRole(page, 'employee');
    await page.click('[data-dday="2026-09-04"]');
    await page.click('[data-dleave="2026-09-04"]');
    await expect(page.locator('[data-dform="leave"]')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#leaveForm input[name="from"]')).toHaveValue('2026-09-04');
    await expect(page.locator('#leaveForm input[name="to"]')).toHaveValue('2026-09-04');
  });

  test('an off-site form goes through director approval and HR countersign', async ({ page }) => {
    await setRole(page, 'employee');
    await page.locator('.qforms [data-goform="trip"]').click();
    await page.fill('#tripForm input[name="place"]', '竹北市 個案住家');
    await page.fill('#tripForm textarea[name="reason"]', '新個案評估');
    await page.click('#tripForm button[type="submit"]');
    await expect(rowOf(page, 'F14')).toContainText('待主管簽核');

    await setRole(page, 'manager');
    await openForm(page, 'sign');
    await rowOf(page, 'F14').locator('[data-act="approve"]').click();
    await expect(rowOf(page, 'F14')).toHaveCount(0);          // now with HR, not this director

    await setRole(page, 'hr');
    await go(page, 'hr', 'leave');
    await requestRow(page, 'F14').locator('[data-act="final"]').click();
    await expect(requestRow(page, 'F14')).toContainText('已核准');
  });

  test('cancelling approved leave marks it cancelled once HR countersigns', async ({ page }) => {
    await setRole(page, 'employee');
    await openForm(page, 'cancel');
    await page.selectOption('#cancelForm select[name="ref"]', 'L236');
    await page.fill('#cancelForm textarea[name="reason"]', '當天改為正常上班');
    await page.click('#cancelForm button[type="submit"]');
    await expect(rowOf(page, 'F14')).toContainText('銷假單');

    await setRole(page, 'manager');
    await go(page, 'hr', 'leave');
    await requestRow(page, 'F14').locator('[data-act="approve"]').click();
    await setRole(page, 'hr');
    await go(page, 'hr', 'leave');
    await requestRow(page, 'F14').locator('[data-act="final"]').click();
    await expect(requestRow(page, 'L236')).toContainText('已銷假');
  });

  test('certificate requests skip the director and go straight to HR', async ({ page }) => {
    await setRole(page, 'employee');
    await openForm(page, 'cert');
    await page.fill('#docForm input[name="purpose"]', '申辦房屋貸款');
    await page.click('#docForm button[type="submit"]');
    await expect(rowOf(page, 'F14')).toContainText('待人資複核');

    await setRole(page, 'manager');
    await openForm(page, 'sign');
    await expect(rowOf(page, 'F14')).toHaveCount(0);
    await setRole(page, 'hr');
    await openForm(page, 'sign');
    await expect(rowOf(page, 'F14').locator('[data-act="final"]')).toBeVisible();
  });

  test('payslip shows the employee’s own paid months without employer cost', async ({ page }) => {
    await setRole(page, 'employee');
    await page.click('[data-tab="query"]');
    await page.click('[data-dq="slip"]');
    const months = await page.locator('#slipMonth option').evaluateAll(o => o.map(x => x.value));
    expect(months).toEqual(['2026-06', '2026-07', '2026-08']);
    const net = await page.evaluate(() => calcPay('A004', '2026-08').net);
    await expect(page.locator('#view')).toContainText('NT$' + net.toLocaleString('en-US'));
    await expect(page.locator('#view')).not.toContainText('雇主');
  });

  test('only approvers get the 部屬資料 look-ups', async ({ page }) => {
    await setRole(page, 'employee');
    await page.click('[data-tab="query"]');
    await expect(page.locator('[data-dq="subatt"]')).toHaveCount(0);
    await setRole(page, 'daydir');
    await page.click('[data-tab="query"]');
    await page.click('[data-dq="subatt"]');
    await expect(page.locator('#view tbody tr')).toHaveCount(6);   // day care staff reporting to the 誠馨 supervisor
  });

  test('who-is-out shows only colleagues’ names', async ({ page }) => {
    await setRole(page, 'employee');
    await page.click('[data-pday="2026-09-18"]');                  // A007 family-care leave (L243)
    const name = await page.evaluate(() => empName('A007'));
    const box = page.locator('.peerbox', { hasText: '部門同事' });
    await expect(box).toContainText(name);
    for (const hidden of ['家庭照顧假', '照服員', '審核中', '請假 ·', '公出']) await expect(box).not.toContainText(hidden);
  });

  test('batch missed punches files one correction per ticked day', async ({ page }) => {
    await setRole(page, 'daydir');
    await page.click('[data-mod="desk"]');
    await openForm(page, 'fix');
    const n = await page.locator('#batchFix input[name="pick"]').count();
    expect(n).toBeGreaterThan(0);
    const before = await page.evaluate(() => PUNCH_FIX.length);
    await page.click('#batchFix button[type="submit"]');
    expect(await page.evaluate(() => PUNCH_FIX.length)).toBe(before + n);
    await expect(page.locator('[data-dform="track"]')).toHaveAttribute('aria-current', 'true');
  });
});

/* ================================================================ */
test.describe('Salary visibility', () => {
  test.beforeEach(async ({ page }) => {
    await openPortal(page);
    await go(page, 'hr', 'emp');
  });

  test('hr sees monthly pay', async ({ page }) => {
    await setRole(page, 'hr');
    const pay = page.locator('tr[data-emp="A003"] td').last();
    await expect(pay).toHaveText('NT$58,000');
    await expect(page.locator('#view tbody .lock')).toHaveCount(0);
  });

  for (const role of ['admin', 'daydir']) {
    test(`${role} sees the lock instead of pay`, async ({ page }) => {
      await setRole(page, role);
      const pay = page.locator('tr[data-emp="A003"] td').last();
      await expect(pay.locator('.lock')).toContainText('僅人資可見');
      await expect(page.locator('#view tbody')).not.toContainText('NT$');
    });
  }
});

/* ================================================================ */
test.describe('Leave approval flow', () => {
  test.beforeEach(async ({ page }) => { await openPortal(page); });

  test('pending → countersign → approved', async ({ page }) => {
    await setRole(page, 'manager');
    await go(page, 'hr', 'leave');
    let row = requestRow(page, 'L241');
    await expect(row).toContainText('待主管簽核');

    await row.locator('[data-act="approve"]').click();
    row = requestRow(page, 'L241');
    await expect(row).toContainText('待人資複核');
    await expect(row.locator('.lock')).toContainText('待人資處理');
    await expect(row.locator('[data-act]')).toHaveCount(0);

    await setRole(page, 'hr');
    row = requestRow(page, 'L241');
    await expect(row).toContainText('待人資複核');
    await row.locator('[data-act="final"]').click();
    row = requestRow(page, 'L241');
    await expect(row).toContainText('已核准');
    await expect(row.locator('[data-act]')).toHaveCount(0);
  });

  test('reject ends the request', async ({ page }) => {
    await setRole(page, 'manager');
    await go(page, 'hr', 'leave');
    await requestRow(page, 'L242').locator('[data-act="reject"]').click();
    await expect(requestRow(page, 'L242')).toContainText('已駁回');
  });

  test('admin has no approval rights', async ({ page }) => {
    await go(page, 'hr', 'leave');
    const row = requestRow(page, 'L241');
    await expect(row.locator('.lock')).toContainText('無簽核權限');
    await expect(row.locator('[data-act]')).toHaveCount(0);
  });

  test('an approver cannot sign their own request', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'hr', 'mylog');
    await page.click('[data-mytab="leave"]');
    await page.click('[data-quick="am"]');
    await page.fill('#leaveForm textarea[name="reason"]', 'e2e');
    await page.click('#leaveForm button[type="submit"]');
    await go(page, 'hr', 'leave');                          // 送出後會跳到「表單追蹤」，再回人資頁看簽核
    const row = requestRow(page, 'L249');
    await expect(row.locator('.lock')).toContainText('本人申請');
    await expect(row.locator('[data-act]')).toHaveCount(0);
  });
});

/* ================================================================ */
test.describe('My Hours', () => {
  test('clock in and out records the day and worked hours', async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 8, 8, 8, 0));
    await openPortal(page);
    await go(page, 'hr', 'mylog');

    const inBtn = page.locator('[data-punch="in"]'), outBtn = page.locator('[data-punch="out"]');
    await expect(inBtn).toBeEnabled();
    await expect(outBtn).toBeDisabled();

    await inBtn.click();
    await expect(inBtn).toBeDisabled();
    await expect(outBtn).toBeEnabled();
    const today = page.locator('#view tbody tr').filter({ hasText: '2026-09-08' });
    // columns: date, shift, in, out, hours
    await expect(today.locator('td').nth(1)).toContainText('白班');
    await expect(today.locator('td').nth(2)).toHaveText('08:00');

    await page.clock.setFixedTime(new Date(2026, 8, 8, 17, 30));
    await outBtn.click();
    await expect(today.locator('td').nth(3)).toHaveText('17:30');
    // 08:00–17:30 minus the 1 h lunch break
    await expect(today.locator('td').nth(4)).toHaveText('8小時30分');
    await expect(page.locator('.clockface')).toContainText('8小時30分');
  });

  test('worked hours are to the minute: 08:07–17:30 is 8小時23分 (not 8.4), in the day row, the clock face and the month card', async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 8, 8, 8, 7));
    await openPortal(page);
    await go(page, 'hr', 'mylog');
    await page.locator('[data-punch="in"]').click();
    await page.clock.setFixedTime(new Date(2026, 8, 8, 17, 30));
    await page.locator('[data-punch="out"]').click();
    const today = page.locator('#view tbody tr').filter({ hasText: '2026-09-08' });
    await expect(today.locator('td').nth(4)).toHaveText('8小時23分');
    await expect(page.locator('.clockface')).toContainText('8小時23分');
    await expect(page.locator('.tile', { hasText: '本月出勤工時' }).locator('.v')).toContainText('分');
    await expect(page.locator('#view')).not.toContainText('8.4');
    const r = await page.evaluate(() => ({ a: workedHours('08:07', '17:30') * 60, b: workedHours('09:00', '09:01') * 60, c: [0, 0.75, 8.3833, 40.5].map(fmtHM) }));
    expect([Math.round(r.a), Math.round(r.b)]).toEqual([503, 1]);                       // 563 分 − 午休 60 分
    expect(r.c).toEqual(['0小時', '45分', '8小時23分', '40小時30分']);
    // 桌面的「個人出勤」頁：出勤工時卡片與每日列也用小時＋分鐘，請假卡片用天＋小時＋分鐘
    const dq = await page.evaluate(() => { const h = document.createElement('div'); h.innerHTML = dqAtt(); return { tiles: [...h.querySelectorAll('.tile')].map(t => t.textContent.replace(/\s+/g, '')), cells: [...h.querySelectorAll('td.num')].map(t => t.textContent.trim()) }; });
    expect(dq.tiles.find(t => t.startsWith('出勤工時'))).toMatch(/^出勤工時\d+(小時)?(\d+分)?本月合計$/);
    expect(dq.tiles.join('|')).not.toMatch(/\d\.\d/);
    expect(dq.tiles.find(t => t.startsWith('請假'))).toMatch(/^請假(\d+天)?(\d+小時)?(\d+分)?已核准$|^請假0小時已核准$/);   // 單位要寫出來，不能只剩數字
    expect(dq.cells.join('|')).not.toMatch(/\d\.\d/);
  });

  test('clocking in and out in the same minute counts 0 h, not 24', async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 8, 8, 9, 15));
    await openPortal(page);
    await go(page, 'hr', 'mylog');
    await page.click('[data-punch="in"]');
    await page.click('[data-punch="out"]');
    const today = page.locator('#view tbody tr').filter({ hasText: '2026-09-08' });
    await expect(today.locator('td').nth(3)).toHaveText('09:15');
    await expect(today.locator('td').nth(4)).toHaveText('—');
  });

  test('half-day leave computes 4 h and is filed as pending', async ({ page }) => {
    await openPortal(page);
    await go(page, 'hr', 'mylog');
    await page.click('[data-mytab="leave"]');
    const calc = page.locator('#leaveCalc');
    await expect(calc).toHaveText('1天');                 // default: full day（天數＋小時合併，不用小數天）

    await page.click('[data-quick="am"]');
    await expect(page.locator('#leaveForm [name="fromT"]')).toHaveValue('08:00');
    await expect(page.locator('#leaveForm [name="toT"]')).toHaveValue('12:00');
    await expect(calc).toHaveText('4小時');

    await page.click('[data-quick="pm"]');
    await expect(page.locator('#leaveForm [name="fromT"]')).toHaveValue('13:00');
    await expect(calc).toHaveText('4小時');

    await page.fill('#leaveForm textarea[name="reason"]', '下午看診');
    await page.click('#leaveForm button[type="submit"]');
    await expect(page.locator('[data-dform="track"]')).toHaveAttribute('aria-current', 'true');   // 送出後跳到表單追蹤
    const row = requestRow(page, 'L249');
    await expect(row.locator('td.num')).toHaveText('4小時');
    await expect(row).toContainText('待主管簽核');
  });

  test('rotating staff can request leave for evening shifts; there is no overnight shift', async ({ page }) => {
    await openPortal(page);
    // No built role works rotating shifts, so point admin's persona at nurse B003 (O2). A role's permission column now follows its persona's title, so keep admin on its own column.
    await page.evaluate(() => { ROLES.admin.persona = 'B003'; ROLE_COL_FIXED.admin = 'it'; render(); });
    await go(page, 'hr', 'mylog');
    await page.click('[data-mytab="leave"]');
    const f = page.locator('#leaveForm'), calc = page.locator('#leaveCalc');
    const slots = await page.locator('#leaveSlots option').evaluateAll(os => os.map(o => o.value));
    expect(slots[0]).toBe('00:00');
    expect(slots[slots.length - 1]).toBe('24:00');

    // 2026-08-27 would have been an overnight shift; with no overnight shift it is a day shift
    await f.locator('[name=from]').fill('2026-08-27');
    await expect(page.locator('#leaveShift')).toContainText('白班');
    await page.click('[data-quick="full"]');
    await expect(f.locator('[name=fromT]')).toHaveValue('08:00');
    await expect(f.locator('[name=toT]')).toHaveValue('17:00');
    await expect(calc).toHaveText('1天');
    await page.click('[data-quick="am"]');
    await expect(f.locator('[name=toT]')).toHaveValue('12:00');
    await expect(calc).toHaveText('4小時');

    // 2026-08-21 is an evening shift (16:00–24:00)
    await f.locator('[name=from]').fill('2026-08-21');
    await expect(page.locator('#leaveShift')).toContainText('小夜');
    await page.click('[data-quick="pm"]');
    await expect(f.locator('[name=fromT]')).toHaveValue('20:00');
    await expect(f.locator('[name=toT]')).toHaveValue('24:00');
    await expect(calc).toHaveText('4小時');

    await f.locator('textarea[name="reason"]').fill('夜班後半請假');
    await page.click('#leaveForm button[type="submit"]');
    const row = requestRow(page, 'L249');
    await expect(row).toContainText('2026-08-21 20:00 → 24:00');
    await expect(row.locator('td.num')).toHaveText('4小時');
  });

  test('overtime is to the minute: 18:00–20:32 is 2小時32分 in the form, the month counter, the request list and the report; the time boxes accept single minutes', async ({ page }) => {
    await openPortal(page);
    await go(page, 'hr', 'mylog');
    await page.click('[data-mytab="ot"]');
    expect(await page.locator('#otForm input[name="start"]').getAttribute('step')).toBe('60');
    await page.fill('#otForm input[name="start"]', '18:00'); await page.fill('#otForm input[name="end"]', '20:32');
    await expect(page.locator('#otCalc')).toHaveText('2小時32分');
    await page.fill('#otForm textarea[name="reason"]', '分鐘測試');
    await page.click('#otForm button[type="submit"]');
    await expect(page.locator('.toast')).toContainText('2小時32分');
    const row = requestRow(page, 'OT33');
    await expect(row.locator('td.num')).toHaveText('2小時32分');
    await expect(row).not.toContainText('2.5');
    const r = await page.evaluate(() => ({ f: [0, 0.5, 2, 2.5333, 11.9833, 12].map(fmtHM), seconds: Math.round(spanHours('18:00', '20:32') * 60) }));
    expect(r.f).toEqual(['0小時', '30分', '2小時', '2小時32分', '11小時59分', '12小時']);
    expect(r.seconds).toBe(152);
  });

  test('overtime hours compute, including across midnight', async ({ page }) => {
    await openPortal(page);
    await go(page, 'hr', 'mylog');
    await page.click('[data-mytab="ot"]');
    const calc = page.locator('#otCalc');
    await expect(calc).toHaveText('2小時');             // default 17:00–19:00

    await page.fill('#otForm input[name="end"]', '20:30');
    await expect(calc).toHaveText('3小時30分');
    await page.fill('#otForm input[name="end"]', '20:32'); await expect(calc).toHaveText('3小時32分');   // 精確到分鐘，不進位到半小時
    await page.fill('#otForm input[name="end"]', '17:45'); await expect(calc).toHaveText('45分');
    await page.fill('#otForm input[name="end"]', '20:30');

    await page.fill('#otForm input[name="start"]', '22:00');
    await page.fill('#otForm input[name="end"]', '02:00');
    await expect(calc).toHaveText('4小時');

    await page.fill('#otForm textarea[name="reason"]', '夜間支援');
    await page.click('#otForm button[type="submit"]');
    const row = requestRow(page, 'OT33');
    await expect(row.locator('td.num')).toHaveText('4小時');          // 加班以小時＋分鐘顯示（12/11）
    await expect(page.locator('[data-dform="track"]')).toHaveAttribute('aria-current', 'true');   // 送出後跳到表單追蹤
    await go(page, 'hr', 'mylog');
    await page.click('[data-mytab="clock"]');
    await expect(page.locator('.tile').filter({ hasText: '本月加班' }).locator('.v')).toHaveText('4小時');
  });

  test('balance tab reflects entitlement, used and pending hours', async ({ page }) => {
    await openPortal(page);                              // admin = H005, hired 2021-08-01
    await go(page, 'hr', 'mylog');
    await page.click('[data-mytab="balance"]');
    const rows = page.locator('#view table').first().locator('tbody tr');
    await expect(rows).toHaveCount(19);                  // 27 Oct: 104 leave list (the 2 designated-staff types are hidden)

    const cells = rows.filter({ hasText: '特休' }).locator('td');
    await expect(cells.nth(1)).toHaveText('15天');       // 120 h
    await expect(cells.nth(2)).toHaveText('4小時');      // L234 approved
    await expect(cells.nth(4)).toHaveText('14天4小時');  // 116 h

    const comp = rows.filter({ hasText: '補休' });
    await expect(comp.locator('td').nth(1)).toContainText('4小時');  // OT22 approved as comp time

    // a pending half day is held against the balance
    await page.click('[data-mytab="leave"]');
    await page.click('[data-quick="am"]');
    await page.fill('#leaveForm textarea[name="reason"]', 'e2e');
    await page.click('#leaveForm button[type="submit"]');
    await go(page, 'hr', 'mylog');                       // 送出後跳到表單追蹤，再回來看餘額
    await page.click('[data-mytab="balance"]');
    await expect(cells.nth(3)).toHaveText('4小時');
    await expect(cells.nth(4)).toHaveText('14天');       // 112 h
  });
});

/* ================================================================ */
test.describe('Insurance: the website and the backend engine give the same figures', () => {
  test('insCalc, insLab, insToolDays and insToolCalc equal server/insurance-engine over a grid of cases', async ({ page }) => {
    const E = require('../server/insurance-engine');
    await openPortal(page);
    const months = ['2026-02', '2026-10', '2027-02'], grades = [11100, 29500, 30300, 36300, 45800, 99999], deps = [0, 1, 3], selfs = [0, 3, 6];
    const cases = []; for (const m of months) for (const g of grades) for (const d of deps) for (const sp of selfs) cases.push({ m, g, d, sp });
    const front = await page.evaluate(cs => { state.insOcc = { O1: { industry: 0.002, commute: 0.0005 } };
      return cs.map(c => { const r = insCalc(c.m, { labor: c.g, health: c.g, pension: c.g, dep: c.d, selfPct: c.sp, unitId: 'O1' }); return { lab: [r.lab.ee, r.lab.er], hel: [r.hel.ee, r.hel.er, r.hel.dep], pen: [r.pen.ee, r.pen.er], occ: [r.occ.base, r.occ.er], ee: r.ee, er: r.er }; }); }, cases);
    cases.forEach((c, i) => { const r = E.calc(c.m, { labor: c.g, health: c.g, pension: c.g, dep: c.d, selfPct: c.sp, occ: { industry: 0.002, commute: 0.0005 } });
      expect({ c, v: { lab: [r.lab.ee, r.lab.er], hel: [r.hel.ee, r.hel.er, r.hel.dep], pen: [r.pen.ee, r.pen.er], occ: [r.occ.base, r.occ.er], ee: r.ee, er: r.er } }).toEqual({ c, v: front[i] }); });
    // 日數與勞保分項進位
    const dayCases = []; for (const m of ['2026-01', '2026-02', '2026-10']) for (const st of ['', m + '-01', m + '-10', m + '-28', m + '-30']) for (const en of ['', m + '-10', m + '-28', m + '-30', m + '-31']) if (!(st && en && en < st)) dayCases.push([m, st.replace(/-3[01]$/, st.endsWith('-31') ? '-31' : '-30'), en]);
    const fd = await page.evaluate(cs => cs.map(c => [insToolDays(...c), [1500, 11100, 30300, 45800].map(g => { const x = insLab(c[0], g, insToolDays(...c)); return [x.ee, x.er]; })]), dayCases);
    dayCases.forEach((c, i) => { const n = E.days(...c); expect({ c, v: [n, [1500, 11100, 30300, 45800].map(g => { const x = E.lab(c[0], g, n); return [x.ee, x.er]; })] }).toEqual({ c, v: fd[i] }); });
    // 整個試算（各種健保算法）
    const est = []; for (const hm of ['rule', 'full', 'prorate', 'none']) for (const [st, en] of [['', ''], ['2026-10-10', ''], ['', '2026-10-18'], ['', '2026-10-31'], ['2026-10-05', '2026-10-18'], ['', '2026-02-28']]) est.push({ from: en === '2026-02-28' ? '2026-02' : '2026-09', to: en === '2026-02-28' ? '2026-02' : '2026-11', start: st, end: en, labor: 30300, health: 36300, pension: 29500, dep: 2, selfPct: 5, hmode: hm });
    const fe = await page.evaluate(es => es.map(e => { const r = insToolCalc(e); return { errs: r.errs.length, rows: r.rows.map(x => [x.month, x.days, x.lab.ee, x.lab.er, x.hel.ee, x.hel.er, x.pen.ee, x.pen.er, x.ee, x.er]), tot: r.tot && [r.tot.ee, r.tot.er, r.tot.days] }; }), est);
    est.forEach((e, i) => { const r = E.estimate(e); expect({ e, v: { errs: r.errs.length, rows: r.rows.map(x => [x.month, x.days, x.lab.ee, x.lab.er, x.hel.ee, x.hel.er, x.pen.ee, x.pen.er, x.ee, x.er]), tot: r.tot && [r.tot.ee, r.tot.er, r.tot.days] } }).toEqual({ e, v: fe[i] }); });
    expect(cases.length + dayCases.length + est.length).toBeGreaterThan(200);
  });
});

/* ================================================================ */
test.describe('Payslip PDF draft (print / save as PDF)', () => {
  const hook = page => page.evaluate(() => { window.__prints = []; window.print = () => { const a = document.getElementById('printArea'), vis = e => e && getComputedStyle(e).display !== 'none';
    window.__prints.push({ html: a ? a.innerHTML : '', text: a ? a.innerText : '', cls: document.body.className, title: document.title, areaShown: vis(a), appShown: vis(document.getElementById('app')) }); }; });

  test('HR: the drawer prints one employee-facing A4 payslip; only the slip is shown in print media; the page is restored afterwards', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'run'); await page.selectOption('#payMonth', '2026-08');
    await hook(page); await page.emulateMedia({ media: 'print' });
    await page.click('[data-payemp="B003"]'); await page.click('[data-slippdf="B003:2026-08"]');
    const r = await page.evaluate(() => window.__prints);
    expect(r).toHaveLength(1); const x = r[0];
    expect(x.cls).toContain('printing-slip'); expect(x.title).toBe('薪資單_B003_2026-08'); expect(x.areaShown).toBe(true); expect(x.appShown).toBe(false);   // 列印時只看到薪資單
    for (const w of ['薪資單 2026-08', '草稿', '員工編號', 'B003', '小夜班津貼', '應發金額', '實發金額', '發薪日']) expect(x.text).toContain(w);
    for (const w of ['公司人事成本', '雇主負擔']) expect(x.text).not.toContain(w);                                  // 員工版不列雇主成本
    const net = await page.evaluate(() => calcPay('B003', '2026-08').net); expect(x.text).toContain('NT$' + net.toLocaleString('en-US'));
    expect(await page.evaluate(() => document.body.className.includes('printing-slip'))).toBe(true);   // 列印對話框還沒關：還在列印狀態
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    expect(await page.evaluate(() => [document.body.className.includes('printing-slip'), document.getElementById('printArea').innerHTML, document.title.startsWith('薪資單_')])).toEqual([false, '', false]);   // 列印完還原
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('printArea')).display)).toBe('none');
  });

  test('an employee prints their own payslip, with the account number masked and cash staff marked', async ({ page }) => {
    await openPortal(page); await go(page, 'desk', 'query'); await page.evaluate(() => { state.deskQ = 'slip'; render(); }); await hook(page);
    const btn = page.locator('[data-slippdf]').first(); await expect(btn).toBeVisible(); await btn.click();
    const x = (await page.evaluate(() => window.__prints))[0];
    expect(x.text).toContain('薪資單'); expect(x.text).not.toMatch(/\d{8,}/);                                      // 沒有完整帳號或長串數字
    const cash = await page.evaluate(() => { const id = CASH_PAY[0]; return payslipDocHTML(id, paidMonths()[0]); }); expect(cash).toContain('現金發放');
    const bank = await page.evaluate(() => payslipDocHTML('B003', '2026-08')); expect(bank).toMatch(/銀行轉帳 [•*]+\d{4}/);
  });
});

/* ================================================================ */
test.describe('Payroll night-shift allowance', () => {
  test.beforeEach(async ({ page }) => { await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'run'); });

  test('rotating nurse is paid per evening shift and OT base includes it', async ({ page }) => {
    // B003 in 2026-08: 5 evening shifts (no overnight shift), 3.5 h approved weekday overtime
    await page.selectOption('#payMonth', '2026-08');
    await page.click('[data-payemp="B003"]');
    const d = drawer(page);
    await expect(d.locator('tr', { hasText: '小夜班津貼' })).toContainText('5 班 × 200');
    await expect(d.locator('tr', { hasText: '小夜班津貼' })).toContainText('NT$1,000');
    await expect(d.locator('tr', { hasText: '大夜班津貼' })).toHaveCount(0);
    // (58,500 + 1,000) ÷ 240 = 247.92 → 2 h × 4/3 = 661
    await expect(d.locator('tr', { hasText: '平日加班（前 2 小時）' })).toContainText('247.92');
    await expect(d.locator('tr', { hasText: '平日加班（前 2 小時）' })).toContainText('NT$661');
  });

  test('no overnight shifts are rostered while the center has none', async ({ page }) => {
    const nights = await page.evaluate(() => STAFF.reduce((a, s) => a + ['2026-06', '2026-07', '2026-08', '2026-09']
      .reduce((b, m) => b + attendance(s.id, +m.slice(0, 4), +m.slice(5)).filter(x => x.shift === 'night').length, 0), 0));
    expect(nights).toBe(0);
    await go(page, 'pay', 'calc');
    await expect(page.locator('#calcForm [name=night]')).toHaveAttribute('type', 'hidden');
    await expect(page.locator('#calcForm')).not.toContainText('大夜班次');
  });

  test('day-shift staff get no allowance', async ({ page }) => {
    await page.click('[data-payemp="H003"]');
    const d = drawer(page);
    await expect(d.locator('tr', { hasText: '底薪' }).first()).toBeVisible();
    await expect(d.locator('tr', { hasText: '小夜班津貼' })).toHaveCount(0);
    await expect(d.locator('tr', { hasText: '大夜班津貼' })).toHaveCount(0);
  });

  test('calculator adds allowance per shift and can exclude it from the OT base', async ({ page }) => {
    await go(page, 'pay', 'calc');
    await page.selectOption('#calcForm [name=empId]', { value: '' });
    const f = page.locator('#calcForm');
    await f.locator('[name=monthly]').fill('48000');
    await f.locator('[name=wd1]').fill('2');
    await f.locator('[name=eve]').fill('4');
    await f.locator('[name=eve]').dispatchEvent('input');
    const out = page.locator('#calcOut');
    await expect(out.locator('tr', { hasText: '小夜班津貼' })).toContainText('NT$800');
    // (48,000 + 800) ÷ 240 = 203.33 → 2 h × 4/3 = 542
    await expect(out.locator('tr', { hasText: '平日加班（前 2 小時）' })).toContainText('NT$542');
    await page.selectOption('#calcForm [name=nightInBase]', 'false');
    // 48,000 ÷ 240 = 200 → 2 h × 4/3 = 533
    await expect(out.locator('tr', { hasText: '平日加班（前 2 小時）' })).toContainText('NT$533');
  });

  test('calculator includes a part-timer\'s allowance in their OT rate', async ({ page }) => {
    await go(page, 'pay', 'calc');
    await page.selectOption('#calcForm [name=empId]', { value: '' });
    const f = page.locator('#calcForm');
    await page.selectOption('#calcForm [name=part]', 'true');
    await f.locator('[name=hourly]').fill('200');
    await f.locator('[name=regH]').fill('160');
    await f.locator('[name=wd1]').fill('2');
    await f.locator('[name=eve]').fill('4');
    await f.locator('[name=eve]').dispatchEvent('input');
    const out = page.locator('#calcOut');
    await expect(out.locator('tr', { hasText: '小夜班津貼' })).toContainText('NT$800');
    // (160 h × 200 + 800) ÷ 160 h = 205 → 2 h × 4/3 = 547
    await expect(out.locator('tr', { hasText: '平日加班（前 2 小時）' })).toContainText('NT$547');
  });

  test('leave is counted against the evening or overnight shift worked that day', async ({ page }) => {
    await page.evaluate(() => { NIGHT_SHIFT = true; });   // overnight support stays ready for when one opens
    const r = await page.evaluate(() => ({
      // B003 works overnight (00:00–08:00) on 2026-08-27 and evening (16:00–24:00) on 2026-08-21
      nightShift: leaveHours('2026-08-27', '00:00', '2026-08-27', '08:00', 'B003'),
      nightFullDay: leaveHours('2026-08-27', '08:00', '2026-08-27', '17:00', 'B003'),
      evePartial: leaveHours('2026-08-21', '13:00', '2026-08-21', '17:00', 'B003'),
      dayStaff: leaveHours('2026-08-27', '13:00', '2026-08-27', '17:00', 'H003'),
    }));
    expect(r).toEqual({ nightShift: 8, nightFullDay: 8, evePartial: 1, dayStaff: 4 });
  });

  test('partial leave on an overnight shift keeps the allowance', async ({ page }) => {
    await page.evaluate(() => { NIGHT_SHIFT = true; });
    const r = await page.evaluate(() => {
      // 4 h off at the end of B003's 2026-08-27 overnight shift
      LEAVE.push(mkLeave('L900', 'B003', 'personal', '2026-08-27', '04:00', '2026-08-27', '08:00', '2026-08-26', 'approved', { zh: '', en: '' }));
      const day = attendance('B003', 2026, 8).find(x => x.d === 27);
      const inp = payInputs('B003', '2026-08');
      // L238 is 08:00–12:00 on B006's 2026-08-21 overnight shift, outside the hours worked
      const e2206 = payInputs('B006', '2026-08');
      return { shift: day.shift, lvH: day.lvH, nights: inp.shiftDates.night, e2206Nights: e2206.shiftDates.night };
    });
    expect(r.shift).toBe('night');
    expect(r.lvH).toBe(4);
    expect(r.nights).toContain(27);
    expect(r.e2206Nights).toContain(21);
  });
});

/* ================================================================ */
test.describe('Grounded content (9/20 meeting minutes, deck, v2.0 spec)', () => {
  const BARE = 'file://' + path.resolve(__dirname, '../ltc-portal.html');

  test('without a demoDate the demo date is 2026-10-07 and holidays are days off', async ({ page }) => {
    await page.goto(BARE);
    await go(page, 'set');                                                          // 展示日期不再放在左下角，改看系統設定的「示範資料的今天」
    await expect(page.locator('#view')).toContainText('2026-10-07');
    await setRole(page, 'employee');
    await expect(page.locator('[data-dday="2026-10-07"]')).toHaveCount(1);          // the home calendar opens on the demo month
    const status = await page.evaluate(() => [25, 28].map(d => attendance('A004', 2026, 9)[d - 1].status));
    expect(status).toEqual(['off', 'off']);                                       // 中秋節、孔子誕辰紀念日
    expect(await page.evaluate(() => [HOLIDAYS['2026-09-25'], HOLIDAYS['2026-09-28']])).toEqual(['中秋節', '孔子誕辰紀念日']);
  });

  test('payroll, attendance and reports open on the month of the demo date', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(BARE);
    await setRole(page, 'hr');
    await go(page, 'pay', 'run');
    await expect(page.locator('#payMonth')).toHaveValue('2026-10');
    await expect(page.locator('tr[data-payemp]').first()).toBeVisible();
    await go(page, 'pay', 'calc');
    await expect(page.locator('#calcForm')).toBeVisible();
    await go(page, 'pay', 'ver');
    await go(page, 'hr', 'att');
    await expect(page.locator('#attMon')).toHaveValue('2026-10');
    await go(page, 'rpt');
    await expect(page.locator('#reportMonth')).toHaveValue('2026-10');
    expect(errors).toEqual([]);
    // with an explicit earlier demo date the defaults follow it
    await page.goto(PORTAL);
    await setRole(page, 'hr');
    await go(page, 'pay', 'run');
    await expect(page.locator('#payMonth')).toHaveValue('2026-09');
  });

  test('three companies in greater Hsinchu, with the current company labelled', async ({ page }) => {
    await openPortal(page);
    const opts = await page.locator('#offSel option').evaluateAll(os => os.map(o => o.textContent));
    for (const c of ['誠馨', '誠芯', '牛津']) expect(opts.some(o => o.includes(c))).toBe(true);
    await expect(page.locator('.pagehead .chip.warn')).toContainText('全部公司');
    await page.selectOption('#offSel', 'O3');
    await expect(page.locator('.pagehead .chip.warn')).toContainText('牛津');
    await setRole(page, 'daydir');
    await expect(page.locator('.pagehead .chip.warn')).toContainText('誠馨');
    await setRole(page, 'manager');
    await expect(page.locator('.pagehead .chip.warn')).toContainText('全部公司');   // the manager works across units
  });

  test('no page shows the removed, unsourced content', async ({ page }) => {
    await openPortal(page);
    const banned = ['竹北日照中心', '竹東日照中心', '康禾', '營運長', '執行長', '評鑑準備', '流感疫苗', '仁仁', '7 個', '住民', '人保'];
    // 「院長」只出現在 9/30 會議紀錄的原文引用（會議紀錄頁與角色頁），其他頁面不應出現
    const mayQuote = (m, tab) => (m === 'doc' && tab === 'meeting') || (m === 'arch' && tab === 'roles');
    for (const role of ['admin', 'hr', 'manager', 'employee']) {
      await setRole(page, role);
      const mods = await page.locator('[data-mod]').evaluateAll(n => n.map(x => x.dataset.mod));
      for (const m of mods) {
        await page.click(`[data-mod="${m}"]`);
        const tabs = await page.locator('[data-tab]').evaluateAll(n => n.map(x => x.dataset.tab));
        for (const tab of tabs.length ? tabs : [null]) {
          if (tab) await page.click(`[data-tab="${tab}"]`);
          const text = (await page.locator('#app').innerText()).replace(/原住民/g, '');   // 「原住民族文化」是繼續教育積分的正式類別名稱
          for (const w of banned) expect(text, `${role} ${m}:${tab} shows ${w}`).not.toContain(w);
          if (!mayQuote(m, tab)) expect(text, `${role} ${m}:${tab} shows 院長`).not.toContain('院長');
        }
      }
    }
  });

  test('meeting minutes, existing-system links and the revenue-share pay system', async ({ page }) => {
    await openPortal(page);
    await go(page, 'doc', 'meeting');
    await expect(page.locator('#view')).toContainText('入口網站建置第一次需求討論會議');
    await expect(page.locator('#view')).toContainText('拆帳制');
    await go(page, 'set');
    await expect(page.locator('#view a[href="https://pro.104.com.tw/"]')).toHaveCount(1);
    await expect(page.locator('#view')).toContainText('居服個案管理系統（仁寶）');
    await setRole(page, 'hr');
    await go(page, 'pay', 'calc');
    await page.selectOption('#calcForm [name=part]', 'split');
    await expect(page.locator('#calcOut')).toContainText('拆帳制請到「薪資計算 › 拆帳制」頁籤');
  });

  test('a manager fills in a mid-year review from the team reviews page', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'daydir');
    await page.click('[data-mod="desk"]');
    await page.click('[data-tab="query"]');
    await page.click('[data-dq="subperf"]');
    const tile = page.locator('.tile', { hasText: '期中考核' });
    await expect(tile).toContainText('0 / 6');
    await page.locator('[data-perfemp="A003"]').click();
    const form = page.locator('form[data-add="perf"]');
    await expect(form).toBeVisible();
    await form.locator('select[name="period"]').selectOption({ index: 0 });
    await form.locator('input[name="score"]').fill('88');
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('aside.drawer .drawer-b')).toContainText('期中考核（上半年）');
    await page.click('aside.drawer button.x');
    await expect(tile).toContainText('1 / 6');
    await expect(page.locator('#view tr', { hasText: 'A003' })).toContainText('已完成');
  });

  test('a walkthrough switches role and page and highlights each step', async ({ page }) => {
    await page.goto(PORTAL + '&tour=leave');
    await expect(page.locator('.coach')).toContainText('員工：請假');
    await expect(page.locator('#roleSel')).toHaveValue('employee');
    await expect(page.locator('#leaveForm.tour-hl')).toHaveCount(1);
    const n = await page.evaluate(() => TOURS.find(t => t.id === 'leave').steps.length);
    for (let i = 1; i < n; i++) {
      await page.click('[data-tourstep="1"]');
      await expect(page.locator('.tour-hl')).toHaveCount(1);
    }
    await page.click('[data-tourstep="1"]');
    await expect(page.locator('.coach')).toHaveCount(0);
  });

  test('every walkthrough step finds what it points at', async ({ page }) => {
    await openPortal(page);
    const tours = await page.evaluate(() => TOURS.map(t => ({ id: t.id, n: t.steps.length })));
    for (const t of tours) {
      await page.click('#tourBtn');
      await page.click(`[data-tourgo="${t.id}"]`);
      for (let i = 0; i < t.n; i++) {
        await expect(page.locator('.tour-hl'), `${t.id} step ${i + 1}`).toHaveCount(1);
        await page.click('[data-tourstep="1"]');
      }
    }
  });

  test('the user guide has the pre-MVP checklist and the follow-up message', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    const sec = page.locator('#confirm');
    await expect(sec.locator('h2')).toContainText('MVP 定案前待同事補齊');
    await expect(sec.locator('tbody tr')).toHaveCount(6);
    await expect(sec).toContainText('繼續教育積分（私人秘書 › 課程）：確認積分規則');
    await expect(sec).toContainText('組織圖 10/13 版與 10/20 的 V3');
    await expect(page.locator('.toc a[href="guide-archive.html"]')).toBeVisible();   // 舊更新已移到歷史紀錄頁
    await expect(page.locator('#new1014')).toHaveCount(0);
    await expect(page.locator('#basics')).toContainText('日照主管');
    await expect(sec).toContainText('可以直接傳給同事的訊息');
    await expect(sec).toContainText('最影響進度的三件事');
    await expect(sec.locator('.note.warn li')).toHaveCount(3);
    await expect(page.locator('#ce')).toContainText('匯入範本怎麼用');
    await expect(page.locator('#ce')).toContainText('一列一門課');
    await expect(sec).toContainText('下次會議（11/4 週三 11:00）前想請你幫忙');
    const msg = (await sec.locator('.note').last().innerText()).length;
    expect(msg).toBeLessThan(400);                                   // the message stays short
    await expect(page.locator('.toc a[href="#confirm"]')).toBeVisible();
  });

  test('the user guide links only to walkthroughs that exist', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    await expect(page.locator('h1')).toContainText('使用指南');
    const ids = await page.locator('a[href*="tour="]').evaluateAll(as => as.map(a => new URL(a.href).searchParams.get('tour')));
    expect(ids.length).toBeGreaterThan(5);
    await page.goto(PORTAL);
    const known = await page.evaluate(() => TOURS.map(t => t.id));
    for (const id of ids) expect(known).toContain(id);
  });
});

/* ================================================================ */
test.describe('Updates from the 9/30 meeting', () => {
  test.beforeEach(async ({ page }) => { await openPortal(page); });

  test('the minutes page holds the 9/30 notes, the next meeting and the follow-ups', async ({ page }) => {
    await go(page, 'doc', 'meeting');
    const v = page.locator('#view');
    await expect(v).toContainText('9/30 會議');
    await expect(v).toContainText('在職狀態三種：在職、留職停薪、離職');
    await expect(v).toContainText('可支撐未來 2,000 名員工');
    await expect(v).toContainText('10/7（三）11:30');
    await expect(v).toContainText('仁寶');            // 9/20 name
    await expect(v).not.toContainText('人保');        // the system is always called 仁寶
    await expect(v).toContainText('用字更正');
    await expect(v).toContainText('入口網站建置第一次需求討論會議');
    const ev = await page.evaluate(() => EVENTS.some(e => e.d === '2026-10-07'));
    expect(ev).toBe(true);
  });

  test('decisions page lists the 9/30 decisions with where they are', async ({ page }) => {
    await go(page, 'arch', 'scope');
    const rows = page.locator('#view tbody tr', { hasText: '員工編號前綴' });
    await expect(rows.first()).toContainText('9/30');
    await expect(page.locator('#view')).toContainText('員工個別');
    await expect(page.locator('#view')).toContainText('報表匯出支援 CSV 或 Excel');
  });

  test('104 comparison tab compares item by item and flags job types', async ({ page }) => {
    await go(page, 'doc', 'cmp104');
    const v = page.locator('#view');
    await expect(v).toContainText('排班模組');
    await expect(v).toContainText('104 未啟用');
    await expect(v).toContainText('自訂表單');
    await expect(v).toContainText('總務');              // a 104 job type the prototype does not have
    await expect(v).toContainText('系統管理員、日照主管、司機');
    const counts = await page.locator('#view .tiles .v').allInnerTexts();
    expect(counts.map(Number).reduce((a, b) => a + b, 0)).toBeGreaterThan(30);
  });

  test('employment status: three kinds, shown in the table and counted', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'hr', 'emp');
    await expect(page.locator('tr[data-emp="B009"]')).toContainText('留職停薪');
    await expect(page.locator('tr[data-emp="C003"]')).toContainText('離職');
    await expect(page.locator('tr[data-emp="A004"]')).toContainText('在職');
    await expect(page.locator('#view .tile', { hasText: '在職' }).first()).toContainText('留職停薪 1 · 離職 1');
  });

  test('unpaid leave and resignation drop out of payroll from the effective month', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'pay', 'run');
    await page.selectOption('#payMonth', '2026-07');
    await expect(page.locator('tr[data-payemp="B009"]')).toHaveCount(1);
    await page.selectOption('#payMonth', '2026-08');
    await expect(page.locator('tr[data-payemp="B009"]')).toHaveCount(0);
    await expect(page.locator('tr[data-payemp="C003"]')).toHaveCount(1);
    await expect(page.locator('#view .note', { hasText: '不列入試算' })).toContainText('留職停薪');
    await page.selectOption('#payMonth', '2026-09');
    await expect(page.locator('tr[data-payemp="C003"]')).toHaveCount(0);
  });

  test('HR changes a status and the person leaves the roster', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'hr', 'emp');
    await page.click('tr[data-emp="A008"]');
    await expect(drawer(page)).toBeVisible();
    await page.click('aside.drawer details.addbox summary >> nth=0');
    const form = page.locator('aside.drawer form[data-add="status"]');
    await form.locator('select[name="status"]').selectOption('left');
    await form.locator('input[name="date"]').fill('2026-08-01');
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('aside.drawer .drawer-b')).toContainText('離職');
    await page.click('aside.drawer [data-sec="hist"]');
    await expect(page.locator('aside.drawer .drawer-b')).toContainText('2026-08-01');
    await page.click('aside.drawer button.x');
    await expect(page.locator('tr[data-emp="A008"]')).toContainText('離職');
    await go(page, 'pay', 'run');
    await page.selectOption('#payMonth', '2026-08');
    await expect(page.locator('tr[data-payemp="A008"]')).toHaveCount(0);
  });

  test('personnel file: two emergency contacts, license upload and training records', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'hr', 'emp');
    await page.click('tr[data-emp="A002"]');
    await page.click('aside.drawer [data-sec="basic"]');
    await expect(page.locator('aside.drawer .drawer-b')).toContainText('第二位緊急聯絡人');
    await page.click('aside.drawer [data-sec="qual"]');
    await expect(page.locator('aside.drawer .drawer-b')).toContainText('教育訓練記錄');
    await expect(page.locator('aside.drawer form[data-add="lic"] input[type="file"]')).toHaveCount(1);
    await expect(page.locator('aside.drawer form[data-add="train"]')).toHaveCount(1);
    await page.click('aside.drawer button.x');
    await page.click('tr[data-emp="A003"]');                     // odd number: no second contact
    await page.click('aside.drawer [data-sec="basic"]');
    await expect(page.locator('aside.drawer .drawer-b')).not.toContainText('第二位緊急聯絡人');
  });

  test('the first emergency contact is required when editing', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'hr', 'emp');
    await page.click('tr[data-emp="A003"]');
    await page.click('aside.drawer [data-sec="basic"]');
    await page.click('aside.drawer [data-edit="basic"]');
    await expect(page.locator('input[name="emerName"]')).toHaveAttribute('required', '');
    await expect(page.locator('input[name="emer2Name"]')).not.toHaveAttribute('required', '');
  });

  test('every report lists both the employee number and the Chinese name', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'rpt');
    for (const type of ['attendance', 'personnel', 'leave', 'financial']) {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`[data-export="${type}"]`)]);
      const head = fs.readFileSync(await dl.path(), 'utf8').replace(/^﻿/, '').split('\n')[0].split(',');
      expect(head, type).toContain('員工編號');
      expect(head, type).toContain('姓名');
    }
  });

  test('reports can be downloaded as a real Excel (.xlsx) file', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'rpt');
    await page.selectOption('#reportFmt', 'xlsx');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-export="attendance"]')]);
    expect(dl.suggestedFilename()).toBe('出勤統計報表_2026-09.xlsx');
    const buf = fs.readFileSync(await dl.path());
    expect(buf.subarray(0, 2).toString()).toBe('PK');                 // zip container
    const text = buf.toString('utf8');
    for (const part of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', '員工編號', 'A001']) expect(text).toContain(part);
    // the zip is well formed: end-of-central-directory record counts 5 entries
    const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    expect(eocd).toBeGreaterThan(0);
    expect(buf.readUInt16LE(eocd + 10)).toBe(5);
    // employee numbers stay text and counts stay numbers
    const sheet = text.slice(text.indexOf('<sheetData>'));
    expect(sheet).toMatch(/<c r="A2" t="inlineStr"><is><t[^>]*>H001<\/t>/);
    expect(sheet).toMatch(/<c r="F2"><v>100<\/v><\/c>/);
  });

  test('the HR walkthrough finds its targets', async ({ page }) => {
    await page.goto(PORTAL + '&tour=hr');
    await expect(page.locator('.coach')).toContainText('在職狀態');
    await expect(page.locator('#roleSel')).toHaveValue('hr');
    for (let i = 0; i < 2; i++) {
      await expect(page.locator('.tour-hl')).toHaveCount(1);
      await page.click('[data-tourstep="1"]');
    }
    await expect(page.locator('#reportFmt.tour-hl')).toHaveCount(1);
  });
});

/* ================================================================ */
test.describe('Updates from the 7 Oct meeting', () => {
  test.beforeEach(async ({ page }) => { await openPortal(page); });

  test('the minutes page holds the official minutes of the third meeting', async ({ page }) => {
    await go(page, 'doc', 'meeting');
    const v = page.locator('#view');
    await expect(v).toContainText('入口網站建置第三次需求討論會議');
    await expect(v).toContainText('10/7（三）10:00–11:40');
    await expect(v).toContainText('4 人（姓名略）');
    await expect(v).toContainText('該連結正式命名為「居服個案管理系統」');
    await expect(v).toContainText('可直接連接衛福部系統之重大優勢');
    await expect(v).toContainText('由仁寶系統下載 Excel 報表');
    await expect(v).toContainText('復職年資重算，員編重編之原則');
    await expect(v).toContainText('只差雲端儲存空間');
    await expect(v).toContainText('新增「自訂流程」功能');
    await expect(v).toContainText('確認職稱即可執行項目名稱');
    await expect(v).toContainText('10/14（三）10:00');
    await expect(v).toContainText('入口網站建置第一次需求討論會議');      // the first meeting is kept
    await expect(v).toContainText('9/30 會議');                          // so is the second
    await expect(v).not.toContainText('人保');
    // the attendees' names are not on the site
    for (const n of ['吳培滋', '黃千育', '莊啟聖', '劉思慧']) await expect(v).not.toContainText(n);
    const todo = await page.locator('section.card', { has: page.locator('h2', { hasText: '後續待辦事項（10/7 會議）' }) }).locator('tbody tr').count();
    expect(todo).toBe(5);
    expect(await page.evaluate(() => ANNOUNCEMENTS.some(a => a.id === 'A11'))).toBe(true);
    expect(await page.evaluate(() => EVENTS.filter(e => e.d === '2026-10-14').length)).toBe(1);
  });

  test('the minutes page holds the official minutes of the fourth meeting, with decisions and follow-ups', async ({ page }) => {
    await go(page, 'doc', 'meeting');
    const v = page.locator('#view');
    for (const x of ['入口網站建置第四次需求討論會議', '10/14（三）11:00–12:00', '雲端儲存容量規劃', '無須於初期一次購足所有容量', '正式版：提供管理及行政作業使用',
      '簡易版：提供一般員工查閱', '新增附件上傳機制', '日期區間的彈性選擇機制', '衛福部積分系統與入口網站串接', '內部通訊錄資料維護', '中文輸入法相容性確認',
      '仁寶 Excel 資料上傳入口網站之可行性', '新增 Q&A 互動功能', '10/21（三）10:00；地點待確認', '評估雲端儲存容量及加購方案', '確認並更新內部通訊錄資料']) await expect(v).toContainText(x);
    await expect(v).not.toContainText('人保');
    for (const n of ['吳培滋', '黃千育', '莊啟聖', '劉思慧', 'Mindy']) await expect(v).not.toContainText(n);
    const todo = await page.locator('section.card', { has: page.locator('h2', { hasText: '後續待辦事項（10/14 會議）' }) }).locator('tbody tr').count();
    expect(todo).toBe(6);
    // the 14 Oct decisions are tracked on the prototype page, and the follow-ups carry the new items
    const info = await page.evaluate(() => ({ dec: MEETING_DECISIONS.filter(d => d.src === '10/14').length, fu: FOLLOW_UPS.filter(f => /積分系統|內部通訊錄/.test(f.zh) && f.src === '10/14').length,
      ev: EVENTS.filter(e => e.d === '2026-10-21').length }));
    expect(info.dec).toBe(9);
    expect(info.fu).toBe(3);               // the two minutes items plus the 10/14 note about the directory
    expect(info.ev).toBe(1);
    await go(page, 'arch', 'scope');
    await expect(page.locator('#view')).toContainText('衛福部積分系統');
  });

  test('the recording summary is kept apart, with confirmed and pending wording', async ({ page }) => {
    await go(page, 'doc', 'meeting');
    const v = page.locator('#view');
    await expect(v).toContainText('同一場會議的錄音摘要');
    await expect(v).toContainText('用字已確認');
    await expect(v).toContainText('正確寫法是「意見反映」');
    await expect(v).toContainText('「製造」是「建立」的意思');
    await expect(v.locator('.note.q')).toHaveCount(0);                // nothing left to confirm
  });

  test('decisions and follow-ups carry the 7 Oct items', async ({ page }) => {
    await go(page, 'arch', 'scope');
    const rows = page.locator('#view tbody tr').filter({ has: page.locator('td.mono', { hasText: /^10\/7$/ }) });
    expect(await rows.count()).toBeGreaterThanOrEqual(20);          // 15 decisions + 8 follow-ups
    const v = page.locator('#view');
    await expect(v).toContainText('居服個案管理系統');
    await expect(v).toContainText('確認職稱即可執行項目名稱');
    await expect(v).toContainText('已併入 10/7 待辦 2');
    await expect(v).not.toContainText('人保');
  });

  test('wording is cohesive: the same terms everywhere', async ({ page }) => {
    // 需求端 (not 客戶), 暫定 (not placeholder in Chinese text), 居服個案管理系統 for the link, 仁寶 for the system
    for (const role of ['admin', 'hr', 'manager', 'employee']) {
      await setRole(page, role);
      const mods = await page.locator('[data-mod]').evaluateAll(n => n.map(x => x.dataset.mod));
      for (const m of mods) {
        await page.click(`[data-mod="${m}"]`);
        const tabs = await page.locator('[data-tab]').evaluateAll(n => n.map(x => x.dataset.tab));
        for (const tab of tabs.length ? tabs : [null]) {
          if (tab) await page.click(`[data-tab="${tab}"]`);
          const text = await page.locator('#app').innerText();
          for (const w of ['客戶', '最新會議', '最新一次', '一體式系統', 'Case-management']) {
            if (w === '一體式系統' && m === 'doc' && tab === 'meeting') continue;    // quoted as the recording's wording
            expect(text, `${role} ${m}:${tab} shows ${w}`).not.toContain(w);
          }
          expect(text, `${role} ${m}:${tab} has Chinese text with “placeholder”`).not.toMatch(/[\u4e00-\u9fff][^\n]{0,12}placeholder|placeholder[^\n]{0,12}[\u4e00-\u9fff]/);
        }
      }
    }
  });

  test('the link to 仁寶 is named 居服個案管理系統; data comes in by Excel later', async ({ page }) => {
    await go(page, 'svc', 'case');
    const v = page.locator('#view');
    await expect(page.locator('[data-tab="case"]')).toContainText('居服個案管理系統');
    await expect(v).toContainText('正式名稱是「居服個案管理系統」');
    await expect(v).toContainText('仁寶可以直接連接衛福部系統');
    await expect(v).toContainText('網址待 IT 提供');
    await expect(v).toContainText('在仁寶下載 Excel 報表');
    await expect(v).toContainText('Portal 彙總分析');
    await expect(v).toContainText('匯入仁寶服務記錄');
    await expect(v).not.toContainText('暫緩');
    await setRole(page, 'admin');
    await go(page, 'set');
    await expect(page.locator('#view')).toContainText('居服個案管理系統（仁寶）');
    await expect(page.locator('#view')).toContainText('仁寶可直接連接衛福部系統');
  });

  test('title matrix: loaded from the requester Excel, editable by the admin, Excel worksheet', async ({ page }) => {
    await go(page, 'arch', 'roles');
    await expect(page.locator('#view')).toContainText('職稱對照');
    await go(page, 'perm', 'matrix');
    const tm = page.locator('#view table.titlematrix');
    await expect(tm.locator('thead tr:first-child th')).toHaveCount(16);            // item column + 12 titles + 3 sub-categories
    await expect(page.locator('#view')).toContainText('已填 465 / 465');
    const row = name => tm.locator('tbody tr', { hasText: name }).first();
    const cellOf = async (rowName, title) => {
      const idx = await tm.locator('thead th').evaluateAll((ths, t) => ths.findIndex(h => h.textContent.includes(t)), title);
      return row(rowName).locator('td').nth(idx);
    };
    await expect(await cellOf('人事系統 › 員工資料', '人資主管')).toContainText('可');
    await expect(await cellOf('人事系統 › 員工資料', '會計')).toContainText('不可');
    await expect(await cellOf('私人秘書 › 首頁', '一般員工：司機')).toContainText('可');
    await expect(await cellOf('薪資計算 › 薪資試算', '人資主管')).toContainText('可編輯');
    await expect(await cellOf('薪資計算 › 薪資試算', '老闆')).toContainText('可檢視');
    await expect(await cellOf('系統設定', '系統管理員')).toContainText('可');
    await expect(await cellOf('人事系統 › 員工資料', '系統管理員')).toContainText('可檢視');   // 10/20：系統管理員可檢視所有內容，不可修改
    await expect(await cellOf('人事系統 › 員工資料', '管理者')).toContainText('可編輯');       // 管理者幾乎全部可修改
    await expect(await cellOf('公告欄 › 公告', '人資主管')).toContainText('可編輯');          // 人資：人事系統與公告欄可修改
    await expect(await cellOf('薪資計算 › 薪資試算', '管理者')).toContainText('可檢視');       // 管理者的薪資計算只能檢視
    // the admin presses Edit, then cycles a cell: 不可 → blank → 可 → 不可
    await editPerms(page);
    const cell = await cellOf('人事系統 › 員工資料', '會計');
    await cell.locator('button').click();
    await expect(await cellOf('人事系統 › 員工資料', '會計')).toContainText('—');
    await (await cellOf('人事系統 › 員工資料', '會計')).locator('button').click();
    await expect(await cellOf('人事系統 › 員工資料', '會計')).toContainText('可');
    // differences from the prototype's four roles are listed
    await expect(page.locator('#view')).toContainText('與目前原型權限的差異');
    // the Excel worksheet
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-titlexlsx]')]);
    expect(dl.suggestedFilename()).toBe('職稱權限對照表.xlsx');
    const buf = fs.readFileSync(await dl.path());
    expect(buf.subarray(0, 2).toString()).toBe('PK');
    const text = buf.toString('utf8');
    for (const t of ['職稱權限對照表（需求端提供）', '項目名稱', '居家服務督導', 'A個管主管', '日照社工/護理師', '人事系統 › 員工資料', '私人秘書 › 首頁', '一般員工：司機', '一般員工：居服員']) expect(text).toContain(t);
  });

  test('org chart tab shows the 13 Oct organisation structure: 4 entities, facilities, units and titles', async ({ page }) => {
    await go(page, 'ann', 'org');
    const v = page.locator('#view');
    await expect(v).toContainText('組織架構（需求端 10/13 提供）');
    for (const s of ['社團法人中華民國誠馨照顧協會', '誠馨健康股份有限公司', '誠芯樂活事業股份有限公司', '牛津樂活事業股份有限公司',
      '附設私立誠馨二館社區長照機構', '附設私立誠芯三館綜合長照機構', '社區整合型服務中心（北區Ａ單位）', '業務負責人（居服主管）', '業務負責人（日照主管）',
      'A個管', '日照社工', '居家服務督導', '照服員、司機', '跨單位主管', 'A個管主管', '政府的命名（Ａ單位個管師）',
      '動態調整', '簽核流程有部分與組織圖不一樣']) await expect(v).toContainText(s);
    await expect(page.locator('.orgf .orgbox.ent:not(.shared)')).toHaveCount(4);
    await expect(v).toContainText('正式全名版');
    await expect(page.locator('#view [data-node]')).toHaveCount(0);   // the clickable staff chart is the working view, in the other tab
    await go(page, 'perm', 'orgfn');
    await expect(page.locator('#view .orgcol')).toHaveCount(5);    // shared admin + 4 entities in the staff chart
    await expect(page.locator('#view')).toContainText('組織圖與通訊錄');
  });

  test('the admin creates a sub-category under a role category and it becomes a column', async ({ page }) => {
    await go(page, 'perm', 'matrix');
    await editPerms(page);
    const heads = page.locator('table.titlematrix thead tr:first-child th');
    await expect(heads).toHaveCount(16);
    await page.selectOption('#subAddForm select[name="parent"]', 'hr');
    await page.fill('#subAddForm input[name="name"]', '實習生');
    await page.click('#subAddForm button[type="submit"]');
    await expect(heads).toHaveCount(17);
    await expect(heads.last()).toContainText('人資：實習生');
    // its cells start blank and the admin can set them
    const idx = 16;
    const cell = page.locator('table.titlematrix tbody tr', { hasText: '人事系統 › 員工資料' }).first().locator('td').nth(idx);
    await expect(cell).toContainText('—');
    await cell.locator('button').click();
    await expect(page.locator('table.titlematrix tbody tr', { hasText: '人事系統 › 員工資料' }).first().locator('td').nth(idx)).toContainText('可');
    // it can be removed again
    await heads.last().locator('[data-subdel]').click();
    await expect(heads).toHaveCount(16);
  });

  test('the title matrix and sub-categories are read-only for HR', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'perm', 'matrix');
    await expect(page.locator('[data-tcell]')).toHaveCount(0);
    await expect(page.locator('[data-titlexlsx]')).toBeVisible();
    await expect(page.locator('[data-perm-edit]')).toHaveCount(0);
    await setRole(page, 'admin');
    await go(page, 'perm', 'matrix');
    await expect(page.locator('[data-subdel]')).toHaveCount(0);           // 沒按「編輯」就沒有刪除與建立
    await expect(page.locator('#subAddForm')).toHaveCount(0);
  });

  test('approval path follows the org chart and can be turned into a custom flow', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'fin', 'proc');
    await page.selectOption('#pathEmp', 'A004');
    const chain = page.locator('#pathChain');
    await expect(chain).toContainText('第 1 層');
    await expect(chain).toContainText('日照主管');
    await expect(chain).toContainText('第 2 層');
    await expect(chain).toContainText('管理者');
    await expect(chain).toContainText('第 3 層');
    await expect(chain).toContainText('老闆');
    await expect(page.locator('#view')).toContainText('金額大小可影響');
    // custom flow: remove the top level, add a different approver, then go back to the org chart
    await page.check('#pathCustom');
    await expect(page.locator('[data-pathdel]')).toHaveCount(3);
    await page.locator('[data-pathdel]').last().click();
    await expect(page.locator('#pathChain')).not.toContainText('第 3 層');
    await page.selectOption('#pathAdd', 'H004');
    await page.click('[data-pathadd]');
    await expect(page.locator('#pathChain')).toContainText('第 3 層');
    await expect(page.locator('#pathChain')).toContainText('會計');
    await page.click('[data-pathreset]');
    await expect(page.locator('#pathChain')).toContainText('老闆');
    await expect(page.locator('#pathCustom')).not.toBeChecked();
    await page.selectOption('#pathEmp', 'H001');
    await expect(page.locator('#pathChain')).toContainText('最上層');
  });

  test('only roles that approve can change a flow', async ({ page }) => {
    await go(page, 'fin', 'proc');                       // system admin: cannot approve
    await expect(page.locator('#pathCustom')).toBeDisabled();
    await expect(page.locator('#view')).toContainText('只有能簽核的身分');
  });

  test('rejoining after leaving is a new hire with a new number; the old number is not reused', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'hr', 'emp');
    await page.click('tr[data-emp="C003"]');            // 離職 since 2026-09-15, hired 2024-02-01
    await expect(drawer(page)).toContainText('2 年 7 個月');
    await page.click('aside.drawer details.addbox summary >> nth=0');
    const form = page.locator('aside.drawer form[data-add="status"]');
    await expect(form.locator('select[name="status"] option[value="active"]')).toHaveCount(0);   // cannot be set back to 在職
    await expect(drawer(page)).toContainText('回任要以新進人員重新建檔');
    await page.click('aside.drawer button.x');
    // the rejoin is entered as a new hire, with the old number noted for reference only
    await page.click('[data-newemp]');
    await page.selectOption('#neUnit', 'O3');
    await expect(page.locator('#neNo')).toHaveValue('J030001');
    await page.fill('#newEmpForm input[name="name"]', '回任示範');
    await page.fill('#newEmpForm input[name="prevNo"]', 'C003');
    await page.click('#newEmpForm button[type="submit"]');
    await expect(drawer(page)).toContainText('J030001');
    await expect(drawer(page)).toContainText('前員編 C003（不沿用）');
    await expect(drawer(page)).toContainText('0 年 0 個月');
  });
  test('add employee fills in the number automatically, per company', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'hr', 'emp');
    await page.click('[data-newemp]');
    await expect(drawer(page)).toBeVisible();
    await expect(page.locator('#neNo')).toHaveAttribute('readonly', '');
    await expect(page.locator('#neNo')).toHaveValue('J010001');     // opens on 誠馨協會（公司代號 J01）
    await page.selectOption('#neUnit', 'O2');
    await expect(page.locator('#neNo')).toHaveValue('O010001');     // 28 Oct rule: company code + 4-digit serial
    await page.selectOption('#neUnit', 'O3');
    await expect(page.locator('#neNo')).toHaveValue('J030001');
    await page.selectOption('#neUnit', 'O4');
    await expect(page.locator('#neNo')).toHaveValue('O040001');
    await page.selectOption('#neUnit', 'HQ');
    await expect(page.locator('#neNo')).toHaveValue('J020001');      // 28 Oct: shared administration uses J02
    await page.selectOption('#neUnit', 'O1');
    await expect(page.locator('#neNo')).toHaveValue('J010001');
    await page.fill('#newEmpForm input[name="name"]', '示範新人');
    await page.click('#newEmpForm button[type="submit"]');
    await expect(drawer(page)).toContainText('示範新人');
    await expect(drawer(page)).toContainText('J010001');
    await page.click('aside.drawer button.x');
    await expect(empRows(page)).toHaveCount(31);
    await expect(page.locator('tr[data-emp="J010001"]')).toHaveCount(1);
    // the next one gets the next number
    await page.click('[data-newemp]');
    await expect(page.locator('#neNo')).toHaveValue('J010002');
  });

  test('a new employee works in payroll, attendance and reports', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await setRole(page, 'hr');
    await go(page, 'hr', 'emp');
    await page.click('[data-newemp]');
    await page.selectOption('#neUnit', 'O2');
    await page.fill('#newEmpForm input[name="name"]', '示範新人');
    await page.click('#newEmpForm button[type="submit"]');
    await page.click('aside.drawer button.x');
    await go(page, 'pay', 'run');
    await expect(page.locator('tr[data-payemp="O010001"]')).toHaveCount(1);
    await go(page, 'hr', 'att');
    await go(page, 'rpt');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-export="personnel"]')]);
    expect(fs.readFileSync(await dl.path(), 'utf8')).toContain('O010001,示範新人');
    expect(errors).toEqual([]);
  });

  test('the employee-number rule is editable in settings and drives the next number', async ({ page }) => {
    await go(page, 'set');
    await expect(page.locator('#view')).toContainText('員工編號規則');
    const next = id => page.locator('#view tbody tr', { has: page.locator(`[data-numprefix="${id}"]`) }).locator('td.mono').last();
    await expect(next('O1')).toHaveText('J010001');                      // 公司代號 J01 + 4 碼流水號
    await page.fill('[data-numprefix="O1"]', 'q');
    await page.locator('[data-numprefix="O1"]').blur();
    await expect(next('O1')).toHaveText('Q0001');
    await page.click('[data-numreset]');
    await expect(next('O1')).toHaveText('J010001');
    await expect(page.locator('#view')).toContainText('新竹縣竹東鎮興農街119號');   // 公司代號對照表
  });

  test('system info says mobile clock-in works and only cloud storage is missing', async ({ page }) => {
    await go(page, 'doc', 'sysinfo');
    await expect(page.locator('#view')).toContainText('已可執行手機打卡');
    await expect(page.locator('#view')).toContainText('只差雲端儲存空間');
    await expect(page.locator('#view')).toContainText('API Token');
  });
});

/* ================================================================ */
test.describe('Cash pay for staff without a bank account', () => {
  test.beforeEach(async ({ page }) => { await openPortal(page); await setRole(page, 'hr'); });

  test('payroll run lists cash-paid staff with a receipt list to export', async ({ page }) => {
    await go(page, 'pay', 'run');
    await page.selectOption('#payMonth', '2026-08');
    await expect(page.locator('tr[data-payemp="A007"]')).toContainText('現金發放');
    await expect(page.locator('tr[data-payemp="A003"]')).toContainText('銀行轉帳');
    const nets = await page.evaluate(() => ['A007', 'B006'].map(id => calcPay(id, '2026-08').net));
    const total = 'NT$' + (nets[0] + nets[1]).toLocaleString('en-US');
    await expect(page.locator('.tile', { hasText: '現金發放' })).toContainText(total);
    const list = page.locator('#cashList');
    await expect(list.locator('tbody tr')).toHaveCount(3);          // 2 staff + total
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-cashxlsx]')]);
    expect(dl.suggestedFilename()).toBe('薪資發放簽收清冊_2026-08.xlsx');
    const buf = fs.readFileSync(await dl.path());
    expect(buf.subarray(0, 2).toString()).toBe('PK');
    const text = buf.toString('utf8');
    expect((text.match(/<sheet name="/g) || []).length).toBe(2);       // 每位員工一個工作頁
    for (const s of ['A007', 'B006', '領款人簽名']) expect(text).toContain(s);
  });

  test('payroll CSV has a pay-method column and no overnight column', async ({ page }) => {
    await go(page, 'pay', 'run');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-paycsv]')]);
    const lines = fs.readFileSync(await dl.path(), 'utf8').replace(/^﻿/, '').trim().split('\n');
    const head = lines[0].split(','), i = head.indexOf('發薪方式');
    expect(i).toBeGreaterThan(-1);
    expect(head).not.toContain('大夜班次');
    expect(lines.find(l => l.startsWith('A007,')).split(',')[i]).toBe('現金發放');
  });

  test('HR can switch an employee to cash in the personnel file', async ({ page }) => {
    await go(page, 'hr', 'emp');
    await page.click('tr[data-emp="A004"]');
    await page.click('[data-sec="basic"]');
    await page.click('[data-edit="basic"]');
    await page.selectOption('form[data-save="basic"] select[name="payMethod"]', 'cash');
    await page.click('form[data-save="basic"] button[type="submit"]');
    await expect(page.locator('aside.drawer .drawer-b')).toContainText('現金發放');
    await page.click('aside.drawer button.x');
    await go(page, 'pay', 'run');
    await expect(page.locator('#cashList')).toContainText('A004');
  });

  test('the employee’s payslip says how they are paid', async ({ page }) => {
    await setRole(page, 'employee');
    await page.click('[data-tab="query"]');
    await page.click('[data-dq="slip"]');
    await expect(page.locator('#view')).toContainText('匯入薪資帳戶');
    await page.evaluate(() => { empRecord('A004').basic.payMethod = 'cash'; render(); });
    await expect(page.locator('#view')).toContainText('現金發放：發薪日至人資領取並簽收');
  });
});

/* ================================================================ */
test.describe('Personnel file drawer', () => {
  const SECS = {
    sum: '出勤摘要', basic: '薪資帳戶', hist: '任職與薪資異動',
    ins: '勞保', qual: '證照與資格', perf: '績效考核紀錄'
  };
  async function openRecord(page, role, id) {
    await openPortal(page);
    await setRole(page, role);
    await go(page, 'hr', 'emp');
    await page.click(`tr[data-emp="${id}"]`);
    await expect(drawer(page)).toBeVisible();
  }
  async function openSec(page, sec) {
    await page.click(`[data-sec="${sec}"]`);
    await expect(page.locator(`[data-sec="${sec}"]`)).toHaveAttribute('aria-pressed', 'true');
  }
  const body = page => page.locator('aside.drawer .drawer-b');

  test('every section renders and the drawer closes', async ({ page }) => {
    await openRecord(page, 'hr', 'A003');
    await expect(page.locator('[data-sec]')).toHaveCount(6);
    for (const [sec, text] of Object.entries(SECS)) {
      await openSec(page, sec);
      await expect(body(page)).toContainText(text);
    }
    await page.click('aside.drawer button.x');
    await expect(drawer(page)).toHaveCount(0);
  });

  test('hr sees full ID, pay, bank account and insurance grades', async ({ page }) => {
    await openRecord(page, 'hr', 'A003');
    await expect(body(page)).toContainText('NT$58,000');
    const idNo = await page.evaluate(() => empRecord('A003').basic.idNo);
    await openSec(page, 'basic');
    await expect(body(page)).toContainText(idNo);
    await expect(body(page).locator('.lock')).toHaveCount(0);
    await openSec(page, 'hist');
    await expect(body(page)).toContainText('NT$');
    await openSec(page, 'ins');
    await expect(body(page)).toContainText('勞保投保薪資');
  });

  test('admin gets contact details but masked ID and locked pay', async ({ page }) => {
    await openRecord(page, 'admin', 'A003');
    await expect(body(page)).toContainText('僅人資可見');
    const { idNo, mobile } = await page.evaluate(() => empRecord('A003').basic);
    await openSec(page, 'basic');
    await expect(body(page)).not.toContainText(idNo);
    await expect(body(page)).toContainText('•'.repeat(idNo.length - 3) + idNo.slice(-3));
    await expect(body(page)).toContainText(mobile);
    await expect(body(page)).toContainText('薪資帳戶僅人資可見');
    await openSec(page, 'hist');
    await expect(body(page)).toContainText('•••');
    await expect(body(page)).not.toContainText('NT$');
    await openSec(page, 'ins');
    await expect(body(page)).toContainText('投保薪資與保費僅人資可見');
  });

  test('manager can see contact details and pay (20 Oct), but a day-care supervisor cannot', async ({ page }) => {
    await openRecord(page, 'manager', 'A003');
    const mob = await page.evaluate(() => empRecord('A003').basic.mobile);
    await openSec(page, 'basic');
    await expect(body(page)).toContainText(mob);
  });
  test('day-care supervisor cannot see contact details or pay', async ({ page }) => {
    await openRecord(page, 'daydir', 'A003');
    const { mobile } = await page.evaluate(() => empRecord('A003').basic);
    await openSec(page, 'basic');
    await expect(body(page)).not.toContainText(mobile);
    await expect(body(page).locator('.lock').first()).toContainText('受限');
    await expect(body(page)).toContainText('薪資帳戶僅人資可見');
  });

  test('manager opening an out-of-scope person gets no sections', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'daydir');
    await go(page, 'perm', 'orgfn');
    await page.click('[data-node="B001"]');              // 誠芯 day care supervisor (out of scope)
    await expect(page.locator('.contactcard')).toContainText('不在您目前的資料範圍內');   // 點人員先看聯絡卡；範圍外只看得到職位
    await expect(page.locator('.contactcard [data-contact-open]')).toHaveCount(0);
    await expect(page.locator('.contactcard a[href^="mailto:"]')).toHaveCount(0);
    await expect(page.locator('[data-sec]')).toHaveCount(0);
  });
});

/* ================================================================ */
test.describe('CSV exports', () => {
  const FILES = {
    attendance: ['出勤統計報表', '員工編號,姓名,職稱'],
    personnel: ['人事資料報表', '員工編號,姓名,職稱'],
    leave: ['差勤申請報表', '單號,類型,員工編號'],
    financial: ['財務報表', '員工編號,姓名,公司,部門,計薪方式,應發金額']
  };
  async function download(page, type) {
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.click(`[data-export="${type}"]`)
    ]);
    const text = fs.readFileSync(await dl.path(), 'utf8');
    return { name: dl.suggestedFilename(), text, lines: text.replace(/^﻿/, '').split('\n') };
  }
  const col = (lines, header) => {
    const i = lines[0].split(',').indexOf(header);
    return lines.slice(1).map(l => l.split(',')[i]);
  };

  test.beforeEach(async ({ page }) => { await openPortal(page); });

  for (const [type, [prefix, header]] of Object.entries(FILES)) {
    test(`${type} report downloads with a BOM and header`, async ({ page }) => {
      await setRole(page, 'hr');
      await go(page, 'rpt');
      const { name, text, lines } = await download(page, type);
      expect(name).toBe(`${prefix}_2026-09.csv`);
      expect(text.charCodeAt(0)).toBe(0xFEFF);
      expect(lines[0].startsWith(header)).toBe(true);
      expect(lines.length).toBeGreaterThan(1);
    });
  }

  test('reports carry an exact 分鐘 column next to the hours rounded to 0.1 (2小時32分 = 2.5 and 152)', async ({ page }) => {
    await setRole(page, 'hr');
    const r = await page.evaluate(() => {
      LEAVE.push({ id: 'LZ1', emp: 'A003', type: 'personal', from: '2026-09-22', fromT: '09:15', to: '2026-09-22', toT: '11:47', hours: leaveHours('2026-09-22', '09:15', '2026-09-22', '11:47'), filed: '2026-09-20', status: 'approved', note: { zh: '', en: '' } });
      OT_REQ.push({ id: 'OZ1', emp: 'A003', date: '2026-09-22', start: '18:00', end: '19:07', hours: 67 / 60, comp: Object.keys(OT_COMP)[0], filed: '2026-09-23', status: 'approved' });
      const rows = parseCSV(generateLeaveReport('2026-09')), head = rows[0];
      const lv = rows.find(x => x[0] === 'LZ1'), ot = rows.find(x => x[0] === 'OZ1'), att = parseCSV(generateAttendanceReport('2026-09'));
      const a3 = att.find(x => x[0] === 'A003'), ai = att[0].indexOf('請假分鐘'), oi = att[0].indexOf('加班分鐘');
      return { a3: a3 && [+a3[ai], +a3[oi]], exp: [Math.round(monthLeaveH('A003', '2026-09') * 60), Math.round(monthOTH('A003', '2026-09') * 60)], head, lv, ot, attHead: att[0], attCols: new Set(att.filter(x => x.length > 1).map(x => x.length)).size, attLen: att[0].length, leaveLens: rows.filter(x => x.length > 1).map(x => x.length) };
    });
    const h = r.head.indexOf('時數'), m = r.head.indexOf('分鐘');
    expect(m).toBe(h + 1);
    expect([r.lv[h], r.lv[m]]).toEqual(['2.5', '152']);
    expect([r.ot[h], r.ot[m]]).toEqual(['1.1', '67']);
    expect(new Set(r.leaveLens)).toEqual(new Set([r.head.length]));
    expect(r.attHead).toEqual(expect.arrayContaining(['請假分鐘', '加班分鐘']));
    expect(r.attHead.indexOf('請假分鐘')).toBe(r.attHead.indexOf('請假時數') + 1);
    expect(r.attHead.indexOf('加班分鐘')).toBe(r.attHead.indexOf('加班時數(核准)') + 1);
    expect(r.exp[0]).toBeGreaterThanOrEqual(152); expect(r.exp[1]).toBeGreaterThanOrEqual(67); expect(r.a3).toEqual(r.exp);   // 出勤報表的分鐘欄 = 當月核准的精確分鐘數
    expect(r.attCols).toBe(1); expect(r.attLen).toBe(r.attHead.length);
  });

  test('month selector changes filename and content', async ({ page }) => {
    await setRole(page, 'hr');
    await go(page, 'rpt');
    await page.selectOption('#reportMonth', '2026-08');
    const { name, lines } = await download(page, 'leave');
    expect(name).toBe('差勤申請報表_2026-08.csv');
    const ids = lines.slice(1).map(l => l.split(',')[0]);
    expect(ids).toContain('L231');
    expect(ids).not.toContain('L241');
  });

  test('personnel report masks salary for admin, not for hr', async ({ page }) => {
    await go(page, 'rpt');
    let { lines } = await download(page, 'personnel');
    expect(new Set(col(lines, '薪資'))).toEqual(new Set(['受限']));

    await setRole(page, 'hr');
    ({ lines } = await download(page, 'personnel'));
    expect(col(lines, '薪資').every(v => /^\d+$/.test(v))).toBe(true);
  });

  for (const role of ['admin', 'daydir']) {
    test(`${role} cannot export the payroll (financial) report`, async ({ page }) => {
      await setRole(page, role);
      await go(page, 'rpt');
      await expect(page.locator('[data-export="financial"]')).toHaveCount(0);
      await expect(page.locator('#view')).toContainText('僅人資可匯出薪資資料');
      await expect(page.locator('[data-export="attendance"]')).toBeVisible();
    });
  }

  test('manager exports contain only O1 staff', async ({ page }) => {
    await setRole(page, 'daydir');
    await go(page, 'rpt');
    const { lines } = await download(page, 'attendance');
    const ids = col(lines, '員工編號');
    expect(ids).toHaveLength(10);
    expect(ids.every(id => id.startsWith('A'))).toBe(true);
  });

  test('leave report reflects an approval made in the session', async ({ page }) => {
    await setRole(page, 'manager');
    await go(page, 'hr', 'leave');
    await requestRow(page, 'L241').locator('[data-act="approve"]').click();
    await go(page, 'rpt');
    const { lines } = await download(page, 'leave');
    expect(lines.find(l => l.startsWith('L241,'))).toContain('待人資複核');
  });

  test('org chart shows the real names for the owner, manager and system administrator', async ({ page }) => {
    await openPortal(page);
    await go(page, 'perm', 'orgfn');
    const view = page.locator('#view');
    await expect(view).toContainText('吳培滋 Steven Wu');
    await expect(view).toContainText('黃千育 Drew');
    await expect(view).toContainText('劉思慧');
    await expect(view).not.toContainText('徐宗翰');
  });

  test('the permission matrix tab shows the Excel format: items × all 15 roles', async ({ page }) => {
    await openPortal(page);
    await go(page, 'perm', 'matrix');
    const rm = page.locator('table.titlematrix');
    await expect(rm.locator('thead tr:first-child th')).toHaveCount(16);            // item column + 15 roles
    expect(await rm.locator('tbody tr').count()).toBe(31);           // 通訊錄併入組織圖、職稱對照併入權限對照表後的項目數
    const idx = await rm.locator('thead th').evaluateAll(ths => ths.findIndex(h => h.textContent.includes('老闆')));
    await expect(rm.locator('tbody tr', { hasText: '薪資計算 › 薪資試算' }).first().locator('td').nth(idx)).toContainText('可檢視');
    await expect(page.locator('.permtable thead tr:first-child th')).toHaveCount(16); // the finer table covers all 15 roles
    await setRole(page, 'hr');
    await expect(page.locator('.permtable thead tr:first-child th')).toHaveCount(2);   // others only see their own column in the finer table
  });

  test('finer permissions use the Excel Yes/No format for all 15 roles and download as Excel', async ({ page }) => {
    await openPortal(page);
    await go(page, 'perm', 'matrix');
    await editPerms(page);
    const cell = page.locator('[data-perm="daydir|approve"]');
    await expect(cell).toContainText('可');
    await expect(cell).toHaveAttribute('aria-pressed', 'true');
    await cell.click();
    await expect(page.locator('[data-perm="daydir|approve"]')).toContainText('不可');
    await expect(page.locator('#view')).toContainText('日照主管');
    await page.click('[data-permreset]');
    await expect(page.locator('[data-perm="daydir|approve"]')).toContainText('可');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-capxlsx]')]);
    expect(dl.suggestedFilename()).toBe('細項權限對照表.xlsx');
    const text = fs.readFileSync(await dl.path()).toString('utf8');
    for (const s of ['細項權限對照表', '簽核部屬請假', '一般員工：司機', '老闆']) expect(text).toContain(s);
  });

  test('104 export fields are listed without personal data, and the approval path notes the org-chart difference', async ({ page }) => {
    await openPortal(page);
    await go(page, 'doc', 'cmp104');
    const v = page.locator('#view');
    await expect(v).toContainText('104 員工資料匯出欄位');
    for (const f of ['公司統編', '員工編號', '身分證字號', '復職日期', '工作技能（104 上選填）', '職能（104 上選填）']) await expect(v).toContainText(f);
    await expect(v).toContainText('CSCT');
    await expect(v).not.toContainText('@gmail.com');
    await go(page, 'fin', 'proc');
    await expect(page.locator('#view')).toContainText('部分與組織圖不一樣');
  });

  test('the cloud storage estimator computes from the assumptions and has presets', async ({ page }) => {
    await openPortal(page);
    await go(page, 'doc', 'sysinfo');
    const v = page.locator('#view');
    await expect(v).toContainText('雲端儲存空間估算');
    await expect(v).toContainText('不是會議決定');
    // 300 × 22 × 2 × 12 = 158,400 records a year; 1 KB each; 5 years ≈ 773 MB; + 1.8 GB attachments; × 3 copies = 7.5 GB
    await expect(page.locator('#stOut')).toContainText('158,400');
    const text = async () => (await page.locator('#stTotal').textContent()).trim();
    expect(await text()).toBe('7.5 GB');
    await page.click('[data-stpreset="p300"]');                 // every punch stores a photo
    expect(await text()).toBe('687.3 GB');
    await page.click('[data-stpreset="s2000"]');
    expect(await text()).toBe('50.3 GB');
    await page.fill('#stForm input[name="years"]', '1');
    await expect(page.locator('#stOut')).toContainText('保存 1 年');
  });

  test('the case-system page offers the 仁寶 import and lists what is still to confirm', async ({ page }) => {
    await openPortal(page);
    await go(page, 'svc', 'case');
    const v = page.locator('#view');
    for (const s of ['匯入仁寶服務記錄', '只在你的瀏覽器裡讀取', '忘簽退', '10/20 會議已決定']) await expect(v).toContainText(s);
  });

  test('the user guide explains how to estimate cloud storage, with numbers that match the estimator', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    const sec = page.locator('#storage');
    await expect(sec.locator('h2')).toContainText('雲端儲存空間怎麼估');
    await expect(sec).toContainText('筆數只是一部分');
    await expect(sec).toContainText('這些數字是假設，不是會議決定');
    await expect(sec.locator('tbody tr')).toHaveCount(4);
    await expect(page.locator('.toc a[href="#storage"]')).toBeVisible();
    // the table in the guide uses the same defaults as the estimator page
    await page.goto(PORTAL);
    const totals = await page.evaluate(() => ['s300', 'p300', 's2000', 'p2000'].map(k => {
      const r = storageCalc({ ...STORAGE_DEF, ...STORAGE_PRESETS[k].v }); return fmtSize(r.totalMB); }));
    expect(totals).toEqual(['7.5 GB', '687.3 GB', '50.3 GB', '4582.1 GB']);
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const v of ['7.5 GB', '687', '50 GB', '4.5 TB']) await expect(sec).toContainText(v);
  });

  test('10/14 changes: role names, directory moved with a department filter, org chart in two tabs', async ({ page }) => {
    await openPortal(page);
    const options = await page.locator('#roleSel option').allTextContents();
    expect(options.some(o => o.includes('管理者（日照主管）'))).toBe(false);
    expect(options.some(o => /^一般員工 \/ Employee$/.test(o.trim()))).toBe(false);
    expect(options.some(o => o.includes('一般員工：照服員'))).toBe(true);
    // the announcement board no longer holds the directory; the formal org chart stays there
    await go(page, 'ann');
    await expect(page.locator('[data-tab="dir"]')).toHaveCount(0);
    await expect(page.locator('[data-tab="org"]')).toBeVisible();
    // the directory is merged into the org chart under Roles & scope, with a department filter
    await go(page, 'perm', 'orgfn');
    await expect(page.locator('[data-tab="dir"]')).toHaveCount(0);
    await expect(page.locator('.leaf[data-node]')).toHaveCount(28);                     // 30 人：老闆與管理者在最上層
    await page.selectOption('#orgDept', 'it');
    await expect(page.locator('.leaf.hit')).toHaveCount(1);
    await page.selectOption('#orgDept', 'ALL');
    // IME: typing in the middle of a composition does not redraw the page; the filter applies when composition ends
    const same = await page.evaluate(() => {
      const i = document.getElementById('orgQ'); i.focus();
      i.dispatchEvent(new CompositionEvent('compositionstart'));
      i.value = '日'; i.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }));
      return document.getElementById('orgQ') === i;
    });
    expect(same).toBe(true);
    await page.evaluate(() => { const i = document.getElementById('orgQ'); i.value = '司機'; i.dispatchEvent(new CompositionEvent('compositionend')); });
    expect(await page.locator('.leaf.hit').count()).toBeGreaterThan(0);
    expect(await page.locator('.leaf.hit').count()).toBeLessThan(28);
    // the working view of the org chart can be edited (demo)
    await page.click('[data-tab="orgfn"]');
    await page.click('[data-orgedit-toggle]');
    const leaf = page.locator('input[data-orgedit]').first();
    await leaf.fill('示範窗口：請找我');
    await leaf.dispatchEvent('change');
    await page.click('[data-orgedit-toggle]');
    await expect(page.locator('#view')).toContainText('示範窗口：請找我');
    // all tables keep their first row and column frozen
    await go(page, 'perm', 'matrix');
    const pos = await page.evaluate(() => [getComputedStyle(document.querySelector('.titlematrix thead th')).position, getComputedStyle(document.querySelector('.titlematrix tbody td')).position]);
    expect(pos).toEqual(['sticky', 'sticky']);
  });

  test('leave: several attachments can be added, each one removed, bad types refused; times run 00:00–24:00 for everyone; the track table filters and sorts', async ({ page }) => {
    await openPortal(page); await setRole(page, 'employee');
    await go(page, 'desk', 'forms'); await page.click('[data-dform="leave"]');
    const pdf = n => ({ name: n, mimeType: 'application/pdf', buffer: Buffer.from('demo ' + n) }), items = page.locator('[data-mflist="leave"] li');
    // 起訖時間：非輪班人員也有 00:00–24:00 全部選項
    const slots = await page.locator('#leaveSlots option').evaluateAll(os => os.map(o => o.value));
    expect([slots[0], slots[slots.length - 1], slots.length]).toEqual(['00:00', '24:00', 49]);
    await page.fill('#leaveForm [name=fromT]', '00:00'); await page.fill('#leaveForm [name=toT]', '24:00');
    // 多個附件、逐一移除
    await page.setInputFiles('#leaveForm input[data-upm="leave"]', [pdf('診斷證明.pdf'), pdf('收據.pdf')]);
    await expect(items).toHaveCount(2); await expect(items.first()).toContainText('診斷證明.pdf');
    await page.setInputFiles('#leaveForm input[data-upm="leave"]', [pdf('結婚證明.pdf'), pdf('收據.pdf')]);              // 再加：重複的不會加兩次
    await expect(items).toHaveCount(3);
    await page.locator('[data-mfdel="leave:1"]').click(); await expect(items).toHaveCount(2); await expect(page.locator('[data-mflist="leave"]')).not.toContainText('收據.pdf');
    await page.setInputFiles('#leaveForm input[data-upm="leave"]', { name: 'virus.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
    await expect(page.locator('.toast')).toContainText('不接受'); await expect(items).toHaveCount(2);                       // 不接受的類型不會加進去
    await page.setInputFiles('#leaveForm input[data-upm="leave"]', ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'].map(pdf)); await expect(items).toHaveCount(5);   // 最多 5 個
    await expect(page.locator('.toast')).toContainText('最多 5 個');
    await page.locator('[data-mfdel="leave:4"]').click(); await page.locator('[data-mfdel="leave:3"]').click(); await expect(items).toHaveCount(3);
    await page.fill('#leaveForm textarea[name="reason"]', '看診'); await page.click('#leaveForm button[type="submit"]');
    await expect(page.locator('[data-dform="track"]')).toHaveAttribute('aria-current', 'true');
    const mine = await page.evaluate(() => LEAVE.filter(l => l.emp === me().id).sort((a, b) => b.id.localeCompare(a.id))[0]);
    expect(mine.files).toEqual(['診斷證明.pdf', '結婚證明.pdf', 'a.pdf']); expect(mine.file).toBe('診斷證明.pdf');
    await page.evaluate(() => { UPSTAGE.leave = []; });
    // 表單追蹤：篩選與排序
    const ids = async () => page.locator('#view tbody tr td.mono:first-child').allTextContents();
    const all = await ids(); expect(all.length).toBeGreaterThan(2);
    const formOpts = await page.locator('#trkForm option').allTextContents(); expect(formOpts[0]).toContain('全部'); expect(formOpts.join()).toContain('請假');
    await page.selectOption('#trkForm', '請假單'); const onlyLeave = await ids(); expect(onlyLeave.every(i => i.startsWith('L'))).toBe(true);
    await expect(page.locator('#trkCount')).toContainText(`顯示 ${onlyLeave.length} /`);
    const st = await page.locator('#trkStatus option').evaluateAll(os => os.map(o => o.value)); expect(st[0]).toBe('');
    await page.selectOption('#trkStatus', st[1]); const filtered = await ids(); const want = await page.evaluate(s => myReqs().filter(x => LEAVE.includes(x) && LEAVE_STATUS[x.status].zh === s).length, st[1]); expect(filtered.length).toBe(want);
    await page.selectOption('#trkStatus', ''); await page.selectOption('#trkForm', '');
    await page.selectOption('#trkSort', 'filed-asc'); const filedAsc = await page.locator('#view tbody tr td:nth-child(6)').allTextContents(); expect(filedAsc).toEqual([...filedAsc].sort());
    await page.selectOption('#trkSort', 'filed-desc'); const filedDesc = await page.locator('#view tbody tr td:nth-child(6)').allTextContents(); expect(filedDesc).toEqual([...filedDesc].sort().reverse());
    await page.selectOption('#trkSort', 'when-asc'); const whenAsc = (await page.locator('#view tbody tr td:nth-child(4)').allTextContents()).map(x => x.trim().slice(0, 10)); expect(whenAsc).toEqual([...whenAsc].sort());
    await page.selectOption('#trkSort', 'when-desc'); const whenDesc = (await page.locator('#view tbody tr td:nth-child(4)').allTextContents()).map(x => x.trim().slice(0, 10)); expect(whenDesc).toEqual([...whenDesc].sort().reverse());
  });

  test('10/14 changes: leave attachment, custom certificate months, no personal work log', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'employee');
    // leave: attach a file
    await go(page, 'desk', 'forms');
    await page.click('[data-dform="leave"]');
    await page.fill('#leaveForm textarea[name="reason"]', '看診');
    await page.setInputFiles('#leaveForm input[data-upm="leave"]', { name: '診斷證明.pdf', mimeType: 'application/pdf', buffer: Buffer.from('demo') });
    await page.click('#leaveForm button[type="submit"]');
    await setRole(page, 'hr');
    await go(page, 'hr', 'leave');
    await expect(page.locator('#view')).toContainText('診斷證明.pdf');
    // insurance certificate: custom month range, whole months
    await setRole(page, 'employee');
    await go(page, 'desk', 'forms');
    await page.click('[data-dform="inscert"]');
    await expect(page.locator('#docForm select[name="period"]')).toHaveCount(0);
    await page.fill('#docForm input[name="pfrom"]', '2026-03');
    await page.fill('#docForm input[name="pto"]', '2026-01');
    await page.fill('#docForm input[name="purpose"]', '貸款');
    await page.click('#docForm button[type="submit"]');
    await expect(page.locator('.toast')).toContainText('結束月份不能早於起始月份');
    await page.fill('#docForm input[name="pto"]', '2026-03');                 // shortest span: one whole month
    await page.click('#docForm button[type="submit"]');
    await expect(page.locator('#view')).toContainText('2026-03 至 2026-03（整月，共 1 個月）');
    // the personal work log is gone from My Desk › Look up
    await go(page, 'desk', 'query');
    await expect(page.locator('[data-dq="log"]')).toHaveCount(0);
  });

  test('the day care supervisor can open the HR pages, limited to their own unit', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'daydir');
    await go(page, 'hr');
    for (const tab of ['emp', 'mylog', 'att', 'leave']) await expect(page.locator(`[data-tab="${tab}"]`)).toBeVisible();
    await page.click('[data-tab="emp"]');
    await expect(empRows(page)).toHaveCount(10);                 // only the supervisor's own unit
    await expect(page.locator('#view tbody')).not.toContainText('NT$');   // pay stays hidden
  });

  test('continuing-education points: my summary, clickable categories, course list', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'employee');
    await go(page, 'desk', 'course');
    const v = page.locator('#view');
    for (const x of ['長照人員證號', '專業品質、專業倫理、專業法規累積積分至少 24 點', '各主題已至少完成一堂', '依認證效期至少', '積分計算指引', '至多 80 點', '總積分＝專業課程＋品質、倫理、法規']) await expect(v).toContainText(x);
    await expect(page.locator('[data-ceview]')).toHaveCount(0);                 // an employee has no "everyone" view
    const calc = await page.evaluate(() => { const c = ceCalc('A004'); return { total: c.total, pro: c.s.pro, qel: c.qel, req: c.need }; });
    expect(calc.total).toBeCloseTo(calc.pro + calc.qel, 5);                     // the Excel formula: professional + min(quality+ethics+law, 36)
    expect(calc.qel).toBeLessThanOrEqual(36);
    await expect(v).toContainText(`${calc.total} / 120`);
    // click a number to open the course list, then go back
    await page.locator('[data-cecat]').first().click();
    await expect(v).toContainText('課程日期');
    await expect(v).toContainText('認可狀態');
    expect(await page.locator('.cetable tbody tr').count()).toBeGreaterThan(0);
    await page.click('[data-cemine]');
    await expect(v).toContainText('積分計算指引');
    // a role without the long-term-care requirement sees a notice
    await setRole(page, 'boss');
    await go(page, 'desk', 'course');
    await expect(page.locator('[data-ceview="all"]')).toBeVisible();
  });

  test('continuing-education points: the admin sees everyone, filters, drills into a person and sees the gap analysis', async ({ page }) => {
    await openPortal(page);
    await go(page, 'desk', 'course');
    const v = page.locator('#view');
    await expect(v).toContainText('全員繼續教育積分總表');
    const staff = await page.evaluate(() => ceEligibleStaff().map(p => p.id));
    expect(staff.length).toBe(12);                                              // care attendants, home care workers, supervisors and nurses on the roster
    await expect(page.locator('tr[data-ceemp]')).toHaveCount(12);
    const [tpl] = await Promise.all([page.waitForEvent('download'), page.click('[data-cetemplate]')]);
    expect(tpl.suggestedFilename()).toBe('繼續教育積分匯入範本.xlsx');
    const tplText = fs.readFileSync(await tpl.path()).toString('utf8');
    for (const x of ['繼續教育積分匯入範本', '實施方式', '消防安全', '多元族群文化']) expect(tplText).toContain(x);
    await page.selectOption('#ceTitle', 'rn');
    await expect(page.locator('tr[data-ceemp]')).toHaveCount(3);
    await page.selectOption('#ceTitle', 'ALL');
    await page.selectOption('#ceUnit', 'O3');
    await expect(page.locator('tr[data-ceemp]')).toHaveCount(2);                // C001 and C002 (C003 has left)
    await page.selectOption('#ceUnit', 'ALL');
    // drill into a person, open a category, go back twice
    await page.click('tr[data-ceemp="A004"]');
    await expect(v).toContainText('A004');
    await expect(v).toContainText('積分計算指引');
    await page.locator('[data-cecat]').first().click();
    await expect(v).toContainText('課程日期');
    await page.click('[data-cemine]');
    await page.click('[data-ceback]');
    await expect(v).toContainText('全員繼續教育積分總表');
    // gap analysis
    await page.click('[data-ceview="gap"]');
    await expect(v).toContainText('缺口分析：明年度課程設計');
    await expect(v).toContainText('效期 12 個月內到期');
    // the Excel export
    await page.click('[data-ceview="all"]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-ceexcel]')]);
    expect(dl.suggestedFilename()).toBe('繼續教育積分總表.xlsx');
    const text = fs.readFileSync(await dl.path()).toString('utf8');
    for (const x of ['繼續教育積分總表', '長照小卡效期', '品質、倫理、法規', 'A004']) expect(text).toContain(x);
    // the day care supervisor sees only their own unit; an employee cannot reach the everyone view
    await setRole(page, 'daydir');
    await go(page, 'desk', 'course');
    expect(await page.locator('tr[data-ceemp]').count()).toBeLessThanOrEqual(6);
    await setRole(page, 'employee');
    await go(page, 'desk', 'course');
    await expect(page.locator('tr[data-ceemp]')).toHaveCount(0);
  });

  test('the scope page leads with 12 action items and keeps the long logs collapsed', async ({ page }) => {
    await openPortal(page);
    const v = page.locator('#view');
    await expect(v).toContainText('行動項目：要結案的 12 件事');
    await expect(page.locator('.actiontable tbody tr')).toHaveCount(12);
    const types = await page.locator('.actiontable tbody tr td:nth-child(2)').allTextContents();
    expect(types.filter(x => x.includes('現在決定')).length).toBe(4);
    expect(types.filter(x => x.includes('等資料')).length).toBe(5);
    expect(types.filter(x => x.includes('IT 研究')).length).toBe(2);
    expect(types.filter(x => x.includes('後續')).length).toBe(1);
    await expect(v).toContainText('建議只是提案');
    // 12/3 更新：每件事都有現況標籤；期限不再是過期的日期（10/28、11/4 等）；數字與後來做的功能一致
    await expect(page.locator('.actiontable tbody tr td:nth-child(3) .chip')).toHaveCount(12);
    const dues = await page.locator('.actiontable tbody tr td:nth-child(6)').allTextContents();
    expect(dues.every(d => d === '待訂' || d === '之後')).toBe(true);
    await expect(v).toContainText('手機版（mobile.html）已做出示範'); await expect(v).toContainText('UAT 計畫已備');
    await expect(v).toContainText('12/3 依目前進度更新');
    // the long logs are collapsed until opened
    const logs = page.locator('details.card');
    await expect(logs).toHaveCount(2);
    await expect(logs.first()).not.toHaveAttribute('open', '');
    await logs.first().locator('summary').click();
    await expect(logs.first()).toContainText('會議決議');
    expect(await logs.first().locator('tbody tr').count()).toBe(await page.evaluate(() => MEETING_DECISIONS.length));
    // an action item links to the page it is about
    await page.locator('.actiontable [data-goto="doc|sysinfo"]').first().click();
    await expect(page.locator('#view')).toContainText('雲端儲存空間估算');
  });
});


/* ================================================================ */
test.describe('仁寶 service-record import (synthetic data only)', () => {
  /* 欄位結構照仁寶匯出（兩列表頭），內容全是虛構：不放任何真實個資 */
  const SAMPLE = [
    ['服務紀錄'],
    ['服務紀錄', '', '', '', '', '', '排班紀錄', '', '', '打卡紀錄', '', '', ''],
    ['編號', '案號', '服務項目類別', '項目服務次數', '服務日期', '服務狀態', '居服員姓名', '', '', '服務日期', '服務時間長度(分)'],
    ['', '', '', '', '', '', '', '', '', '', ''],
  ];
  const rows = [
    ['1', 'T-001', '陪伴服務', '1', '2026-10-05', '', '測試員甲', '', '', '2026-10-05', '60'],
    ['2', 'T-001', '陪伴服務', '1', '2026-10-06', '已簽退', '測試員甲', '', '', '2026-10-06', '30'],
    ['3', 'T-002', '協助沐浴及洗頭', '1', '2026-10-06', '忘簽退', '測試員乙', '', '', '2026-10-06', '90'],
    ['4', 'T-003', '陪伴服務', '1', '2026-10-14', '已簽退', '測試員甲', '', '', '2026-10-14', '30'],
    ['5', 'T-004', '陪伴服務', '1', '2026-10-14', '', '', '', '', '2026-10-14', '30'],
  ];
  async function importSample(page, data) {
    await openPortal(page);
    await go(page, 'svc', 'case');
    const bytes = await page.evaluate(async d => {
      const blob = buildXlsx(d); return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }, data);
    await page.setInputFiles('#svcFile', { name: 'sample.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  }

  test('summarises cases, item shares and worker hours; skips incomplete rows', async ({ page }) => {
    await importSample(page, [...SAMPLE, ...rows]);
    await expect(page.locator('#svcDay')).toBeVisible();
    const v = page.locator('#view');
    await expect(v).toContainText('服務人數：3');      // T-001, T-002, T-003（T-004 缺居服員被略過）
    await expect(v).toContainText('服務紀錄：4');
    await expect(v).toContainText('居服員：2');
    await expect(v).toContainText('總工時：3小時30分');            // 210 分鐘
    await expect(v).toContainText('有 1 列缺居服員');
    await expect(v).toContainText('「忘簽退」1 列');
    const itemRow = v.locator('tbody tr', { hasText: '陪伴服務' }).first();
    await expect(itemRow).toContainText('75.0%');                        // 3 / 4 次
    const jia = v.locator('tbody tr', { hasText: '測試員甲' });
    await expect(jia).toContainText('2小時');                              // 累積 120 分
    await expect(jia).toContainText('未對到');                           // 示範員工是虛構的，不會對到
  });

  test('day / week hours follow the date picker; clear resets; nothing is stored', async ({ page }) => {
    await importSample(page, [...SAMPLE, ...rows]);
    await page.fill('#svcDay', '2026-10-06');
    const jia = page.locator('#view tbody tr', { hasText: '測試員甲' });
    await expect(jia.locator('td').nth(1)).toHaveText('30分');            // 當日 30 分
    await expect(jia.locator('td').nth(2)).toHaveText('1小時30分');            // 10/5–10/11 週：60+30
    expect(await page.evaluate(() => JSON.stringify(Object.keys(localStorage)))).not.toMatch(/svc/);
    await page.click('#svcClear');
    await expect(page.locator('#svcDay')).toHaveCount(0);
  });

  test('service hours are hours + minutes: 52 + 100 minutes read 2小時32分 in the totals, the units table and the worker table (never 2.5)', async ({ page }) => {
    await importSample(page, [...SAMPLE,
      ['1', 'T-001', '陪伴服務', '1', '2026-10-05', '已簽退', '測試員丙', '', '', '2026-10-05', '52'],
      ['2', 'T-001', '陪伴服務', '1', '2026-10-06', '已簽退', '測試員丙', '', '', '2026-10-06', '100']]);
    const v = page.locator('#view');
    await expect(v).toContainText('總工時：2小時32分');
    await expect(v.locator('tbody tr', { hasText: '測試員丙' })).toContainText('2小時32分');
    await expect(v).not.toContainText('2.5');
    await expect(v).not.toContainText('2.6');
  });

  test('a file without the required columns gives a clear message', async ({ page }) => {
    await importSample(page, [['隨便'], ['A', 'B'], ['1', '2']]);
    await expect(page.locator('#svcMsg')).toContainText('找不到表頭');
    await expect(page.locator('#svcDay')).toHaveCount(0);
  });
});


test.describe('Trimmed menus', () => {
  test('rarely used pages sit under 更多頁面 and links still reach them', async ({ page }) => {
    await openPortal(page);
    await page.click('[data-mod="doc"]');
    await expect(page.locator('[data-tab="sysinfo"]')).toHaveCount(0);
    await expect(page.locator('[data-tab="meeting"]')).toBeVisible();
    await page.click('#moreToggle');
    await expect(page.locator('[data-tab="sysinfo"]')).toBeVisible();
    await page.click('#moreToggle');
    await expect(page.locator('[data-tab="sysinfo"]')).toHaveCount(0);
    // 行動項目的連結會自動展開
    await go(page, 'arch', 'scope');
    await page.locator('.actiontable [data-goto="doc|sysinfo"]').first().click();
    await expect(page.locator('#view')).toContainText('雲端儲存空間估算');
  });
  test('Chinese mode shows Chinese only; EN switches the whole page to English', async ({ page }) => {
    await openPortal(page);
    await expect(page.locator('.page-head .sub, .sub')).toBeHidden();
    await expect(page.locator('#view')).not.toContainText(/ \/ [A-Z][a-z]+ [a-z]+/);
    await page.click('[data-lang="en"]');
    await expect(page.locator('.navitem').first()).toContainText('Prototype Info');
  });
});


test.describe('Meeting agenda in the guide', () => {
  test('guide lists the six agenda items with a message colleagues can copy', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    const sec = page.locator('#agenda');
    await expect(sec.locator('h2')).toContainText('下次會議議程');
    await expect(sec.locator('tbody tr')).toHaveCount(6);
    await expect(sec.locator('tbody tr').nth(5)).toContainText('手機版打卡與工時');
    await expect(sec).toContainText('簽核層級');
    await expect(sec).toContainText('仁寶匯入');
    await expect(sec).toContainText('會前請準備');
    await expect(sec.locator('.note').last().locator('li')).toHaveCount(12);        // 訊息用條列：6 項議程 + 6 項請補資料
    await expect(sec).toContainText('請用自己的手機試一下手機版');
    await expect(sec).toContainText('謝謝提供組織圖 V3 與雲端方案比較');
    await expect(sec).toContainText('各表單簽到哪一層與金額門檻');
    await expect(sec).toContainText('11 月 4 日（週三）上午 11 點');
    await expect(sec.locator('a[href="mobile.html"], .mono')).not.toHaveCount(0);
    await expect(page.locator('.toc a[href="#agenda"]')).toBeVisible();
  });
});

test.describe('Phone width (390px)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test('no page overflows sideways and buttons are big enough to tap', async ({ page }) => {
    await openPortal(page);
    const mods = await page.$$eval('[data-mod]', e => e.map(x => x.dataset.mod));
    for (const m of mods) {
      await page.evaluate(m => { state.module = m; state.tab = null; state.more = true; render(); }, m);
      const tabs = await page.$$eval('[data-tab]', e => e.map(x => x.dataset.tab));
      for (const t of (tabs.length ? tabs : [null])) {
        if (t) await page.evaluate(t => { state.tab = t; render(); }, t);
        const r = await page.evaluate(() => ({
          over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          small: [...document.querySelectorAll('button,a.btn,select,input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file])')]
            .filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height < 39.5 && !e.classList.contains('navitem'); }).length   // 主選單項目 37px，刻意不放大以免手機上選單佔滿畫面
        }));
        expect(r.over, `${m}/${t} overflows`).toBeLessThanOrEqual(2);
        expect(r.small, `${m}/${t} has small tap targets`).toBe(0);
      }
    }
  });
});

test.describe('Day / night theme', () => {
  test('switch sets the theme, is remembered after reload, and auto follows the device', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openPortal(page);
    const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const light = await bg();
    await page.click('[data-theme-set="dark"]');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await bg()).not.toBe(light);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('[data-theme-set="dark"]')).toHaveAttribute('aria-pressed', 'true');
    await page.click('[data-theme-set="auto"]');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
    expect(await bg()).toBe(light);                       // 裝置是日間 → 自動 = 日間
    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await bg()).not.toBe(light);                   // 裝置改夜間 → 自動跟著變
    await page.click('[data-theme-set="light"]');
    expect(await bg()).toBe(light);                       // 手動日間蓋過裝置的夜間
  });
});

test.describe('Manager to-do', () => {
  test('to-do button shows the count and opens a page that follows the role', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'hr');
    const n = +(await page.locator('#todoBtn .chip').innerText());
    expect(n).toBeGreaterThan(0);
    await page.click('#todoBtn');
    await expect(page.locator('[data-tab="todo"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#view')).toContainText('待我簽核');
    await expect(page.locator('#view')).toContainText('證照 90 天內到期');
    await expect(page.locator('.todostrip .tot b')).toHaveText(String(n));
    await page.locator('#view [data-goto="hr|leave"]').first().click();      // 按鈕直接帶到請假審核
    await expect(page.locator('[data-tab="leave"]')).toHaveAttribute('aria-selected', 'true');
    await setRole(page, 'employee');
    await expect(page.locator('#todoBtn')).toHaveCount(0);                  // 一般員工沒有待辦按鈕
  });
  test('the to-do page is not a row in the permission matrix', async ({ page }) => {
    await openPortal(page);
    await go(page, 'perm', 'matrix');
    await expect(page.locator('table.titlematrix')).not.toContainText('今日待辦');
  });
});

test.describe('Collapsible main menu on phones', () => {
  test('menu is collapsed on a phone, opens with the Menu button and closes after choosing', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPortal(page);
    await expect(page.locator('[data-mod="hr"]')).toBeHidden();
    await expect(page.locator('#navToggle')).toContainText('原型說明');
    await page.click('#navToggle');
    await expect(page.locator('#navToggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('[data-mod="hr"]')).toBeVisible();
    await page.click('[data-mod="hr"]');
    await expect(page.locator('[data-mod="hr"]')).toBeHidden();
    await expect(page.locator('#navToggle')).toContainText('人事系統');
  });
  test('on a desktop the menu is always open and the Menu button is hidden', async ({ page }) => {
    await page.setViewportSize({ width: 1300, height: 800 });
    await openPortal(page);
    await expect(page.locator('#navToggle')).toBeHidden();
    await expect(page.locator('[data-mod="hr"]')).toBeVisible();
  });
});

test.describe('Collapsible filter bar on phones', () => {
  test('filters are collapsed on a phone, the to-do button stays, and the bar opens on tap', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPortal(page);
    await expect(page.locator('#roleSel')).toBeHidden();
    await expect(page.locator('#utilToggle')).toContainText('系統管理員');
    await expect(page.locator('#todoBtn')).toBeVisible();                 // 待辦件數一直看得到
    await page.click('#utilToggle');
    await expect(page.locator('#roleSel')).toBeVisible();
    await expect(page.locator('[data-theme-set="dark"]')).toBeVisible();
    await setRole(page, 'hr');                                             // 切換身分後仍保持展開
    await expect(page.locator('#utilToggle')).toContainText('人資');
    await page.click('#navToggle');
    await page.click('[data-mod="hr"]');                                   // 換頁後收起
    await expect(page.locator('#roleSel')).toBeHidden();
  });
  test('on a desktop the filter bar is always open and the toggle is hidden', async ({ page }) => {
    await page.setViewportSize({ width: 1300, height: 800 });
    await openPortal(page);
    await expect(page.locator('#utilToggle')).toBeHidden();
    await expect(page.locator('#roleSel')).toBeVisible();
  });
});

test.describe('Attendance squares in dark mode', () => {
  test('on-time squares stand out from the row background (contrast at least 3:1)', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openPortal(page);
    await page.click('[data-theme-set="dark"]');
    await go(page, 'hr', 'att');
    const ratio = await page.evaluate(() => {
      const rgb = c => c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
      const lum = c => { const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * r + .7152 * g + .0722 * b; };
      const cell = document.querySelector('.attcell:not(.late):not(.leave):not(.miss):not(.off)');
      const bg = getComputedStyle(cell.closest('tr')).backgroundColor;
      const base = bg.includes('0, 0, 0, 0') || bg === 'transparent' ? getComputedStyle(cell.closest('.card, section')).backgroundColor : bg;
      const a = lum(getComputedStyle(cell).backgroundColor), b = lum(base);
      return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    });
    expect(ratio).toBeGreaterThanOrEqual(3);
  });
});

/* ================================================================ */
test.describe('Mobile app (PWA) — mobile.html', () => {
  /* 用本機 http 伺服器開手機版，不用 file://：Chromium 在 file:// 下重新載入時，偶爾（量測：約 5–8%）讀不到剛寫進
     localStorage 的資料，造成「打卡後重新載入打卡不見」；同一支程式走 http 連續 400 次都沒發生，正式網站是 https。 */
  let server, M;
  test.beforeAll(async () => {
    const ROOT = path.resolve(__dirname, '..'), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
    server = http.createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html', file = path.join(ROOT, rel);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(fs.readFileSync(file));
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r)); M = `http://127.0.0.1:${server.address().port}/mobile.html`;
  });
  test.afterAll(async () => { await new Promise(r => server.close(r)); });
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const openM = async page => { await page.goto(M); await expect(page.locator('#punchBtn')).toBeVisible(); };
  const tab = (page, t) => page.click(`[data-tab="${t}"]`);

  test('five tabs, demo notice, and no real location or camera is requested', async ({ page }) => {
    const asked = [];
    await page.addInitScript(() => {
      window.__perm = [];
      if (navigator.geolocation) { const g = navigator.geolocation.getCurrentPosition; navigator.geolocation.getCurrentPosition = (...a) => { window.__perm.push('geo'); return g.apply(navigator.geolocation, a); }; }
      if (navigator.mediaDevices) { const m = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = (...a) => { window.__perm.push('cam'); return m.apply(navigator.mediaDevices, a); }; }
    });
    await openM(page);
    await expect(page.locator('#tabs button')).toHaveText([/打卡/, /工時/, /請假/, /月曆/, /申請單/]);
    for (const b of await page.locator('#tabs button').all()) { const bb = await b.boundingBox(); expect(bb.height).toBeGreaterThanOrEqual(44); expect(bb.width).toBeGreaterThanOrEqual(44); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.locator('.demo')).toContainText('虛構');
    await expect(page.locator('#loc')).toContainText('位置只給後台看');          // 員工手機介面不顯示位置（10/20）
    await expect(page.locator('#view')).not.toContainText(/📍|\d+\.\d+\.\d+\.\d+/);
    await page.click('#punchBtn');
    expect(await page.evaluate(() => window.__perm)).toEqual(asked);
  });

  test('punch in, punch out, survives reload, and can be cleared', async ({ page }) => {
    await openM(page);
    await expect(page.locator('#punchBtn')).toContainText('上班打卡');
    await page.click('#punchBtn');
    await expect(page.locator('.toast')).toContainText('上班打卡完成');
    await expect(page.locator('#punchBtn')).toContainText('下班打卡');
    await page.reload();                                                    // 資料存在手機本機
    await expect(page.locator('#punchBtn')).toContainText('下班打卡');
    await page.click('#punchBtn');
    await expect(page.locator('.punch[disabled]')).toContainText('今日已完成');
    await page.click('#undoPunch');
    await expect(page.locator('#punchBtn')).toContainText('上班打卡');
  });

  test('overtime form validates, computes hours (also across midnight) and lists the request', async ({ page }) => {
    await openM(page);
    await tab(page, 'hours');
    await page.click('#otForm .btn');
    await expect(page.locator('#otErr')).toContainText('請填寫事由');
    await page.fill('#otWhy', '個案家屬臨時需要協助');
    await page.click('#otForm .btn');
    await expect(page.locator('.toast')).toContainText('加班單已送出');
    await expect(page.locator('#view')).toContainText('個案家屬臨時需要協助');
    await expect(page.locator('#view')).toContainText('2 小時 0 分');   // 加班時數用小時＋分鐘（12/9）
    await page.fill('#otFrom', '22:00'); await page.fill('#otTo', '01:00'); await page.fill('#otWhy', '夜間支援');
    await page.click('#otForm .btn');
    await expect(page.locator('#view')).toContainText('3 小時 0 分');
    await expect(page.locator('.stat', { hasText: '待簽核申請' }).locator('.v')).toHaveText('2');
  });

  test('missed-punch request and leave request, including validation and withdraw', async ({ page }) => {
    await openM(page);
    await tab(page, 'hours');
    await page.click('[data-hv="fix"]');
    await page.click('#fixForm .btn');
    await expect(page.locator('#fxErr')).toContainText('請填寫事由');
    await page.fill('#fxWhy', '手機沒電');
    await page.click('#fixForm .btn');
    await expect(page.locator('.toast')).toContainText('補刷卡已送出');
    await tab(page, 'leave');
    await page.fill('#lvWhy', '回診');
    await page.fill('#lvFrom', '2026-10-20'); await page.fill('#lvTo', '2026-10-19');
    await page.click('#lvForm .btn');
    await expect(page.locator('#lvErr')).toContainText('結束日期不能早於開始日期');
    await page.fill('#lvTo', '2026-10-20');
    await page.click('#lvForm .btn');
    await expect(page.locator('.toast')).toContainText('請假已送出');
    await expect(page.locator('#view')).toContainText('回診');
    await expect(page.locator('.stat', { hasText: '特休' }).locator('.v')).toHaveText('4天');   // 40 小時 − 待簽核 8 小時 = 32 小時，用天＋小時顯示
    await page.click('[data-withdraw]');
    await expect(page.locator('.chip', { hasText: '已撤回' })).toHaveCount(1);
  });

  test('leave: days+hours display, live preview, and guards (weekend, too many hours, same-day overlap)', async ({ page }) => {
    await openM(page);
    await tab(page, 'leave');
    await expect(page.locator('#annualLeft')).toHaveText('5天');                       // 40 小時
    await page.fill('#lvH', '10'); await expect(page.locator('#lvCalc')).toContainText('1天2小時');
    await page.fill('#lvH', '4'); await expect(page.locator('#lvCalc')).toContainText('4小時');
    await page.fill('#lvWhy', '測試');
    await page.fill('#lvFrom', '2026-10-24'); await page.fill('#lvTo', '2026-10-25'); await page.fill('#lvH', '8');   // 六、日
    await page.click('#lvForm .btn'); await expect(page.locator('#lvErr')).toContainText('休息日');
    await page.fill('#lvFrom', '2026-10-20'); await page.fill('#lvTo', '2026-10-20'); await page.fill('#lvH', '9');
    await page.click('#lvForm .btn'); await expect(page.locator('#lvErr')).toContainText('上班時數');
    await page.fill('#lvH', '6'); await page.click('#lvForm .btn');
    await expect(page.locator('.toast')).toContainText('請假已送出');
    await expect(page.locator('#view')).toContainText('・6小時');
    await page.fill('#lvFrom', '2026-10-20'); await page.fill('#lvTo', '2026-10-20'); await page.fill('#lvH', '4'); await page.fill('#lvWhy', '第二張');
    await page.click('#lvForm .btn'); await expect(page.locator('#lvErr')).toContainText('已經有假單');
    await page.fill('#lvH', '2'); await page.click('#lvForm .btn');                       // 6 + 2 = 8，剛好
    await expect(page.locator('.toast')).toContainText('請假已送出');
  });

  test('overtime guards: future date, overlap (incl. past midnight), 46 h monthly cap', async ({ page }) => {
    await openM(page);
    await tab(page, 'hours');
    await expect(page.locator('#otDate')).toHaveAttribute('max', /\d{4}-\d{2}-\d{2}/);
    await page.fill('#otWhy', '測試');
    await page.evaluate(() => { document.getElementById('otDate').value = '2099-01-01'; });
    await page.click('#otForm .btn'); await expect(page.locator('#otErr')).toContainText('預先加班單');
    await page.evaluate(d => { document.getElementById('otDate').value = d; }, await page.evaluate(() => todayStr()));
    await page.fill('#otFrom', '22:00'); await page.fill('#otTo', '02:00'); await page.click('#otForm .btn');
    await expect(page.locator('.toast')).toContainText('加班單已送出');
    await page.fill('#otWhy', '重疊'); await page.fill('#otFrom', '23:00'); await page.fill('#otTo', '23:30');
    await page.click('#otForm .btn'); await expect(page.locator('#otErr')).toContainText('時段重疊');
    await page.fill('#otFrom', '08:00'); await page.fill('#otTo', '20:00');                 // 12 小時；本月先放 47 小時（避開今天，免得變成重疊）
    await page.evaluate(() => { const t = todayStr(), m = t.slice(0, 7), days = ['01', '02', '03', '04', '05'].filter(d => m + '-' + d !== t).slice(0, 4), hs = [12, 12, 12, 11]; S.ot = days.map((d, i) => ({ date: m + '-' + d, from: '08:00', to: '20:00', hours: hs[i], reason: 'x', status: '待簽核' })); });
    await page.click('#otForm .btn'); await expect(page.locator('#otErr')).toContainText('46');
  });

  test('a double tap on the punch button records one punch, not a punch-in followed by an instant punch-out', async ({ page }) => {
    await openM(page);
    await page.locator('#punchBtn').dblclick();
    const segs = await page.evaluate(() => Object.values(S.punches).flatMap(r => r.segs).filter(g => g.in === hm(now())));
    expect(segs).toHaveLength(1); expect(segs[0].out).toBeUndefined();                              // 只有「上班」，沒有同一分鐘的「下班」
    await expect(page.locator('.toast')).toHaveCount(1);
  });

  test('when the phone cannot store the punch, the person is told instead of seeing a success message', async ({ page }) => {
    await openM(page);
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('quota'); }; });
    await page.click('#punchBtn');
    await expect(page.locator('.toast')).toContainText('這筆打卡沒有存下來');
    await expect(page.locator('.toast')).not.toContainText('打卡完成');
  });

  test('the phone clock and the punch confirmation show hours and minutes only, no seconds', async ({ page }) => {
    await openM(page);
    await expect(page.locator('#clk')).toHaveText(/^\d{2}:\d{2}$/);
    await page.click('#punchBtn');
    await expect(page.locator('.toast')).toContainText(/打卡完成 \d{2}:\d{2}$|打卡完成 \d{2}:\d{2}（/);
    await page.waitForTimeout(1300);
    await expect(page.locator('#clk')).toHaveText(/^\d{2}:\d{2}$/);                                  // 時鐘每秒更新後仍然沒有秒
  });

  test('requests tab: forms validate, path preview, list with due/overdue, withdraw and close', async ({ page }) => {
    await openM(page);
    await tab(page, 'biz');
    await expect(page.locator('#view')).toContainText('日照社工');
    await expect(page.locator('[data-biz="Q1"] .chip', { hasText: '已核准' })).toHaveCount(1);
    await expect(page.locator('[data-biz="Q2"]')).toContainText(/逾期 \d+ 天/);          // 示範單：8 天前送出、期限 3 天
    await page.click('#bizForm .btn'); await expect(page.locator('#bizErr')).toContainText('請填寫對象');
    await page.fill('#bz_who', '示範對象'); await page.fill('#bz_amount', '-5');
    await page.click('#bizForm .btn'); await expect(page.locator('#bizErr')).toContainText('金額');
    await page.fill('#bz_amount', '12000'); await page.click('#bizForm .btn');
    await expect(page.locator('.toast')).toContainText('報價單已送出');
    await expect(page.locator('[data-biz="Q3"]')).toContainText('NT$ 12,000');
    await expect(page.locator('[data-biz="Q3"]')).not.toContainText('逾期');
    await page.click('[data-bk="trip2"]');
    await page.fill('#bz_dest', '台北'); await page.fill('#bz_amount', '1000'); await page.fill('#bz_note', '開會');
    await page.fill('#bz_from', '2026-10-20'); await page.fill('#bz_to', '2026-10-19');
    await page.click('#bizForm .btn'); await expect(page.locator('#bizErr')).toContainText('返回日不能早於出發日');
    await page.fill('#bz_to', '2026-10-20'); await page.click('#bizForm .btn');
    await expect(page.locator('.toast')).toContainText('出差申請已送出');
    await page.click('[data-bk="zero"]'); await page.click('#bizForm .btn'); await expect(page.locator('#bizErr')).toContainText('請填寫對象');
    await page.click('[data-bizwd="Q3"]'); await expect(page.locator('[data-biz="Q3"] .chip', { hasText: '已抽單' })).toHaveCount(1);
    await page.click('[data-bizclose="Q1"]'); await expect(page.locator('[data-biz="Q1"] .chip', { hasText: '已結案' })).toHaveCount(1);
    await page.reload(); await tab(page, 'biz');
    await expect(page.locator('[data-biz="Q4"]')).toContainText('出差申請');          // 存在手機本機
    await expect(page.locator('[data-biz="Q1"] .chip', { hasText: '已結案' })).toHaveCount(1);
  });

  test('manager mode: switch identity, approve / reject (reason required), multi-step requests, and it survives reload', async ({ page }) => {
    await openM(page);
    await page.click('#roleBtn');
    await expect(page.locator('#hName')).toHaveText('示範主管'); await expect(page.locator('#tabs button')).toHaveText([/待簽核（4）/, /已處理/]);
    await expect(page.locator('[data-team="T1"]')).toContainText('王小明'); await expect(page.locator('[data-team="T4"]')).toContainText(/逾期 \d+ 天/);
    await expect(page.locator('[data-team="T5"]')).toHaveCount(0);                        // 已簽到「管理者」，不是主管這一關
    await expect(page.locator('#view')).toContainText('不能簽自己的單');
    await page.click('[data-no="T1"]'); await expect(page.locator('#re_T1')).toContainText('駁回一定要寫理由');   // 駁回必填理由
    await page.fill('#rj_T1', '當天人力不足'); await page.click('[data-no="T1"]');
    await expect(page.locator('.toast')).toContainText('已駁回'); await expect(page.locator('[data-team="T1"]')).toHaveCount(0);
    await page.click('[data-ok="T2"]'); await page.click('[data-ok="T3"]');
    await page.click('[data-ok="T4"]');                                                   // 多關：簽完這一關還要往上，所以離開待簽核但不是「已核准」
    await expect(page.locator('#tabs button').first()).toHaveText(/待簽核（0）/);
    await page.click('[data-tab="done"]');
    await expect(page.locator('[data-team="T1"]')).toContainText('駁回理由：當天人力不足'); await expect(page.locator('[data-team="T1"] .chip', { hasText: '已駁回' })).toHaveCount(1);
    await expect(page.locator('[data-team="T2"] .chip', { hasText: '已核准' })).toHaveCount(1);
    await expect(page.locator('[data-team="T4"]')).toContainText('目前在「管理者」'); await expect(page.locator('[data-team="T5"]')).toBeVisible();
    await page.reload(); await expect(page.locator('#hName')).toHaveText('示範主管'); await page.click('[data-tab="done"]');
    await expect(page.locator('[data-team="T2"] .chip', { hasText: '已核准' })).toHaveCount(1);
    await page.click('#roleBtn'); await expect(page.locator('#hName')).toHaveText('示範員工'); await expect(page.locator('#tabs button')).toHaveCount(5);   // 切回員工
    await expect(page.locator('#punchBtn')).toBeVisible();
  });

  test('manager mode: rejecting a multi-step request marks the step and the request, and it cannot be approved again', async ({ page }) => {
    await openM(page); await page.click('#roleBtn');
    await page.fill('#rj_T4', '金額要再確認'); await page.click('[data-no="T4"]');
    await page.click('[data-tab="done"]');
    const c = page.locator('[data-team="T4"]');
    await expect(c.locator('.chip', { hasText: '已駁回' })).toHaveCount(1); await expect(c).toContainText('✗ 日照主管（業務負責人）'); await expect(c).toContainText('駁回理由：金額要再確認');
    await expect(c.locator('[data-ok], [data-no]')).toHaveCount(0);                      // 已處理的單不能再按核准或駁回
    await expect(page.locator('[data-team="T4"] .chip', { hasText: '逾期' })).toHaveCount(0);   // 駁回後不再算逾期
  });

  test('missed punch: days with a missing punch are listed, picked from a dropdown, and refused when future or already filed', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-17T10:00:00') });
    await page.goto(M); await expect(page.locator('#punchBtn')).toBeVisible();
    await page.evaluate(() => { S.punches['2026-12-15'] = { segs: [{ in: '08:00' }], shift: 'normal' }; S.punches['2026-12-14'] = { segs: [{ in: '08:00', out: '17:00' }], shift: 'normal' }; S.leave.push({ type: '事假', from: '2026-12-16', to: '2026-12-16', hours: 8, reason: 'x', status: '待簽核' }); save(); });
    await tab(page, 'hours'); await page.click('[data-hv="fix"]');
    const opts = await page.locator('#fxPick option').allTextContents();
    expect(opts).toContain('12/15（二）下班卡'); expect(opts.join()).not.toContain('12/14（一）'); expect(opts.join()).not.toContain('12/16（三）');   // 打滿卡的日子與請假日不列
    expect(opts.join()).not.toContain('12/12'); expect(opts.join()).not.toContain('12/17');                                                         // 週末與今天不列
    await expect(page.locator('#fxOther')).toBeHidden();
    await page.selectOption('#fxPick', '2026-12-15|下班'); await expect(page.locator('#fxTime')).toHaveValue('17:00');
    await page.click('#fixForm .btn'); await expect(page.locator('#fxErr')).toContainText('請填寫事由');
    await page.fill('#fxWhy', '忘記打卡'); await page.click('#fixForm .btn');
    await expect(page.locator('.toast')).toContainText('補刷卡已送出');
    expect(await page.locator('#fxPick option').allTextContents()).not.toContain('12/15（二）下班卡');   // 已送出的不再列
    await page.selectOption('#fxPick', 'other'); await expect(page.locator('#fxOther')).toBeVisible();
    await page.fill('#fxWhy', '重複'); await page.fill('#fxDate', '2026-12-15'); await page.selectOption('#fxKind', '下班'); await page.fill('#fxTime', '17:00');
    await page.click('#fixForm .btn'); await expect(page.locator('#fxErr')).toContainText('已經有補刷卡申請');          // 同一天同類別不能重複
    await page.evaluate(() => { document.getElementById('fxDate').value = '2027-01-05'; });
    await page.click('#fixForm .btn'); await expect(page.locator('#fxErr')).toContainText('不能選還沒到的日期');
    await page.fill('#fxDate', '2026-12-15'); await page.selectOption('#fxKind', '上班');                                   // 同一天、另一類別：可以
    await page.click('#fixForm .btn'); await expect(page.locator('.toast')).toContainText('補刷卡已送出');
  });

  test('manager mode: filter by type, tick several and approve them at once without wiping typed reasons', async ({ page }) => {
    await openM(page); await page.click('#roleBtn');
    await expect(page.locator('#batchOk')).toBeDisabled(); await expect(page.locator('#batchN')).toHaveText('已選 0 張');
    await page.click('[data-mf="leave"]'); await expect(page.locator('[data-team]')).toHaveCount(1); await expect(page.locator('[data-team="T1"]')).toBeVisible();
    await page.click('[data-mf="all"]'); await expect(page.locator('[data-team]')).toHaveCount(4);
    await page.fill('#rj_T2', '先寫好的理由'); await page.locator('[data-pick="T1"]').check();
    await expect(page.locator('#batchN')).toHaveText('已選 1 張'); await expect(page.locator('#rj_T2')).toHaveValue('先寫好的理由');   // 勾選不重畫，不會洗掉別張單打的字
    await page.click('[data-mf="ot"]'); await expect(page.locator('#batchN')).toHaveText('已選 0 張');                              // 換類別：被藏起來的勾選清掉
    await page.click('[data-mf="all"]'); await page.click('#pickAll'); await expect(page.locator('#batchN')).toHaveText('已選 4 張');
    await page.fill('#rj_T3', '另一張的理由'); await page.click('#pickAll'); await expect(page.locator('#batchN')).toHaveText('已選 0 張'); await page.click('#pickAll');
    await expect(page.locator('#rj_T3')).toHaveValue('另一張的理由');                                                               // 全選也不重畫
    await page.click('#batchOk'); await expect(page.locator('.toast')).toContainText('已核准 4 張');
    await expect(page.locator('#tabs button').first()).toHaveText(/待簽核（0）/);
    await page.click('[data-tab="done"]');
    for (const id of ['T1', 'T2', 'T3']) await expect(page.locator(`[data-team="${id}"] .chip`, { hasText: '已核准' })).toHaveCount(1);
    await expect(page.locator('[data-team="T4"]')).toContainText('目前在「管理者」');                                           // 申請單逐層簽：簽完這一關就往上，不會直接核准
  });

  test('manager mode: no sideways scrolling and tap targets are at least 44px at 320 and 390 wide', async ({ page }) => {
    for (const w of [320, 390]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.goto(M); await expect(page.locator('#roleBtn')).toBeVisible();
      if (await page.locator('#hName').textContent() !== '示範主管') await page.click('#roleBtn');
      for (const t of ['appr', 'done']) {
        await page.click(`[data-tab="${t}"]`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        for (const b of await page.locator('button, input:not([type=checkbox]), label.pick, a').all()) { if (!(await b.isVisible())) continue; const bb = await b.boundingBox(); expect(bb.height, `${t}@${w}`).toBeGreaterThanOrEqual(43.5); }   // 勾選框本身 28px，但整列（label）要夠大
      }
    }
  });

  test('calendar: statuses have text (not colour only), tapping a day shows its record', async ({ page }) => {
    await openM(page);
    await tab(page, 'cal');
    await expect(page.locator('.cal .h')).toHaveCount(7);
    const labels = await page.locator('[data-day] i').allInnerTexts();
    expect(labels.some(x => x === '休')).toBe(true);                         // 週末有文字標示
    await page.locator('[data-day]').nth(0).click();
    await expect(page.locator('#view')).toContainText('狀態');
    await expect(page.locator('[data-day].sel')).toHaveCount(1);
  });

  test('Chinese (Zhuyin) composition in a reason box is not interrupted by the clock or re-render', async ({ page }) => {
    await openM(page);
    await tab(page, 'hours');
    await page.focus('#otWhy');
    await page.evaluate(() => { window.__n = document.getElementById('otWhy'); });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.imeSetComposition', { text: 'ㄓㄨㄥ', selectionStart: 3, selectionEnd: 3 });
    await page.waitForTimeout(2200);                                         // 時鐘跳了兩次以上
    expect(await page.evaluate(() => document.activeElement === window.__n && document.body.contains(window.__n))).toBe(true);
    await cdp.send('Input.insertText', { text: '中文' });
    await expect(page.locator('#otWhy')).toHaveValue('中文');
  });

  test('no sideways scrolling and every tap target is at least 44px at common phone widths', async ({ page }) => {
    for (const w of [320, 360, 390, 430]) {
      await page.setViewportSize({ width: w, height: 800 });
      await openM(page);
      for (const t of ['punch', 'hours', 'leave', 'cal']) {
        await tab(page, t);
        const r = await page.evaluate(() => ({
          over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          small: [...document.querySelectorAll('button,select,input:not([type=hidden]),textarea,a')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && !e.classList.contains('blank') && b.height < 43.5; }).map(e => e.id || e.className || e.tagName)
        }));
        expect(r.over, `${w}px ${t} overflows`).toBeLessThanOrEqual(1);
        expect(r.small, `${w}px ${t} small targets`).toEqual([]);
      }
    }
  });

  test('theme button cycles auto → day → night and shares the portal preference', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openM(page);
    await page.click('#themeBtn'); await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.click('#themeBtn'); await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(() => localStorage.getItem('zx-theme'))).toBe('dark');
    await page.click('#themeBtn'); await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
  });

  test('install files: manifest, icons of the right size, service worker and iOS tags', async () => {
    const root = path.resolve(__dirname, '..');
    const mf = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
    expect(mf.display).toBe('standalone');
    expect(mf.start_url).toBe('mobile.html');
    expect(mf.lang).toBe('zh-Hant');
    const purposes = mf.icons.map(i => i.purpose);
    expect(purposes).toEqual(expect.arrayContaining(['any', 'maskable']));
    for (const ic of mf.icons) {
      const buf = fs.readFileSync(path.join(root, ic.src));
      expect(buf.subarray(1, 4).toString()).toBe('PNG');
      const [w, h] = ic.sizes.split('x').map(Number);
      expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([w, h]);
    }
    const apple = fs.readFileSync(path.join(root, 'icons/apple-touch-icon.png'));
    expect([apple.readUInt32BE(16), apple.readUInt32BE(20)]).toEqual([180, 180]);
    const html = fs.readFileSync(path.join(root, 'mobile.html'), 'utf8');
    for (const s of ['rel="manifest"', 'rel="apple-touch-icon"', 'apple-mobile-web-app-capable', 'viewport-fit=cover', 'safe-area-inset-bottom']) expect(html).toContain(s);
    const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
    for (const f of ['mobile.html', 'manifest.webmanifest']) expect(sw).toContain(f);
    expect(html).not.toMatch(/[A-Z][12]\d{8}/);                              // 沒有身分證字號格式的字串
  });
});


test.describe('Formal org chart layout, upload formats, version and revision date', () => {
  test('formal org chart is a top-down chart that fits one screen on a normal laptop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openPortal(page);
    await go(page, 'ann', 'org');
    const chart = page.locator('.orgf');
    await expect(chart.locator('.orgf-top .orgbox')).toHaveText([/老闆/, /管理者/]);   // 上面：老闆 → 管理者
    await expect(chart.locator('.orgf-row > .orgcol')).toHaveCount(5);                 // 下面一排：共用行政 + 4 個主體單位
    await expect(chart.locator('.orgbox.unit').first()).toBeVisible();
    await expect(chart.locator('.orgf-float .orgbox.float')).toHaveCount(2);            // 跨單位主管（虛線）
    const m = await page.evaluate(() => ({ docH: document.documentElement.scrollHeight, vh: innerHeight, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
    expect(m.docH).toBeLessThanOrEqual(m.vh + 2);                                       // 不用往下捲
    expect(m.over).toBeLessThanOrEqual(1);
    // 上層在下層的上方、四家公司在同一排
    const ys = await chart.locator('.orgf-row > .orgcol > .orgbox.ent').evaluateAll(n => n.map(e => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(ys).size).toBe(1);
    const topY = await chart.locator('.orgf-top .orgbox').first().evaluate(e => e.getBoundingClientRect().top);
    expect(topY).toBeLessThan(ys[0]);
  });
  test('on a narrow screen the formal org chart stacks instead of overflowing', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPortal(page);
    await page.evaluate(() => { state.module = 'ann'; state.tab = 'org'; render(); });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(1);
  });

  test('every upload box lists the accepted formats (including HEIC), and an unsupported file is refused', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'employee');
    await go(page, 'desk', 'forms');
    await page.click('[data-dform="leave"]');
    const input = page.locator('input[type=file][data-upm="leave"]');
    await expect(input).toHaveAttribute('accept', /\.heic/);
    for (const e of ['.pdf', '.png', '.jpg', '.docx', '.xlsx']) await expect(input).toHaveAttribute('accept', new RegExp(e.replace('.', '\\.')));
    await expect(page.locator('.uphint').first()).toContainText('HEIC');
    await expect(page.locator('.uphint').first()).toContainText('PDF');
    await expect(page.locator('.uphint').first()).toContainText('大小上限待決定');
    await input.setInputFiles({ name: 'virus.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
    await expect(page.locator('.toast')).toContainText('不接受 .exe');
    await expect(page.locator('[data-mflist="leave"] li')).toHaveCount(0);
    await input.setInputFiles({ name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer: Buffer.from('x') });
    await expect(page.locator('[data-mflist="leave"] li')).toHaveCount(1);              // iPhone 照片可以選
  });
  test('the 仁寶 import says it reads only .xlsx and explains other formats', async ({ page }) => {
    await openPortal(page);
    await go(page, 'svc', 'case');
    await expect(page.locator('#view')).toContainText('只收 .xlsx');
    await page.setInputFiles('#svcFile', { name: 'old.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from('x') });
    await expect(page.locator('#svcMsg')).toContainText('只收 .xlsx');
  });

  test('version is v3.5 and the footer shows the revision date, not the demo date', async ({ page }) => {
    await openPortal(page);
    await expect(page.locator('.brand')).toContainText('v3.5');
    const foot = page.locator('.rail-foot');
    await expect(foot).toContainText('v3.5');
    await expect(foot).toContainText('修訂');
    await expect(foot).toContainText(/\d{4}-\d{2}-\d{2}/);
    await expect(foot).not.toContainText('展示日期');
    await go(page, 'set');
    await expect(page.locator('#view')).toContainText('修訂日期');
    await expect(page.locator('#view')).toContainText('v3.5');
    const rev = await page.evaluate(() => [APP_VERSION, APP_REVISION]);
    expect(rev[0]).toBe('3.5');
    expect(rev[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  test('guide, index and mobile app show the same version and a revision date', async ({ page }) => {
    for (const f of ['guide.html', 'index.html']) {
      await page.goto('file://' + path.resolve(__dirname, '../' + f));
      await expect(page.locator('body')).toContainText('v3.5');
      await expect(page.locator('[data-rev]').first()).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
    }
    await page.goto('file://' + path.resolve(__dirname, '../mobile.html'));
    await expect(page.locator('#ver')).toContainText(/v3\.5・修訂 \d{4}-\d{2}-\d{2}/);
  });
  test('the deploy workflow stamps the revision date from the last commit', async () => {
    const w = fs.readFileSync(path.resolve(__dirname, '../.github/workflows/deploy.yml'), 'utf8');
    expect(w).toContain('APP_REVISION');
    expect(w).toContain('data-rev');
    expect(w).toContain('Asia/Taipei');
  });
});

test.describe('仁寶 import accepts .csv', () => {
  const CSV = '案號,服務項目類別,項目服務次數,居服員姓名,服務日期,服務時間長度(分)\r\nT-001,陪伴服務,1,測試員甲,2026/10/5,60\r\nT-002,"協助沐浴,洗頭",1,測試員乙,2026-10-06,90\r\n';
  const BIG5_B64 = 'rte4uSyqQbDItrWl2MP+p08strWl2KpBsMimuLzGLKl+qkGt+6ltplcsqkGwyKTptMEsqkGwyK7JtqGq+KvXKKTAKQ0KVC0wMDEss62m8apBsMgsMSy0+rjVrful0iwyMDI2LzEwLzUsNjANClQtMDAyLCKo86dVqE6vRCysfsBZIiwxLLT6uNWt+6RBLDIwMjYtMTAtMDYsOTANCg==';
  const openCase = async page => { await openPortal(page); await go(page, 'svc', 'case'); };
  const expectSummary = async page => {
    const v = page.locator('#view');
    await expect(v).toContainText('服務人數：2');
    await expect(v).toContainText('服務紀錄：2');
    await expect(v).toContainText('居服員：2');
    await expect(v).toContainText('總工時：2小時30分');                      // 150 分鐘
    await expect(v).toContainText('協助沐浴,洗頭');                    // 引號裡的逗號不會把欄位切開
    await expect(v.locator('tbody tr', { hasText: '測試員甲' })).toContainText('1小時');
  };
  test('UTF-8 csv with BOM, CRLF, quoted commas and slash dates', async ({ page }) => {
    await openCase(page);
    await expect(page.locator('#svcFile')).toHaveAttribute('accept', /\.csv/);
    await expect(page.locator('#view')).toContainText('.csv');
    await page.setInputFiles('#svcFile', { name: 'sample.csv', mimeType: 'text/csv', buffer: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(CSV, 'utf8')]) });
    await expectSummary(page);
  });
  test('Big5 csv (what Excel saves on Traditional Chinese Windows) reads correctly', async ({ page }) => {
    await openCase(page);
    await page.setInputFiles('#svcFile', { name: 'sample-big5.csv', mimeType: 'text/csv', buffer: Buffer.from(BIG5_B64, 'base64') });
    await expectSummary(page);
  });
  test('a csv without the required columns gives the same clear message', async ({ page }) => {
    await openCase(page);
    await page.setInputFiles('#svcFile', { name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\r\n1,2\r\n', 'utf8') });
    await expect(page.locator('#svcMsg')).toContainText('找不到表頭');
  });
  test('.xls and other formats are still refused with a pointer to .xlsx / csv', async ({ page }) => {
    await openCase(page);
    await page.setInputFiles('#svcFile', { name: 'old.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from('x') });
    await expect(page.locator('#svcMsg')).toContainText('只收 .xlsx 和 .csv');
  });
});


test.describe('v3.2 section in the guide', () => {
  test('records the csv support, upload formats and revision date, with a table of import formats', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide-archive.html'));   // 已退役，在歷史紀錄頁
    const sec = page.locator('#newv32');
    await expect(sec.locator('h2')).toContainText('v3.2 更新（10/19）');
    for (const s of ['.csv', 'Big5', 'HEIC', '修訂日期', '傘狀圖', '找不到表頭', '服務個案數']) await expect(sec).toContainText(s);
    await expect(sec.locator('tbody tr')).toHaveCount(4);
    await expect(page.locator('.toc a[href="#newv32"]')).toBeVisible();
  });
});


test.describe('To-do grid, employee column filters, org chart with directory', () => {
  test('to-do page lays its tables out side by side and fits one screen', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openPortal(page);
    await setRole(page, 'hr');
    await page.click('#todoBtn');
    const cards = page.locator('.todocard');
    expect(await cards.count()).toBeGreaterThanOrEqual(4);
    const tops = await cards.evaluateAll(n => n.map(e => Math.round(e.getBoundingClientRect().top)));
    expect(tops.filter(t => t === tops[0]).length).toBeGreaterThanOrEqual(2);          // 同一排至少兩張卡
    await expect(page.locator('.todotbl').first()).toBeVisible();
    const m = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, vh: innerHeight }));
    expect(m.h).toBeLessThanOrEqual(m.vh + 2);                                           // 不用往下捲
    expect(await page.locator('.todotbl tbody tr').count()).toBeGreaterThan(8);          // 一頁看到多筆
  });

  test('employee records: every row is one line and each column has its own filter', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openPortal(page);
    await go(page, 'hr', 'emp');
    const hs = await page.locator('.emptable tbody tr').evaluateAll(n => n.map(e => Math.round(e.getBoundingClientRect().height)));
    expect(Math.max(...hs)).toBeLessThan(46);                                            // 一行（不換行）
    await expect(page.locator('.emptable tr.filters [data-cf]')).toHaveCount(8);          // 8 欄有篩選（月薪欄人資才有）
    const all = await page.locator('.emptable tbody tr').count();
    await page.selectOption('[data-cf="unit"]', { index: 2 });
    const byUnit = await page.locator('.emptable tbody tr').count();
    expect(byUnit).toBeGreaterThan(0); expect(byUnit).toBeLessThan(all);
    await page.selectOption('[data-cf="type"]', 'part');                                  // 兩個欄位一起篩
    expect(await page.locator('.emptable tbody tr').count()).toBeLessThanOrEqual(byUnit);
    await page.click('[data-cf-clear]');
    expect(await page.locator('.emptable tbody tr').count()).toBe(all);
    await page.fill('[data-cf="id"]', 'a00');
    expect(await page.locator('.emptable tbody tr').count()).toBeLessThan(all);
    await expect(page.locator('.emptable tbody tr').first().locator('td').first()).toContainText('A00');
  });
  test('employee records: Zhuyin typing in a column filter is not interrupted; pay filter only for roles that see pay', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'hr');
    await go(page, 'hr', 'emp');
    const same = await page.evaluate(() => {
      const i = document.querySelector('[data-cf="name"]'); i.focus();
      i.dispatchEvent(new CompositionEvent('compositionstart'));
      i.value = '護'; i.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }));
      return document.querySelector('[data-cf="name"]') === i;                            // 組字中不重畫
    });
    expect(same).toBe(true);
    await page.evaluate(() => { const i = document.querySelector('[data-cf="name"]'); i.value = '護理師'; i.dispatchEvent(new CompositionEvent('compositionend')); });
    expect(await page.locator('.emptable tbody tr').count()).toBeGreaterThan(0);
    await expect(page.locator('.emptable tr.filters [data-cf="pay"]')).toHaveCount(1);   // 人資看得到月薪，所以有月薪篩選
    await setRole(page, 'daydir');
    await go(page, 'hr', 'emp');
    await expect(page.locator('.emptable tr.filters [data-cf="pay"]')).toHaveCount(0);
  });

  test('org chart and directory are one page: click a person for extension, phone, mobile and email', async ({ page }) => {
    await openPortal(page);
    await go(page, 'perm', 'orgfn');
    await expect(page.locator('[data-tab="dir"]')).toHaveCount(0);
    await page.locator('.leaf[data-node="A002"]').click();
    const card = page.locator('.contactcard');
    await expect(card).toContainText('分機');
    await expect(card.locator('a[href^="tel:"]')).toHaveCount(2);                          // 電話、手機
    await expect(card.locator('a[href^="mailto:"]')).toHaveCount(1);
    await expect(card.locator('a[href^="mailto:"]')).toContainText('@');
    await card.locator('[data-contact-open]').click();                                    // 完整人事資料
    await expect(drawer(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await page.evaluate(() => { state.contactId = null; render(); });
    await expect(page.locator('.contactcard')).toHaveCount(0);
    await page.fill('#orgQ', '司機');
    expect(await page.locator('.leaf.hit').count()).toBeGreaterThan(0);                   // 符合的標出來
    expect(await page.locator('.leaf.dim').count()).toBeGreaterThan(0);                   // 其他變淡
  });
  test('the contact card follows scope and the mobile-number right', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'employee');
    await go(page, 'perm', 'orgfn');
    const mobileOk = await page.evaluate(() => can('mobile'));
    await page.locator('.leaf[data-node="A002"]').click();                                // 同一家公司的同仁
    const card = page.locator('.contactcard');
    await expect(card).toBeVisible();
    await expect(card.locator('a[href^="mailto:"]')).toHaveCount(1);
    await expect(card.locator('a[href^="tel:"]')).toHaveCount(mobileOk ? 2 : 1);          // 沒有手機權限就只有公司電話
    if (!mobileOk) await expect(card.locator('.lock')).toContainText('僅人資');
    await page.locator('.leaf[data-node="B001"]').click();                                // 別家公司的同仁：只看得到職位
    await expect(page.locator('.contactcard')).toContainText('不在您目前的資料範圍內');
    await expect(page.locator('.contactcard a[href^="mailto:"]')).toHaveCount(0);
  });
});


test.describe('v3.3: org chart V3 approval levels and cloud plan comparison', () => {
  test('approval levels from org chart V3: five chains that all end at the manager and the owner, positions only', async ({ page }) => {
    await openPortal(page);
    await go(page, 'fin', 'proc');
    const card = page.locator('#apV3');
    await expect(card.locator('h2')).toContainText('組織圖 V3 的簽核層級');
    const chains = await card.locator('.blkchain').evaluateAll(n => n.map(c => [...c.querySelectorAll('.blk')].map(b => b.textContent.trim())));
    expect(chains).toHaveLength(5);
    for (const c of chains) expect(c.slice(-2)).toEqual(['管理者', '老闆']);                // 每一條都到管理者，再到老闆
    expect(chains[0]).toEqual(['居服員', '居家服務督導', '居服主管（業務負責人）', '管理者', '老闆']);
    expect(chains[1]).toEqual(['照服員、司機', '日照社工', '日照主管（業務負責人）', '管理者', '老闆']);
    expect(chains[3]).toEqual(['教育訓練專員', 'HR（人資主管）', '管理者', '老闆']);
    expect(chains[4]).toEqual(['會計', '管理者', '老闆']);
    await expect(card.locator('tbody tr')).toHaveCount(5);                                 // 5 個機構的主管位置
    const allowed = new Set(['居服員', '居家服務督導', '居服主管（業務負責人）', '管理者', '老闆', '照服員、司機', '日照社工', '日照主管（業務負責人）', 'A個管', 'A個管主管', '教育訓練專員', 'HR（人資主管）', '會計']);
    for (const c of chains) for (const b of c) expect(allowed.has(b), `unexpected block ${b}`).toBe(true);   // 只有職位，沒有人名
    await expect(card).toContainText('各表單');
    await expect(card).toContainText('只放職位');
  });
  test('cloud plan comparison: both tables, a head-count calculator, and the reminders', async ({ page }) => {
    await openPortal(page);
    await go(page, 'doc', 'sysinfo');
    const card = page.locator('#cloudCmp');
    await expect(card.locator('h2')).toContainText('雲端方案比較');
    await expect(card).toContainText('價格未查證');
    for (const s of ['Lightsail', 'Compute Engine', 'App Service', '彰化', 'Business Starter', 'Business Standard', 'SharePoint', '2026/7/1']) await expect(card).toContainText(s);
    await expect(card.locator('#cloudOut')).toContainText('US$2,100');                      // 300 人 × US$7
    await expect(card.locator('#cloudOut')).toContainText('US$4,200');                      // 300 人 × US$14
    await card.locator('#cloudForm [name=n]').fill('2000');
    await expect(card.locator('#cloudOut')).toContainText('US$28,000');                     // 2,000 人 × US$14
    await expect(card.locator('#cloudOut')).toContainText('US$336,000');                    // 一年
    await expect(card).toContainText('全公司共用');                                          // 我的提醒：空間算法請確認
    await expect(card).toContainText('居服員都要帳號');
  });
  test('the guide records the 20 Oct update and the repaired agenda table', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide-archive.html'));   // 已退役，在歷史紀錄頁
    const sec = page.locator('#newv33');
    await expect(sec.locator('h2')).toContainText('v3.3 更新（10/20）');
    for (const s of ['組織圖 V3', '雲端方案比較', '沒有查證', '只放職位']) await expect(sec).toContainText(s);
    await expect(page.locator('.toc a[href="#newv33"]')).toBeVisible();
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    await expect(page.locator('#agenda tbody tr')).toHaveCount(6);
    await expect(page.locator('#confirm tbody tr').nth(2)).toContainText('員工編號原則');   // 待補齊清單第 3 列是員編，不是議程
    await expect(page.locator('#agenda tbody tr').nth(2)).toContainText('雲端方案比較');
  });
});


test.describe('10/20 meeting: org tree, approval forms, 仁寶 summary', () => {
  test('誠馨健康 has care attendants and drivers under day care, like the other day-care units', async ({ page }) => {
    await openPortal(page);
    await go(page, 'ann', 'org');
    const col = page.locator('.orgf-row > .orgcol').filter({ hasText: '誠馨健康股份有限公司' });
    await expect(col).toContainText('照服員、司機');
    await expect(col).toContainText('日照社工');
  });
  test('three confirmed approval forms with the same flow, and the five deck originals marked as to confirm', async ({ page }) => {
    await openPortal(page);
    await go(page, 'fin', 'proc');
    const rows = page.locator('#view table').first().locator('tbody tr');
    for (const [i, name] of ['報價單', '出差申請', '零佣金申請'].entries()) {
      await expect(rows.nth(i)).toContainText(name);
      await expect(rows.nth(i)).toContainText('已確認');
      await expect(rows.nth(i)).toContainText('依組織圖 V3 逐層往上簽');
    }
    await expect(rows.nth(3)).toContainText('採購申請');
    await expect(rows.nth(3)).toContainText('簡報原案');
  });
  const SAMPLE = [
    ['案號', '服務項目類別', '項目服務次數', '居服員姓名', '服務日期', '服務時間長度(分)', '服務單位', '服務狀態'],
    ['T-001', '陪伴服務', '1', '測試員甲', '2026-09-30', '60', '機構一', '已簽退'],
    ['T-002', '陪伴服務', '1', '測試員乙', '2026-10-02', '90', '機構一', '忘簽退'],
    ['T-002', '協助沐浴及洗頭', '1', '測試員乙', '2026-10-03', '30', '機構二', '服務未遇(新制)'],
    ['T-003', '陪伴服務', '1', '測試員甲2', '2026-10-04', '60', '機構一', '已簽退'],
  ];
  async function importRows(page, data) {
    await openPortal(page);
    await go(page, 'svc', 'case');
    const bytes = await page.evaluate(async d => Array.from(new Uint8Array(await buildXlsx(d).arrayBuffer())), data);
    await page.setInputFiles('#svcFile', { name: 's.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
    await expect(page.locator('#svcMonth')).toBeVisible();
  }
  test('summary table: people served per month and unit, forgot-sign-out rows counted, decisions listed', async ({ page }) => {
    await importRows(page, SAMPLE);
    await expect(page.locator('#svcMonth option')).toHaveText(['2026-09', '2026-10']);
    await expect(page.locator('#svcMonth')).toHaveValue('2026-10');                       // 預設最新月份
    const units = page.locator('#svcUnits tbody tr');
    await expect(units.filter({ hasText: '機構一' })).toContainText('2');                 // 10 月機構一：T-002、T-003
    await expect(units.filter({ hasText: '機構二' })).toContainText('1');
    await expect(units.filter({ hasText: '合計' })).toContainText('2');                   // 當月不重複人數 = 2（T-002 只算一次）
    await expect(units.filter({ hasText: '合計' })).toContainText('3小時');                 // (90+30+60) 分 = 3 小時：忘簽退與服務未遇都計入
    await page.selectOption('#svcMonth', '2026-09');
    await expect(page.locator('#svcUnits tbody tr', { hasText: '合計' })).toContainText('1小時');
    await expect(page.locator('#svcDecided')).toContainText('不區分結案或暫停');
    await expect(page.locator('#svcDecided')).toContainText('先計入居服員工時');
    await expect(page.locator('#svcDecided')).toContainText('姓名後加「2」');
    await expect(page.locator('#view')).toContainText('第一版以居家服務為主');
  });
  test('a name ending in the digit 2 is flagged as a same-name case for a person to check', async ({ page }) => {
    await importRows(page, SAMPLE);
    await expect(page.locator('#view tbody tr', { hasText: '測試員甲2' })).toContainText('同名同姓');
  });
});

test.describe('10/20 permissions: system admin read-only, HR and manager scopes, org chart editing', () => {
  test('system admin can view but not edit employees; HR and manager can', async ({ page }) => {
    await openPortal(page);
    await go(page, 'hr', 'emp');
    await expect(page.locator('[data-newemp]')).toBeDisabled();                       // 系統管理員：可檢視，不可修改
    await setRole(page, 'hr');
    await go(page, 'hr', 'emp');
    await expect(page.locator('[data-newemp]')).toBeEnabled();
    await setRole(page, 'manager');
    await go(page, 'hr', 'emp');
    await expect(page.locator('[data-newemp]')).toBeEnabled();                        // 管理者：幾乎全部可修改
  });
  test('manager sees everyone’s pay but cannot change payroll', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'manager');
    await go(page, 'hr', 'emp');
    await expect(empRows(page).first()).toContainText('NT$');
    expect(await page.evaluate(() => payEdit())).toBe(false);
    await go(page, 'pay', 'run');
    await expect(page.locator('#view')).toContainText('可檢視');
    await setRole(page, 'boss');
    expect(await page.evaluate(() => payEdit())).toBe(false);                          // 老闆也只能檢視
  });
  test('HR cannot change permissions but can approve and finalise leave', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'hr');
    const caps = await page.evaluate(() => ({ perms: can('perms'), approve: can('approve'), finalize: can('finalize'), ann: can('annGroup') }));
    expect(caps).toEqual({ perms: false, approve: true, finalize: true, ann: true });
    const sys = await page.evaluate(() => can('perms'));
    expect(sys).toBe(false);
  });

  test('only the manager and system admin can add or remove people on the org chart', async ({ page }) => {
    await openPortal(page);
    for (const role of ['hr', 'daydir', 'employee']) {
      await setRole(page, role);
      await go(page, 'perm', 'orgfn');
      await expect(page.locator('[data-orgedit-toggle]')).toHaveCount(0);
      await expect(page.locator('#view')).toContainText('只有管理者與系統管理員可以增減組織圖');
    }
    for (const role of ['admin', 'manager']) {
      await setRole(page, role);
      await go(page, 'perm', 'orgfn');
      await page.click('[data-orgedit-toggle]');
      await expect(page.locator('#orgAddForm')).toBeVisible();
      const before = await page.locator('.leaf').count();
      await page.selectOption('#orgAddForm [name="unit"]', 'O1');
      await page.selectOption('#orgAddForm [name="dept"]', 'day');
      await page.fill('#orgAddForm [name="label"]', '示範人員 · 照服員');
      await page.click('#orgAddForm button[type="submit"]');
      await expect(page.locator('input.leaf[data-orgedit^="X"]')).toHaveCount(1);        // 新增的在編輯模式是輸入框
      await page.locator('input.leaf[data-orgedit^="X"]').locator('xpath=following-sibling::button').click();
      await expect(page.locator('input.leaf[data-orgedit^="X"]')).toHaveCount(0);        // 刪除剛加的
      const first = page.locator('button.orgdel[data-orgdel]').first();
      const id = await first.getAttribute('data-orgdel');
      await first.click();
      await expect(page.locator(`[data-orgedit="${id}"]`)).toHaveCount(0);               // 從圖上移除（不是刪員工資料）
      expect(await page.evaluate(i => !!STAFF.find(s => s.id === i), id)).toBe(true);
      await page.click('[data-orgedit-toggle]');
      expect(await page.locator('.leaf').count()).toBeLessThan(before + 1);
      await page.evaluate(() => { state.orgHidden = []; state.orgExtra = []; state.orgEditMode = false; });
    }
  });
  test('the added person shows on the chart for everyone and is marked as a position only', async ({ page }) => {
    await openPortal(page);
    await go(page, 'perm', 'orgfn');
    await page.click('[data-orgedit-toggle]');
    await page.fill('#orgAddForm [name="label"]', '新增示範 · 司機');
    await page.click('#orgAddForm button[type="submit"]');
    await page.click('[data-orgedit-toggle]');
    await expect(page.locator('.leaf.extra', { hasText: '新增示範 · 司機' })).toBeVisible();
    await setRole(page, 'hr');
    await go(page, 'perm', 'orgfn');
    await expect(page.locator('.leaf.extra', { hasText: '新增示範 · 司機' })).toBeVisible();
  });

  test('permission matrix edit: cancel restores, save keeps', async ({ page }) => {
    await openPortal(page);
    await go(page, 'perm', 'matrix');
    await editPerms(page);
    await page.click('[data-perm="daydir|approve"]');
    await expect(page.locator('[data-perm="daydir|approve"]')).toContainText('不可');
    await page.click('[data-perm-cancel]');
    await editPerms(page);
    await expect(page.locator('[data-perm="daydir|approve"]')).toContainText('可');          // 取消後回到原本
    await page.click('[data-perm="daydir|approve"]');
    await page.click('[data-perm-save]');
    await editPerms(page);
    await expect(page.locator('[data-perm="daydir|approve"]')).toContainText('不可');        // 儲存後保留
    await page.click('[data-perm-cancel]');
  });
});

test.describe('10/20 payroll categories', () => {
  test('three pay categories: monthly staff, hourly home care workers (full and part time), drivers with monthly plus hourly', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'hr');
    const basis = await page.evaluate(() => ({
      staff: payBasis(person('A004')), hcaFull: payBasis(person('A010')), hcaPart: payBasis(person('C003')), driver: payBasis(person('A008')),
      hcaFullType: person('A010').type }));
    expect(basis).toEqual({ staff: 'monthly', hcaFull: 'hourly', hcaPart: 'hourly', driver: 'driver', hcaFullType: 'full' });
    const r = await page.evaluate(() => { const d = calcPay('B007', '2026-09'), h = calcPay('A010', '2026-09'); return {
      driverBase: d.base, driverHome: d.home, driverHasHomeLine: d.lines.some(l => /居服時薪收入/.test(l.zh)), grossAddsUp: d.gross >= d.base + d.home - d.att,
      hcaBaseLine: h.lines.find(l => l.g === 'earn').zh }; });
    expect(r.driverBase).toBe(34000);                                   // 開車：固定月薪（不分大小月）
    expect(r.driverHome).toBeGreaterThan(0);
    expect(r.driverHasHomeLine).toBe(true);                             // 居服部分另列時薪收入
    expect(r.hcaBaseLine).toBe('正常工時薪資');                          // 全職居服員也走時薪制
    await go(page, 'pay', 'run');
    const card = page.locator('#payRules');
    for (const s of ['一般員工', '居服員：誠馨綜合式', '牛津居家', '日照司機', '方案 B', '36 個碼別', '單價跟隨政府支付碼', '附設新竹縣私立誠馨綜合式服務類長期照顧服務機構', '附設新竹市私立誠芯居家長照機構', '附設私立誠芯三館綜合長照機構', '正式格式待提供']) await expect(card).toContainText(s);
    await expect(page.locator('#view tbody tr', { hasText: 'A008' }).first()).toContainText('月薪＋拆帳 B');
    await expect(page.locator('#view tbody tr', { hasText: 'A010' }).first()).toContainText('拆帳制');
  });
  test('calculator: the driver’s home-care hours and rate add a separate hourly line', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'hr');
    await go(page, 'pay', 'calc');
    await page.selectOption('#calcForm [name="empId"]', 'B007');
    await expect(page.locator('#calcForm [name="homeH"]')).toBeVisible();
    await page.fill('#calcForm [name="homeH"]', '10');
    await page.fill('#calcForm [name="homeRate"]', '220');
    await expect(page.locator('#calcOut')).toContainText('居服時薪收入');
    await expect(page.locator('#calcOut')).toContainText('10');
  });
});


test.describe('10/20 shifts and punch location (portal)', () => {
  test('HR defines shifts: three built-in shifts, validation, add and delete a custom one', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'hr');
    await go(page, 'hr', 'att');
    const card = page.locator('#shiftCard');
    await expect(card.locator('tbody tr')).toHaveCount(3);
    await expect(card).toContainText('08:00–17:00');
    await expect(card).toContainText('07:45–16:45');
    await expect(card).toContainText('共九小時，每月輪替');
    await expect(card).toContainText('早上兩小時＋下午兩小時');
    await page.fill('#shiftForm [name="zh"]', '晚班');
    await page.fill('#shiftForm [name="s1"]', '17:00'); await page.fill('#shiftForm [name="e1"]', '16:00');
    await page.click('#shiftForm button[type="submit"]');
    await expect(page.locator('#shiftErr')).toContainText('結束時間要晚於開始時間');
    await page.fill('#shiftForm [name="e1"]', '21:00');
    await page.fill('#shiftForm [name="s2"]', '22:00');                                  // 第二段只填一半
    await page.click('#shiftForm button[type="submit"]');
    await expect(page.locator('#shiftErr')).toContainText('第二段');
    await page.fill('#shiftForm [name="s2"]', '');
    await page.click('#shiftForm button[type="submit"]');
    await expect(card.locator('tbody tr')).toHaveCount(4);
    await expect(card).toContainText('17:00–21:00');
    await page.locator('[data-shiftdel]').first().click();
    await expect(card.locator('tbody tr')).toHaveCount(3);
    await expect(card.locator('[data-shiftdel]')).toHaveCount(0);                         // 內建三種不能刪
  });
  test('shift settings: manager can edit, system admin and day-care supervisor only view', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'manager');
    await go(page, 'hr', 'att');
    await expect(page.locator('#shiftForm')).toBeVisible();
    await setRole(page, 'admin');
    await go(page, 'hr', 'att');
    await expect(page.locator('#shiftCard')).toBeVisible();
    await expect(page.locator('#shiftForm')).toHaveCount(0);
    await expect(page.locator('#shiftCard')).toContainText('只有人資與管理者可以新增或刪除班別');
  });
  test('punch location (IP) is back office only: shown to HR, manager and admin, never to others, all fictional', async ({ page }) => {
    await openPortal(page);
    for (const role of ['hr', 'manager', 'admin']) {
      await setRole(page, role);
      await go(page, 'hr', 'att');
      const card = page.locator('#punchLoc');
      await expect(card).toBeVisible();
      await expect(card).toContainText('只有後台看得到');
      await expect(card).toContainText('保存五年');
      await expect(card).toContainText('不強制拍照');
      const ips = await card.locator('td.mono').allInnerTexts();
      const addrs = ips.filter(v => /^\d+\.\d+\.\d+\.\d+$/.test(v));
      expect(addrs.length).toBeGreaterThan(0);
      expect(addrs.every(v => /^(203\.0\.113|198\.51\.100)\./.test(v))).toBe(true);     // 文件保留網段，不是真實 IP
    }
    await setRole(page, 'daydir');
    await go(page, 'hr', 'att');
    await expect(page.locator('#punchLoc')).toHaveCount(0);
  });
});

test.describe('10/20 phone clock-in: shifts, offline, no location on the phone', () => {
  const M = 'file://' + path.resolve(__dirname, '../mobile.html');
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test('the shift list matches the meeting: normal, special (07:45–16:45), driver (two segments)', async ({ page }) => {
    await page.goto(M);
    await expect(page.locator('#shiftSel option')).toHaveText(['一般班', '特殊班（日照照服員）', '司機班']);
    await expect(page.locator('#view')).toContainText('08:00–17:00');
    await page.selectOption('#shiftSel', 'special');
    await expect(page.locator('#view')).toContainText('07:45–16:45');
    await expect(page.locator('#view')).toContainText('每月輪替');
    await page.selectOption('#shiftSel', 'driver');
    await expect(page.locator('#view')).toContainText('早上兩小時＋下午兩小時，共四小時');
  });
  test('driver shift has two segments: four punches in a day', async ({ page }) => {
    await page.clock.install(); await page.goto(M);
    await page.selectOption('#shiftSel', 'driver');
    for (const label of ['上班打卡', '下班打卡', '上班打卡', '下班打卡']) {
      await expect(page.locator('#punchBtn')).toContainText(label);
      await page.click('#punchBtn');
      await page.clock.fastForward(3500);                                                  // 打卡後 3 秒內的重複點擊會被忽略，真人兩次打卡不會這麼近
    }
    await expect(page.locator('.punch[disabled]')).toContainText('今日已完成');
    await expect(page.locator('#view')).toContainText('第 2 段 下班');
  });
  test('late is judged by the shift start: 07:50 is late on the special shift but on time on the normal shift', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-10-21T07:50:00') });
    await page.goto(M);
    await page.click('#punchBtn');
    await expect(page.locator('#view .chip.ok', { hasText: '準時' })).toBeVisible();      // 一般班 08:00
    await page.click('#undoPunch');
    await page.clock.fastForward(3500);
    await page.selectOption('#shiftSel', 'special');                                       // 特殊班 07:45
    await page.click('#punchBtn');
    await expect(page.locator('#view .chip.warn', { hasText: '遲到' })).toBeVisible();
  });
  test('offline punches are kept on the phone and uploaded automatically when the network returns', async ({ page }) => {
    await page.goto(M);
    await page.context().setOffline(true);
    await expect(page.locator('#net')).toContainText('目前沒有網路');
    await page.click('#punchBtn');
    await expect(page.locator('.toast')).toContainText('連上網路後自動上傳');
    await expect(page.locator('#view .chip.warn', { hasText: '待上傳' })).toBeVisible();
    await page.reload().catch(() => {});                                                  // 離線重開：資料還在
    await page.context().setOffline(false);
    await page.goto(M);
    await expect(page.locator('#view .chip.warn', { hasText: '待上傳' })).toHaveCount(0);    // 連上網路後自動上傳
    await expect(page.locator('#view')).toContainText(/\d{2}:\d{2}/);
  });
  test('old saved punches (single in/out) still load', async ({ page }) => {
    await page.addInitScript(() => { try { const d = new Date(), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (!localStorage.getItem('zx-m-state-v1')) localStorage.setItem('zx-m-state-v1', JSON.stringify({ punches: { [k]: { in: '07:55' } }, ot: [], fix: [], leave: [] })); } catch (e) {} });
    await page.goto(M);
    await expect(page.locator('#punchBtn')).toContainText('下班打卡');
    await expect(page.locator('#view')).toContainText('07:55');
  });
  test('the phone shows no IP address or place name anywhere', async ({ page }) => {
    await page.goto(M);
    await page.click('#punchBtn');
    for (const t of ['punch', 'hours', 'leave', 'cal']) {
      await page.click(`[data-tab="${t}"]`);
      const text = await page.locator('#view').innerText();
      expect(text).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
      expect(text).not.toMatch(/📍/);
    }
  });
});

/* ================================================================ */
test.describe('Course credits: only the training officer edits (10/20)', () => {
  test.beforeEach(async ({ page }) => { await openPortal(page); });
  const gotoCourse = async (page, role) => {
    await setRole(page, role);
    await page.evaluate(() => { state.module = 'desk'; state.tab = 'course'; state.ceView = 'all'; state.ceEmp = null; render(); });
  };

  test('training officer sees the import box; HR and admin do not', async ({ page }) => {
    await gotoCourse(page, 'training');
    await expect(page.locator('#ceFile')).toHaveCount(1);
    for (const r of ['hr', 'admin']) {
      await gotoCourse(page, r);
      await expect(page.locator('#ceFile')).toHaveCount(0);
    }
  });

  test('import rows: add, skip duplicates, report errors, ROC dates', async ({ page }) => {
    const res = await page.evaluate(() => {
      const id = ceEligibleStaff()[0].id;
      const head = ['員工編號', '課程日期', '課程名稱', '實施方式', '開課單位', '專業課程', '專業品質', '專業倫理', '專業法規', '消防安全', '緊急應變', '感染管制', '性別敏感度', '原住民族文化', '多元族群文化'];
      const v = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      const rows = [head,
        [id, '115/03/12', '測試課程甲', '實體', '單位', ...v],
        [id, '115/03/12', '測試課程甲', '實體', '單位', ...v],
        ['ZZZ999', '2026-03-12', '測試課程乙', '實體', '單位', ...v],
        [id, '壞日期', '測試課程丙', '實體', '單位', ...v],
        [id, '2026-03-13', '測試課程丁', '面對面', '單位', ...v]];
      const out = ceImportRows(rows);
      const rec = ceRecord(id).courses.filter(c => c.name === '測試課程甲');
      return { added: out.added, dup: out.dup, errs: out.errors.length, date: rec[0] && rec[0].date, n: rec.length };
    });
    expect(res).toEqual({ added: 1, dup: 1, errs: 3, date: '2026-03-12', n: 1 });
  });

  test('import rows: missing header is a fatal message', async ({ page }) => {
    const out = await page.evaluate(() => ceImportRows([['a', 'b'], [1, 2]]));
    expect(out.fatal).toBeTruthy();
  });
});

test.describe('Owner can edit the permission table (21 Oct notes)', () => {
  test('owner sees the Edit button and HR does not', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'boss');
    await go(page, 'perm', 'matrix');
    await expect(page.locator('[data-perm-edit]')).toBeVisible();
    await setRole(page, 'hr');
    await go(page, 'perm', 'matrix');
    await expect(page.locator('[data-perm-edit]')).toHaveCount(0);
  });
});

test.describe('仁寶 dashboard, first version (22 Oct)', () => {
  const HEAD = ['案號', '服務項目類別', '項目服務次數', '居服員姓名', '服務日期', '服務時間長度(分)', '服務單位', '服務狀態', '是否遲到'];
  const ROWS = [HEAD,
    ['T-001', '陪伴服務', '1', '測試員甲', '2026-10-01', '60', '機構一', '已簽退', '否'],
    ['T-002', '陪伴服務', '1', '測試員乙', '2026-10-02', '90', '機構一', '忘簽退', '是'],
    ['T-002', '協助沐浴及洗頭', '1', '測試員乙', '2026-10-03', '30', '機構一', '服務未遇(新制)', '否'],
    ['T-003', '陪伴服務', '1', '測試員甲2', '2026-10-04', '0', '機構一', '已簽退', '否']];
  test('tiles, charts and exception counts from the import, with a partial-month warning', async ({ page }) => {
    await openPortal(page);
    await go(page, 'svc', 'case');
    const csv = '\ufeff' + ROWS.map(r => r.join(',')).join('\r\n') + '\r\n';
    await page.setInputFiles('#svcFile', { name: 'oct.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
    const d = page.locator('#svcDash');
    await expect(d).toContainText('居家服務儀表板（第一版）');
    await expect(d).toContainText('3');                                  // 服務人數
    await expect(d).toContainText('3小時');                                // (60+90+30+0) 分 = 3 小時
    await expect(d).toContainText('忘簽退：1');
    await expect(d).toContainText('服務未遇：1');
    await expect(d).toContainText('遲到：1');
    await expect(d).toContainText('服務時間為 0：1');
    await expect(d).toContainText('不是整個月');                            // 資料只到 10/4
    await expect(d).not.toContainText('測試員');                          // 儀表板不顯示姓名
  });
});

test.describe('Payroll: 仁寶 hours and the revenue-share draft (22 Oct)', () => {
  const csvOf = rows => '\ufeff' + rows.map(r => r.join(',')).join('\r\n') + '\r\n';
  const importCsv = async (page, rows) => {
    await go(page, 'svc', 'case');
    await page.setInputFiles('#svcFile', { name: 'oct.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(rows), 'utf8') });
    await expect(page.locator('#svcDash')).toBeVisible();
  };
  const HEAD = ['案號', '服務項目類別', '項目服務次數', '居服員姓名', '服務日期', '服務時間長度(分)', '項目單價'];

  const HEAD2 = ['案號', '服務項目代碼', '服務項目類別', '項目服務次數', '居服員姓名', '服務日期', '服務時間長度(分)', '項目單價', '加班類型', '居住(區)'];
  const ROWS2 = [HEAD2,
    ['T-1', 'BA07', '協助沐浴及洗頭', '1', '測試員甲', '2026-10-05', '60', '325', '正常班', '竹北市'],
    ['T-2', 'BA07', '協助沐浴及洗頭', '1', '測試員甲', '2026-10-06', '60', '325', '國定假日', '五峰鄉'],
    ['T-3', 'BA20', '陪伴服務', '2', '測試員乙', '2026-10-07', '30', '175', '正常班', '竹北市'],
    ['T-4', 'XX99', '未知項目', '1', '測試員乙', '2026-10-08', '30', '100', '正常班', '竹北市']];

  test('revenue-share pay uses the 28 Oct pay table: weekday vs holiday, plans A/B, bonus bracket, remote allowance', async ({ page }) => {
    await openPortal(page);
    await importCsv(page, ROWS2);
    await go(page, 'pay', 'split');
    const card = page.locator('#paySplit');
    await expect(card).toContainText('拆帳薪資：NT$558');             // 甲：163（平日）+ 195（假日總薪）；乙：100 × 2
    await expect(card).toContainText('偏鄉津貼：NT$600');             // 甲服務五峰的 1 個案 × 600
    await expect(card).toContainText('合計：NT$1,158');               // 558 + 業績獎金 0 + 600
    await expect(card).toContainText('XX99');                         // 不在給付表的碼別會列出
    await card.locator('#splitDefault').selectOption('B');
    await expect(page.locator('#paySplit')).toContainText('拆帳薪資：NT$552');   // B：甲 179 + 179；乙 97 × 2
    await expect(page.locator('#paySplit')).toContainText('草稿');
  });

  test('bonus follows the monthly billed-amount bracket and a worker plan can be set individually', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => [splitBonus(19999), splitBonus(20000), splitBonus(39999), splitBonus(45000), splitBonus(98010), SPLIT_RATES.length]);
    expect(r).toEqual([0, 1000, 3000, 4000, 5000, 36]);
    await importCsv(page, ROWS2);
    await go(page, 'pay', 'split');
    await page.locator('[data-splitplan="測試員乙"]').selectOption('B');
    await expect(page.locator('#paySplit')).toContainText('拆帳薪資：NT$552');   // 甲 A 358 + 乙 B 194
  });

  test('the revenue-share section exports to Excel', async ({ page }) => {
    await openPortal(page);
    await importCsv(page, ROWS2);
    await go(page, 'pay', 'split');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#splitXlsx')]);
    expect(dl.suggestedFilename()).toBe('拆帳制計薪_2026-10.xlsx');
    const buf = fs.readFileSync(await dl.path());
    expect(buf.subarray(0, 2).toString()).toBe('PK');
    const text = buf.toString('utf8');
    for (const s of ['拆帳制計薪（2026-10）', '測試員甲', '測試員乙', 'BA07', '協助沐浴及洗頭', '1158']) expect(text).toContain(s);
  });

  test('a service line with count 0 (scheduled but not done) is not paid', async ({ page }) => {
    await openPortal(page);
    await importCsv(page, [HEAD2,
      ['T-1', 'BA07', '協助沐浴及洗頭', '1', '測試員甲', '2026-10-05', '60', '325', '正常班', '竹北市'],
      ['T-2', 'BA07', '協助沐浴及洗頭', '0', '測試員甲', '2026-10-06', '0', '325', '正常班', '竹北市']]);
    await go(page, 'pay', 'split');
    await expect(page.locator('#paySplit')).toContainText('拆帳薪資：NT$163');      // 只算 1 次（0 次不當成 1 次）
    await expect(page.locator('#paySplit')).toContainText('服務金額：NT$325');
  });

  test('Oxford hourly rules: tiers by minutes, rounding, AA add-ons, overtime and net pay', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => {
      const c = JSON.parse(JSON.stringify(OX_DEFAULT)), b = () => oxBlank();
      const run = (o, early) => oxPay(c, Object.assign(b(), o), early);
      const a = run({ regMin: 6000, trWd: 1200, aa05: 2, aa06: 1, aa11: 4, labor: 600, health: 400 }, true);
      const ot = Array(14).fill(0); ot[0] = 85; ot[2] = 116; ot[6] = 98;
      const e = run({ regMin: 6500, ot }, false);
      return { a: [a.rate, a.base, a.transfer, a.aa, a.A, a.C, a.net],
        tier: [run({ regMin: 6599 }, false).rate, run({ regMin: 6600 }, false).rate, run({ regMin: 9599 }, true).rate, run({ regMin: 9600 }, true).rate, run({ regMin: 9600 }, false).rate, run({ regMin: 0 }, true).rate],
        base6601: run({ regMin: 6601 }, false).base, e: [e.rate, e.judgeMin, e.base, e.segs.map(s => s.amt), e.B, e.net],
        boundary: run({ regMin: 6600 }, false).warn.length, cols: oxCols(c).length };
    });
    expect(r.a).toEqual([300, 30000, 4000, 110, 34110, 1000, 33110]);   // 範例規則：100 小時未滿 110；轉場 20 小時 × 200；AA 20×2 + 30×1 + 10×4
    expect(r.tier).toEqual([300, 320, 320, 360, 340, 300]);                // 109:59→300、110:00→320；較早到職 160 小時以上 360、其他人 340
    expect(r.base6601).toBe(35206);                                       // 6601 分 ÷ 60 × 320 = 35205.33，無條件進位
    expect(r.e).toEqual([320, 6799, 34667, [499, 804, 889], 2191, 36858]); // 加班分鐘併入判斷工時；各段 499＋804＋889＝2192，合計用未進位加總 2191.47 → 2191
    expect(r.boundary).toBe(1);                                           // 離級距邊界 30 分鐘內要提醒
    expect(r.cols).toBe(7 + 14 + 3 + 5 + 4);
  });

  test('Oxford hourly card: demo data, per-person results, settings change the result, export', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'hr');
    await go(page, 'pay', 'hourly');
    const card = page.locator('#payOx');
    await expect(card).toContainText('還沒有資料');
    await card.locator('#oxDemo').click();
    await expect(card).toContainText('已載入 5 筆');
    await expect(card.locator('tbody tr', { hasText: 'OXHR901' })).toContainText('33,110');
    await expect(card).toContainText('國定假日加班第0-2小時 120 分 × 1.3 = NT$832');
    await expect(card).toContainText('實發：NT$');
    await card.locator('summary', { hasText: '規則設定' }).click();
    await card.locator('[data-oxcfg="transferRate"]').fill('250');
    await card.locator('[data-oxcfg="transferRate"]').dispatchEvent('change');
    await expect(page.locator('#payOx tbody tr', { hasText: 'OXHR901' })).toContainText('5,000');   // 轉場 20 小時 × 250
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#oxXlsx').click()]);
    expect(dl.suggestedFilename()).toBe('牛津時薪制計薪.xlsx');
  });

  test('Oxford hourly: the early-hire tick on the employee record decides the tier', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => {
      const id = STAFF.find(s => s.title === 'hca').id, row = Object.assign(oxBlank(), { id, regMin: 9600 });
      const before = oxPay(oxCfg(), row, oxIsEarly(row)).rate;
      person(id).oxEarly = true;
      return [before, oxPay(oxCfg(), row, oxIsEarly(row)).rate];
    });
    expect(r).toEqual([340, 360]);
  });

  test('Oxford hourly: a flat template import matches columns by name and a deductions file updates people', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'hr');
    await go(page, 'pay', 'hourly');
    const head = await page.evaluate(() => oxCols(oxCfg()).map(c => c[1]));
    const row = head.map(h => h === '工號' ? 'OXHR950' : h === '姓名' ? '測試' : h === '早期到職級距（是／否）' ? '是' : h === '平日服務分鐘數（本薪）' ? '9600' : '0');
    const csv = [head.join(','), row.join(',')].join('\n');
    await page.setInputFiles('#oxFile', { name: 't.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + csv, 'utf8') });
    await expect(page.locator('#payOx')).toContainText('已匯入 1 人');
    await expect(page.locator('#payOx tbody tr', { hasText: 'OXHR950' })).toContainText('360');          // 160 小時、較早到職
    const ded = '工號,勞保自付額,健保自付額,勞退自提,其他\nOXHR950,600,400,100,50\nOXHR999,1,1,1,1';
    await page.setInputFiles('#oxDedFile', { name: 'd.csv', mimeType: 'text/csv', buffer: Buffer.from(ded, 'utf8') });
    await expect(page.locator('#payOx')).toContainText('代扣已更新 1 人');
    await expect(page.locator('#payOx')).toContainText('OXHR999');                                       // 名單裡沒有的工號要說出來
  });

  test('Oxford hourly: only HR imports and edits the rules; the manager sees the card read-only', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'manager');
    await go(page, 'pay', 'hourly');
    await expect(page.locator('#payOx')).toBeVisible();
    await expect(page.locator('#oxFile')).toHaveCount(0);
    await expect(page.locator('#oxForm')).toHaveCount(0);
    await expect(page.locator('#payOx')).toContainText('只有人資能改');
  });

  test('without an import the draft asks for the 仁寶 file', async ({ page }) => {
    await openPortal(page);
    await go(page, 'pay', 'split');
    await expect(page.locator('#paySplit')).toContainText('請在上方上傳仁寶服務記錄');
  });

  test('imported 仁寶 hours replace the demo hours for a matching hourly worker', async ({ page }) => {
    await openPortal(page);
    const name = await page.evaluate(() => person('A007').zh);
    const before = await page.evaluate(() => payInputs('A007', '2026-10').regH);
    await importCsv(page, [HEAD, ['T-1', '陪伴服務', '1', name, '2026-10-05', '150', '175']]);
    const after = await page.evaluate(() => { const i = payInputs('A007', '2026-10'); return { h: i.regH, src: i.sources.includes('仁寶') }; });
    expect(after).toEqual({ h: 2.5, src: true });                              // 150 分鐘 = 2.5 小時
    expect(before).not.toBe(2.5);
  });
});

test.describe('Leave types from the 104 setting (27 Oct)', () => {
  test('new leave types, grouped caps, and designated-staff types hidden', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => {
      const bal = leaveBalance('H005'), keys = bal.map(b => b.k);
      return { keys, hasInd: keys.includes('indigenous'), hasCo: keys.includes('companyPersonal'),
        types: ['bereave1', 'bereave2', 'bereave3', 'maternity', 'prenatal', 'paternity', 'injury', 'disaster'].every(k => keys.includes(k)),
        grp: LEAVE_GROUPS.persgrp.h, sickgrp: LEAVE_GROUPS.sickgrp.h };
    });
    expect(r.types).toBe(true);
    expect(r.hasInd || r.hasCo).toBe(false);
    expect([r.grp, r.sickgrp]).toEqual([112, 264]);
  });
  test('the leave form lists the new types', async ({ page }) => {
    await openPortal(page);
    await go(page, 'desk', 'forms');
    await page.click('[data-dform="leave"]');
    const opts = await page.locator('#leaveForm select[name="type"] option').allTextContents();
    for (const s of ['一類喪假（8 日）', '產假（女）', '陪產檢及陪產假（男）', '公傷病假', '天災停班']) expect(opts.join('|')).toContain(s);
  });
});

test.describe('One-month plan in the guide (30 Oct)', () => {
  test('the plan section has scope, four weeks, decisions needed, go criteria and the payroll answer', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    const sec = page.locator('#plan30');
    await expect(sec.locator('h2')).toContainText('第一版一個月上線計畫');
    for (const s of ['第 1 週', '第 2 週', '第 3 週', '第 4 週', '並行試算', '還原演練', '告知同意書', '固定 IP', '全職維護者', '上線前請老闆與同事確認', 'Google Workspace 網域名稱']) await expect(sec).toContainText(s);
    await expect(page.locator('.toc a[href="#plan30"]')).toBeVisible();
    const h = await sec.evaluate(n => n.getBoundingClientRect().height);
    expect(h).toBeLessThan(3200);                                       // 約一頁到一頁半，不是長篇大論
  });
});

test.describe('Monthly pay: bonus import, A-code reward and allowances (4 Nov)', () => {
  const csv = rows => '﻿' + rows.map(r => r.join(',')).join('\r\n') + '\r\n';
  const BH = ['公司別', '部門別', '姓名', '工號', '獎金類別', '數量', '金額', '說明'];
  const goRun = async page => { await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'run'); };
  const goMonthly = async page => { await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'monthly'); };   // 獎金與 A 碼匯入在「月薪制」頁籤

  test('monthly pay shows base and professional allowance separately and still adds up', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => { const m = payDefault(), p = person('A004'), c = calcPay('A004', m);
      return { base: c.base, sal: p.salary, allow: proAllow(p), names: c.lines.filter(l => l.g === 'earn').map(l => l.zh).slice(0, 2) }; });
    expect(r.base).toBe(r.sal);                                         // 底薪 + 專業加給 = 月薪
    expect(r.names).toEqual(['底薪', '專業加給']);
    expect(r.allow).toBeGreaterThan(0);
  });

  test('bonus Excel: visits x 50, over-cases x 100, incentive lump sum, bad rows reported', async ({ page }) => {
    await goMonthly(page);
    const month = await page.evaluate(() => payDefault());
    const before = await page.evaluate(m => calcPay('A004', m).gross, month);
    await page.setInputFiles('#bonusFile', { name: 'bonus.csv', mimeType: 'text/csv', buffer: Buffer.from(csv([BH,
      ['誠馨協會', '日照', '甲', 'A004', '訪案津貼', '10', '', ''],
      ['誠馨協會', '日照', '甲', 'A004', '超案獎金', '2', '', ''],
      ['誠馨協會', '日照', '甲', 'A004', '激勵獎金', '', '3000', ''],
      ['', '', '', 'ZZZ999', '訪案津貼', '3', '', ''],
      ['', '', '', 'A004', '亂填', '1', '', '']]), 'utf8') });
    await expect(page.locator('#monthlyImp')).toContainText('已匯入獎金：3 筆');
    await expect(page.locator('#monthlyImp')).toContainText('2 列有問題');
    const after = await page.evaluate(m => { const c = calcPay('A004', m); return { gross: c.gross, lines: c.lines.map(l => l.zh + ':' + l.amt) }; }, month);
    expect(after.lines).toContain('訪案津貼:500');                       // 10 × 50
    expect(after.lines).toContain('超案津貼:200');                       // 2 × 100
    expect(after.lines).toContain('獎勵獎金:3000');                      // 舊稱「激勵獎金」仍接受，薪資單上用新名稱
    expect(after.gross - before).toBeGreaterThanOrEqual(3700);          // 稅額不影響應發
  });

  test('A-code roster: only AA11, 50% pool, split by day-care care attendants’ workdays', async ({ page }) => {
    await goMonthly(page);
    await page.setInputFiles('#aFile', { name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from(csv([['序號', '服務代碼', '小計', '服務日期'],
      ['1', 'AA05', '4000', '"115/09/01,115/09/02"'], ['2', 'AA11', '800', '"115/09/01,115/09/02"'], ['3', 'AA11', '1200', '115/09/03']]), 'utf8') });
    await expect(page.locator('#monthlyImp')).toContainText('AA11 小計 NT$2,000');
    const r = await page.evaluate(() => { const s = aShares('2026-09'); return { pool: s.pool, sum: Math.round(s.rows.reduce((a, x) => a + x.amt, 0)), n: s.rows.length, month: payDefault() }; });
    expect(r.pool).toBe(1000);                                          // (800 + 1200) × 50%
    expect(r.n).toBeGreaterThan(0);
    expect(r.sum).toBe(1000);                                           // 全部分配完
    expect(r.month).toBe('2026-09');
    const hasLine = await page.evaluate(() => { const s = aShares('2026-09'), who = s.rows.find(x => x.amt > 0); return calcPay(who.id, '2026-09').lines.some(l => /日照 A 碼獎勵/.test(l.zh)); });
    expect(hasLine).toBe(true);
  });

  test('only HR can import; the manager only views; the template is downloadable', async ({ page }) => {
    await openPortal(page);
    await setRole(page, 'manager');
    await go(page, 'pay', 'monthly');
    await expect(page.locator('#bonusFile')).toHaveCount(0);
    await expect(page.locator('#bonusTpl')).toBeVisible();
    await setRole(page, 'hr');
    await go(page, 'pay', 'monthly');
    await page.evaluate(() => { window.__t = null; saveBlob = (b, n) => { window.__t = b.arrayBuffer().then(a => ({ n, t: new TextDecoder().decode(new Uint8Array(a)) })); }; });
    await page.click('#bonusTpl'); const dl = await page.evaluate(() => window.__t);
    expect(dl.n).toMatch(/^月薪制津貼清冊範本_\d{4}-\d{2}\.xlsx$/);
    const sup = await page.evaluate(() => bonusRoster(payDefault()).def[0].id);
    for (const s of ['公司別', '獎金類別', sup, '訪案津貼', '金額等於數量 × 50', '獎勵獎金', '其他']) expect(dl.t).toContain(s);   // 範本帶入員工（預設是督導與 A 個管）
  });

  test('settlement hours and allowances flow through the calculator', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => { const i = { ...payInputs('A004', payDefault()), settleComp: 8, settleAnnual: 4, visits: 4, overN: 1, incentive: 1000, aReward: 500, aMeta: 'x' };
      const m = payMath(i), H = i.monthly / 240; return { lines: Object.fromEntries(m.lines.map(l => [l.zh, l.amt])), H }; });
    expect(r.lines['補休結算']).toBe(Math.round(8 * r.H));
    expect(r.lines['特休結算']).toBe(Math.round(4 * r.H));
    expect(r.lines['訪案津貼']).toBe(200);
    expect(r.lines['超案津貼']).toBe(100);
    expect(r.lines['日照 A 碼獎勵（AA11）']).toBe(500);
  });
});

test.describe('Completion status report in the guide (4 Nov)', () => {
  test('shows overall, prototype and production-readiness percentages', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    const sec = page.locator('#status');
    await expect(sec.locator('h2')).toContainText('完成度報告');
    for (const s of ['整體約 58%', '72%', '45%', '後端與資料庫', '薪資計算', '還缺的決定與資料']) await expect(sec).toContainText(s);
    await expect(page.locator('.toc a[href="#status"]')).toBeVisible();
  });
});

test.describe('Server-side permission rules match the website (4 Nov)', () => {
  test('server/roles.json has the same permissions as the ROLES on the website', async ({ page }) => {
    await openPortal(page);
    const site = await page.evaluate(() => Object.fromEntries(Object.keys(ROLES).map(k => [k, { ...ROLES[k].perms }])));
    const srv = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../server/roles.json'), 'utf8')).roles;
    expect(Object.keys(srv).sort()).toEqual(Object.keys(site).sort());
    for (const k of Object.keys(site)) expect(srv[k].perms, k).toEqual(site[k]);
  });

  test('page permissions in server/roles.json (svc.case, pay.run) match the website title matrix', async ({ page }) => {
    await openPortal(page);
    const site = await page.evaluate(() => { const out = { 'svc.case': {}, 'pay.run': {} }, keys = { 'svc.case': 'svc:case', 'pay.run': 'pay:run' };
      for (const role of Object.keys(ROLES)) { state.role = role; const col = roleColLive();
        for (const [k, v] of Object.entries(keys)) { const it = permItems().find(x => x.key === v); out[k][role] = col && it ? titleCell(it, col) : (k === 'pay.run' ? (ROLES[role].perms.salary ? '可編輯' : '不可') : null); } }
      return out; });
    const srv = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../server/roles.json'), 'utf8')).pages;
    expect(srv['svc.case']).toEqual(site['svc.case']);
    expect(srv['pay.run']).toEqual(site['pay.run']);
  });

  test('revenue-share: server rates, bonus brackets and the remote allowance match the website tables', async ({ page }) => {
    await openPortal(page);
    const S = require('../server/split-engine'), cfg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../server/svc-config.json'), 'utf8'));
    const site = await page.evaluate(() => ({ rates: JSON.parse(JSON.stringify(SPLIT_RATES)), bonus: SPLIT_BONUS, areas: REMOTE_AREAS, allow: REMOTE_ALLOW, bonusAt: [0, 19999, 20000, 29999, 30000, 49999, 50000, 100000, 100001].map(splitBonus) }));
    expect(site.rates).toHaveLength(36);
    expect(cfg.rates).toEqual(site.rates);                                                                      // 36 項給付表每個欄位都一樣
    expect(S.DEFAULT_CONFIG.rates).toEqual(site.rates);
    expect(cfg.bonus).toEqual(site.bonus); expect(cfg.remote).toEqual({ areas: site.areas, allow: site.allow });
    expect([0, 19999, 20000, 29999, 30000, 49999, 50000, 100000, 100001].map(a => S.bonusOf(S.DEFAULT_CONFIG, a))).toEqual(site.bonusAt);
  });

  test('Oxford hourly: server rules file, calculation and browser parsers agree with the website', async ({ page }) => {
    await openPortal(page);
    const E = require('../server/hourly-engine');
    const { note, ...srvCfg } = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../server/hourly-rules.default.json'), 'utf8'));
    expect(await page.evaluate(() => JSON.parse(JSON.stringify(OX_DEFAULT)))).toEqual(srvCfg);
    /* 同一批輸入（固定的偽亂數）：網站與伺服器算出來的每一項都要一樣 */
    let s = 12345; const rnd = n => { s = (s * 1103515245 + 12345) % 2147483648; return s % n; };
    const cases = Array.from({ length: 60 }, () => ({ early: rnd(2) === 1, regMin: rnd(2) ? 6600 - 40 + rnd(80) : rnd(12000), trWd: rnd(900), trHol: rnd(300), trNh: rnd(200),
      ot: Array.from({ length: 14 }, () => (rnd(3) === 0 ? rnd(400) : 0)), aa05: rnd(5), aa06: rnd(5), aa11: rnd(9), rural: rnd(2) * 600, short: rnd(2) * 1000, labor: rnd(800), health: rnd(500), pension: rnd(300), otherDed: rnd(100) }));
    const site = await page.evaluate(cs => cs.map(c => { const r = oxPay(oxCfg(), Object.assign(oxBlank(), c), c.early); return [r.rate, r.judgeMin, r.base, r.transfer, r.aa, r.manual, r.A, r.B, r.C, r.net, r.segs.map(x => x.amt), r.warn.length]; }), cases);
    const srv = cases.map(c => { const r = E.pay(E.DEFAULT_CONFIG, Object.assign(E.blankRow(), c), c.early); return [r.rate, r.judgeMin, r.base, r.transfer, r.aa, r.manual, r.A, r.B, r.C, r.net, r.segs.map(x => x.amt), r.warn.length]; });
    expect(srv).toEqual(site);
    /* 瀏覽器解析程式（後端版網頁用）與網站的解析程式讀同一份範本，結果一樣（工號欄位名稱不同） */
    const win = {}; new Function('window', fs.readFileSync(path.resolve(__dirname, '../web/svc-parse.js'), 'utf8'))(win);
    const cols = E.DEFAULT_CONFIG.ot.map(o => o.day + o.band + '分鐘'), head = ['工號', '姓名', '早期到職級距（是／否）', '平日服務分鐘數（本薪）', '平日交通分鐘', '假日交通分鐘', '國定假日交通分鐘', ...cols, 'AA05 次數', 'AA06 次數', 'AA11 次數', '偏鄉加給', '介紹費', '開案費', '其他津貼', '缺工獎勵', '勞保自付額', '健保自付額', '勞退自提', '其他代扣'];
    const rows = [['備註'], head, ['X1', '甲', '是', '6000', '1,200', '0', '0', ...cols.map((_, i) => String(i)), '2', '1', '4', '600', '0', '0', '0', '1000', '600', '400', '0', '0'], ['', '空', ...Array(head.length - 2).fill('')]];
    const webR = win.SvcParse.oxFromFlat(rows, E.DEFAULT_CONFIG), siteR = await page.evaluate(r => oxFromFlat(r), rows);
    expect(webR.rows.map(({ empNo, ...x }) => ({ id: empNo, ...x }))).toEqual(siteR.rows);
    expect(webR.missing).toEqual(siteR.missing);
  });
});

test.describe('Guide archive', () => {
  test('old update notes live on the archive page, marked as not current, and the guide links to it', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide-archive.html'));
    await expect(page.locator('h1')).toContainText('歷史紀錄');
    await expect(page.locator('header')).toContainText('不代表現況');
    for (const id of ['newv34', 'newv33', 'newv32', 'new1014', 'newlatest', 'new930']) {
      await expect(page.locator('#' + id)).toHaveCount(1);
      await expect(page.locator('.toc a[href="#' + id + '"]')).toBeVisible();
    }
    const upd = page.locator('#new1014');
    await expect(upd).toContainText('日照主管的人事頁面已開放');
    await expect(upd).toContainText('第四次會議正式紀錄（V2.0）已放進');
    await expect(page.locator('a[href="guide.html"]').first()).toBeVisible();
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const id of ['newv34', 'newv33', 'newv32', 'new1014', 'newlatest', 'new930']) await expect(page.locator('#' + id)).toHaveCount(0);
    await expect(page.locator('#newv35')).toHaveCount(1);
  });
});

/* ================================================================ */
/* 11/19 會議：出勤與請假顯示、表單送出後跳轉、補忘刷選單、簽核篩選與全選核准 */
test.describe('11/19 meeting: leave display, form jumps, missed punches, sign filters', () => {
  const openForms = async (page, role, form) => {
    await openPortal(page); await setRole(page, role);
    await go(page, 'desk', 'forms'); await page.click(`[data-dform="${form}"]`);
  };

  test('leave is counted to the minute: 09:15–11:47 is 2小時32分, odd times are not rounded up, bad times are refused, sort reads 分', async ({ page }) => {
    await openForms(page, 'employee', 'leave');
    const set = async (a, b) => { await page.fill('#leaveForm [name=fromT]', a); await page.fill('#leaveForm [name=toT]', b); };
    await page.fill('#leaveForm input[name="from"]', '2026-09-08'); await page.fill('#leaveForm input[name="to"]', '2026-09-08');
    await set('09:15', '11:47'); await expect(page.locator('#leaveCalc')).toHaveText('2小時32分');
    await set('09:00', '09:01'); await expect(page.locator('#leaveCalc')).toHaveText('1分');
    await set('13:00', '17:00'); await expect(page.locator('#leaveCalc')).toHaveText('4小時');
    for (const bad of ['9:15', '25:00', '09:60', 'abc', '']) { await set(bad, '17:00'); await expect(page.locator('#leaveCalc')).toContainText('請確認'); }
    const k = await page.evaluate(() => ['2小時30分', '1天2小時30分', '30分', '1d 2h 30m', '45m', '1天2.5小時'].map(t => cellSortKey(t).n));
    expect(k).toEqual([2.5, 10.5, 0.5, 10.5, 0.75, 10.5]);
    expect(await page.evaluate(() => leaveHours('2026-09-08', '09:15', '2026-09-08', '11:47') * 60)).toBeCloseTo(152, 6);
  });

  test('leave is shown as days + hours (no decimal days), in the form and on the balance page', async ({ page }) => {
    await openForms(page, 'employee', 'leave');
    const out = await page.evaluate(() => [0, 4, 8, 10, 10.5, 16, 26.5].map(h => fmtDH(h)));
    expect(out).toEqual(['0小時', '4小時', '1天', '1天2小時', '1天2小時30分', '2天', '3天2小時30分']);
    await page.fill('#leaveForm input[name="from"]', '2026-09-08');
    await page.fill('#leaveForm [name=fromT]', '08:00');
    await page.fill('#leaveForm input[name="to"]', '2026-09-09');
    await page.fill('#leaveForm [name=toT]', '10:00');
    await expect(page.locator('#leaveCalc')).toHaveText('1天2小時');          // 10 小時
    await expect(page.locator('#leaveCalc')).not.toContainText('1.25');
    await expect(page.locator('#leaveForm select[name="type"] option').first()).toContainText('剩');
    await go(page, 'desk', 'query'); await page.click('[data-dq="yearly"]');     // 假別查詢頁面
    await expect(page.locator('#view table').first()).not.toContainText(' h');   // 不再用「120 h (15d)」
    await expect(page.locator('#view table').first()).toContainText('15天');
  });

  test('every form jumps to “Track my forms” after submitting', async ({ page }) => {
    const track = page.locator('[data-dform="track"]');
    await openForms(page, 'manager', 'leave');
    await page.click('[data-quick="am"]');
    await page.fill('#leaveForm textarea[name="reason"]', 'e2e');
    await page.click('#leaveForm button[type="submit"]');
    await expect(track).toHaveAttribute('aria-current', 'true');
    await page.click('[data-dform="ot"]');
    await page.fill('#otForm textarea[name="reason"]', 'e2e');
    await page.click('#otForm button[type="submit"]');
    await expect(track).toHaveAttribute('aria-current', 'true');
    await page.click('[data-dform="fix"]');
    await page.fill('#fixForm textarea[name="reason"]', 'e2e');
    await page.click('#fixForm button[type="submit"]');
    await expect(track).toHaveAttribute('aria-current', 'true');
  });

  test('missed punch: the system lists the days with a missed punch in a dropdown', async ({ page }) => {
    await openForms(page, 'manager', 'fix');
    const pick = page.locator('#fixForm select[name="pick"]');
    await expect(pick.locator('option')).toHaveText(['2026-08-05（三）下班', '其他日期（手動輸入）']);
    await expect(page.locator('#fixOther')).toBeHidden();                    // 選了系統列出的日子就不用另外輸入
    await expect(page.locator('#fixForm input[name="time"]')).toHaveValue('17:00');
    await page.selectOption('#fixForm select[name="pick"]', 'other');
    await expect(page.locator('#fixOther')).toBeVisible();
    await page.selectOption('#fixForm select[name="pick"]', '2026-08-05|out');
    await page.fill('#fixForm textarea[name="reason"]', '忘記打卡');
    await page.click('#fixForm button[type="submit"]');
    await expect(page.locator('[data-dform="track"]')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#view')).toContainText('2026-08-05 17:00');
    await page.click('[data-dform="fix"]');                                  // 已送出的日子不再列出
    await expect(page.locator('#fixForm select[name="pick"] option')).toHaveText(['其他日期（手動輸入）']);
  });

  test('sign page: every column filters, a manager can approve all shown at once, single approval stays', async ({ page }) => {
    await openForms(page, 'manager', 'sign');
    const rows = page.locator('#signTable tbody tr');
    const total = await rows.count();
    expect(total).toBeGreaterThan(5);
    await expect(page.locator('#signTable [data-act="approve"]').first()).toBeVisible();   // 單筆核准還在
    for (const c of [1, 2, 3, 4, 5, 6, 7, 8]) await expect(page.locator(`#signTable [data-fcol="${c}"]`)).toHaveCount(1);
    await page.selectOption('#signTable select[data-fcol="3"]', '請假單');
    const shown = await rows.filter({ hasNot: page.locator('[hidden]') }).evaluateAll(rs => rs.filter(r => !r.hidden).map(r => r.cells[3].textContent));
    expect(shown.length).toBeGreaterThan(0); expect(shown.length).toBeLessThan(total);
    expect(new Set(shown)).toEqual(new Set(['請假單']));
    await expect(page.locator('#signTable tbody tr[hidden]').first()).toBeHidden();   // 被篩掉的列真的看不到
    await page.fill('#signTable [data-fcol="1"]', 'zzz-no-such-id');         // 文字欄位也能篩
    expect(await rows.evaluateAll(rs => rs.filter(r => !r.hidden).length)).toBe(0);
    await page.fill('#signTable [data-fcol="1"]', '');
    await page.check('#signAll');                                             // 只全選目前篩出的
    await expect(page.locator('#signBatch')).toContainText(`核准勾選的 ${shown.length} 筆`);
    page.once('dialog', d => d.accept());
    await page.click('#signBatch');
    await expect(page.locator('.toast')).toContainText(`已核准 ${shown.length} 筆`);
    await expect(rows).toHaveCount(total - shown.length);                    // 沒勾的其他表單原封不動
    await expect(page.locator('#signTable select[data-fcol="3"] option', { hasText: '請假單' })).toHaveCount(0);
  });

  test('the guide records the 11/19 changes and what is still waiting', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    const sec = page.locator('#newv35');
    for (const w of ['11/19 會議後的第一批修改', '1天2小時', '表單追蹤', '其他日期', '全選', '課程積分暫緩']) await expect(sec).toContainText(w);
  });
});

/* ================================================================ */
/* 11/19 會議：薪資計算拆成月薪制、時薪制、拆帳制三個頁籤 */
test.describe('11/19 meeting: payroll split into monthly, hourly and revenue-share tabs', () => {
  const csvOf = rows => '\ufeff' + rows.map(r => r.join(',')).join('\r\n') + '\r\n';
  const HEAD2 = ['案號', '服務項目代碼', '服務項目類別', '項目服務次數', '居服員姓名', '服務日期', '服務時間長度(分)', '項目單價', '加班類型', '居住(區)'];
  const ROWS2 = [HEAD2,
    ['T-1', 'BA07', '協助沐浴及洗頭', '1', '測試員甲', '2026-10-05', '60', '325', '正常班', '竹北市'],
    ['T-2', 'BA07', '協助沐浴及洗頭', '1', '測試員甲', '2026-10-06', '60', '325', '國定假日', '五峰鄉'],
    ['T-3', 'BA20', '陪伴服務', '2', '測試員乙', '2026-10-07', '30', '175', '正常班', '竹北市'],
    ['T-4', 'XX99', '未知項目', '1', '測試員乙', '2026-10-08', '30', '100', '正常班', '竹北市']];
  const tabsOf = page => page.locator('[data-tab]').evaluateAll(es => es.map(e => e.dataset.tab));

  test('Payroll has the three pay-system tabs next to the run and the calculator; each page holds only its own content', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'run');
    expect(await tabsOf(page)).toEqual(['run', 'calc', 'monthly', 'hourly', 'split', 'ins', 'ver']);
    await expect(page.locator('#monthlyImp')).toHaveCount(0);                    // 月薪獎金匯入搬到「月薪制」
    await page.click('[data-tab="calc"]');
    await expect(page.locator('#paySplit')).toHaveCount(0);                       // 計算機頁底不再放拆帳與時薪
    await expect(page.locator('#payOx')).toHaveCount(0);
    await expect(page.locator('#calcForm')).toBeVisible();                        // 薪資計算機與薪資試算保留
    await page.click('[data-tab="monthly"]');
    await expect(page.locator('#view h2').first()).toHaveText('月薪制');
    await expect(page.locator('#monthlyImp')).toBeVisible();
    await page.click('[data-tab="hourly"]');
    await expect(page.locator('#payOx')).toBeVisible();
    await page.click('[data-tab="split"]');
    await expect(page.locator('#splitFile')).toBeVisible();
    await expect(page.locator('#paySplit')).toBeVisible();
    await setRole(page, 'employee');                                              // 一般員工看不到薪資計算
    await expect(page.locator('[data-mod="pay"]')).toHaveCount(0);
  });

  test('revenue-share: upload the 仁寶 file right on its own tab (no trip to Business data integration)', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'split');
    await expect(page.locator('#paySplit')).toContainText('請在上方上傳仁寶服務記錄');
    await page.setInputFiles('#splitFile', { name: 'oct.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(ROWS2), 'utf8') });
    const card = page.locator('#paySplit');
    await expect(card).toContainText('拆帳薪資：NT$558');
    await expect(card).toContainText('合計：NT$1,158');
    await expect(page.locator('#splitMsg')).toContainText('已匯入');
    await page.click('#splitClear');
    await expect(page.locator('#paySplit')).toContainText('請在上方上傳仁寶服務記錄');
    await setRole(page, 'manager');                                               // 只能檢視的身分不能上傳
    await expect(page.locator('#splitFile')).toHaveCount(0);
  });

  test('monthly tab: base + allowance per person; drivers get a “monthly + revenue-share” option that changes their pay', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'monthly');
    const first = page.locator('#view table tbody tr').first();
    await expect(first.locator('td.num')).toHaveCount(5);                          // 本薪、專業加給、其他加給、月薪、拆帳金額
    const drv = await page.evaluate(() => { const d = STAFF.find(s => isDriver(s)); return d ? d.id : null; });
    expect(drv).not.toBeNull();
    const before = await page.evaluate(id => calcPay(id, payDefault()).lines.map(l => l.zh), drv);
    expect(before).toContain('居服時薪收入（司機兼居服）');                       // 預設維持原本的示範算法
    await page.selectOption(`[data-drvmode="${drv}"]`, 'split');
    await page.fill(`[data-drvsplit="${drv}"]`, '5000');
    await page.locator(`[data-drvsplit="${drv}"]`).dispatchEvent('change');
    const after = await page.evaluate(id => { const c = calcPay(id, payDefault()); return { zh: c.lines.map(l => l.zh), amt: (c.lines.find(l => l.zh.startsWith('拆帳收入')) || {}).amt }; }, drv);
    expect(after.zh).toContain('拆帳收入（司機兼居服，方案 B）');
    expect(after.zh).not.toContain('居服時薪收入（司機兼居服）');
    expect(after.amt).toBe(5000);
    await setRole(page, 'manager');                                               // 主管只能看
    await expect(page.locator(`[data-drvmode="${drv}"]`)).toBeDisabled();
  });

  test('the guide records the three pay tabs', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    const sec = page.locator('#newv35');
    for (const w of ['薪資計算拆成三個頁籤', '月薪＋拆帳', '在拆帳制頁籤直接上傳']) await expect(sec).toContainText(w);
  });
});

/* ================================================================ */
/* 11/19 會議：薪資發放簽收清冊每位員工獨立一頁，實發為負數另出代扣單 */
test.describe('11/19 meeting: pay receipt sheets, one sheet per person', () => {
  const build = (page, res, ids) => page.evaluate(async ({ res, ids }) => {
    const r = paySheets(res, '2026-08', ids);
    const dec = async sheets => { const t = new TextDecoder().decode(new Uint8Array(await buildXlsxBook(sheets).arrayBuffer()));
      return { names: [...t.matchAll(/<sheet name="([^"]*)"/g)].map(m => m[1]), xml: [...t.matchAll(/<worksheet[\s\S]*?<\/worksheet>/g)].map(m => m[0]) }; };
    return { recvNames: r.recv.map(x => x.name), oweNames: r.owe.map(x => x.name), recv: await dec(r.recv), owe: await dec(r.owe) };
  }, { res, ids });

  test('each person gets their own sheet in one file; no sheet shows anyone else’s pay', async ({ page }) => {
    await openPortal(page);
    const r = await build(page, { A007: { gross: 31234, net: 28888 }, B006: { gross: 26000, net: 24567 } }, ['A007', 'B006']);
    expect(r.recv.names).toEqual(['A007 ' + r.recvNames[0].slice(5), 'B006 ' + r.recvNames[1].slice(5)]);
    expect(r.recv.xml).toHaveLength(2);
    expect(r.recv.xml[0]).toContain('<v>28888</v>');  expect(r.recv.xml[0]).not.toContain('24567'); expect(r.recv.xml[0]).not.toContain('B006');
    expect(r.recv.xml[1]).toContain('<v>24567</v>');  expect(r.recv.xml[1]).not.toContain('28888'); expect(r.recv.xml[1]).not.toContain('A007');
    for (const x of r.recv.xml) { for (const w of ['領款人簽名', '發放人簽名', '薪資發放簽收單']) expect(x).toContain(w);
      expect(x).toContain('fitToPage'); expect(x).toContain('<pageSetup');              // 整本一起列印，每人剛好一張紙
    }
    expect(r.oweNames).toEqual([]);
  });

  test('a negative net pay is not a receipt: it gets a separate deduction notice to pay back', async ({ page }) => {
    await openPortal(page);
    const r = await build(page, { A007: { gross: 31234, net: 28888 }, B006: { gross: 20000, net: -1500 } }, ['A007', 'B006']);
    expect(r.recv.names).toHaveLength(1); expect(r.recv.names[0]).toMatch(/^A007 /);   // 負數的人不在簽收清冊
    expect(r.owe.names).toHaveLength(1);  expect(r.owe.names[0]).toMatch(/^B006 /);
    const x = r.owe.xml[0];
    for (const w of ['薪資代扣繳款單（實發為負數）', '應自行繳納金額', '員工簽名', '收款人簽名']) expect(x).toContain(w);
    expect(x).toContain('<v>1500</v>');                                                // 金額用正數顯示「要繳多少」
    expect(x).not.toContain('<v>-');
    expect(r.recv.xml[0]).not.toContain('1500');
  });

  test('the payroll page offers the per-person Excel and the deduction notices when someone’s net is negative', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'run');
    await page.selectOption('#payMonth', '2026-08');
    await expect(page.locator('[data-cashxlsx]')).toBeVisible();
    await expect(page.locator('[data-owexlsx]')).toHaveCount(0);
    await expect(page.locator('#cashList')).toContainText('每位員工一頁');
    await page.evaluate(() => { payrun('2026-08').adj['A007'] = [{ label: 'e2e 大額扣款', reason: 'test', amount: -9999999 }]; render(); });
    await expect(page.locator('[data-owexlsx]')).toContainText('1 位實發為負數');
    await expect(page.locator('#cashList .note.warn')).toContainText('不能領款簽收');
    await expect(page.locator('#cashList .note.warn')).toContainText('A007');
    await expect(page.locator('[data-cashxlsx]')).toBeVisible();                       // 其他現金領薪的同仁還是照常簽收
  });

  test('the guide records the receipt sheets', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    const sec = page.locator('#newv35');
    for (const w of ['薪資發放簽收清冊', '每位員工一個工作頁', '代扣單']) await expect(sec).toContainText(w);
  });
});

/* ================================================================ */
/* 12/3：權限對照表與職稱整合——每個職稱掛在權限對照表的一欄（單一來源在組織架構設定），身分的權限由人員的職稱決定 */
test.describe('Permission matrix and titles are linked (3 Dec)', () => {
  const openOrg = async (page, role) => { await openPortal(page); await setRole(page, role); await go(page, 'ann', 'orgcfg'); };

  test('every title sits on a matrix column, and every role gets the same column as before through its persona’s title', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => ({ titles: Object.fromEntries(Object.keys(TITLES).map(k => [k, permColOfTitle(k)])),
      roles: Object.fromEntries(Object.keys(ROLE_COL).map(k => [k, [roleCol(k), ROLE_COL[k]]])), dsn: titlesOfCol('dsn'), hsv: titlesOfCol('hsv'), cml: titlesOfCol('cml'), s3: titlesOfCol('sub:S3') }));
    expect(r.titles).toEqual({ boss: 'boss', mgr: 'mgr', hrd: 'hrd', trn: 'trn', acc: 'acc', it: 'it', dir: 'dir', sup: 'sup', cm: 'cm', sw: 'dsn', rn: 'dsn', ca: 'sub:S1', drv: 'sub:S2', hca: 'sub:S3' });
    for (const [role, [now, old]] of Object.entries(r.roles)) expect([role, now]).toEqual([role, old]);                        // 15 個身分，欄位和整合前一樣
    expect([r.dsn, r.hsv, r.cml, r.s3]).toEqual([['sw', 'rn'], [], [], ['hca']]);                                           // 居服主管、A個管主管沒有對應職稱
  });

  test('changing the column of a title changes what that role can do; an unlinked or deleted column falls back to the prototype rules', async ({ page }) => {
    await openPortal(page); await setRole(page, 'employee');
    const can = () => page.evaluate(() => [roleColLive(), itemAllowed('hr', 'emp')]);
    expect(await can()).toEqual(['sub:S1', false]);                                                                       // 照服員看不到員工資料
    await page.evaluate(() => { TITLES.ca.permCol = 'mgr'; });
    expect(await can()).toEqual(['mgr', true]);                                                                           // 掛到管理者欄：看得到
    await page.evaluate(() => { TITLES.ca.permCol = ''; });
    expect(await can()).toEqual([null, false]);                                                                           // 未對應：退回原型的基本權限
    await page.evaluate(() => { TITLES.ca.permCol = 'sub:S1'; state.subcats = subcats().filter(z => z.id !== 'S1'); });
    expect(await page.evaluate(() => [permColOfTitle('ca'), roleCol('employee'), roleColLive()])).toEqual(['', '', null]);   // 欄位被刪掉＝未對應
  });

  test('org settings: each title has a column picker; a new title starts unlinked, is flagged on the matrix page, and linking it clears the warning', async ({ page }) => {
    await openOrg(page, 'hr');
    const pick = k => page.locator(`[data-orgpc="${k}"]`);
    expect(await pick('hca').locator('option').count()).toBe(16);                                                         // 未對應＋15 欄
    await expect(pick('hca')).toHaveValue('sub:S3'); await expect(pick('sw')).toHaveValue('dsn');
    await page.fill('[data-orgadd="title"] input[name="zh"]', '行政助理'); await page.click('[data-orgadd="title"] button[type="submit"]');
    const row = page.locator('tr', { has: page.locator('input[data-orgcfg="title"][value="行政助理"]') });
    await expect(row.locator('select[data-orgpc]')).toHaveValue(''); await expect(row.locator('.chip.warn')).toContainText('未對應');
    await setRole(page, 'admin'); await go(page, 'perm', 'matrix');
    await expect(page.locator('#titleLink .note.warn')).toContainText('行政助理');
    await expect(page.locator('#titleLink tr[data-pcol="dsn"]')).toContainText('社工'); await expect(page.locator('#titleLink tr[data-pcol="dsn"]')).toContainText('護理師');
    await expect(page.locator('#titleLink tr[data-pcol="hsv"]')).toContainText('沒有職稱');
    const n = await page.evaluate(() => STAFF.filter(x => x.title === 'sw' || x.title === 'rn').length); expect(n).toBeGreaterThan(0);
    await expect(page.locator('#titleLink tr[data-pcol="dsn"] td').last()).toHaveText(String(n)); await expect(page.locator('#titleLink tr[data-pcol="hsv"] td').last()).toHaveText('0');   // 人數＝掛在這欄的職稱的人數合計
    await setRole(page, 'hr'); await go(page, 'ann', 'orgcfg');
    const key = await page.evaluate(() => Object.keys(TITLES).find(k => TITLES[k].zh === '行政助理'));
    await pick(key).selectOption('hrd'); await expect(page.locator('.toast')).toContainText('權限欄位');
    expect(await page.evaluate(k => TITLES[k].permCol, key)).toBe('hrd');
    await setRole(page, 'admin'); await go(page, 'perm', 'matrix');
    await expect(page.locator('#titleLink .note.warn')).toHaveCount(0); await expect(page.locator('#titleLink tr[data-pcol="hrd"]')).toContainText('行政助理');
  });

  test('the employee record shows the permission column of the title (HR and admin only); the payroll basis follows the title flags and the company', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'hr', 'emp');
    await page.click('tr[data-emp="A004"]'); await expect(page.locator('#empPermCol')).toContainText('一般員工：照服員');
    await page.keyboard.press('Escape');
    const r = await page.evaluate(() => { const o1 = STAFF.find(s => s.title === 'hca' && s.unit === 'O1'), o3 = STAFF.find(s => s.title === 'hca' && s.unit === 'O3'), z = p => payLabel(p).zh; const a = [o1 && z(o1), o3 && z(o3)];
      TITLES.hca.flags.hourly = false; const b = [z(o1), isSplitPay(o1)]; TITLES.hca.flags.hourly = true; return { a, b, split: [isSplitPay(o1), o3 ? isSplitPay(o3) : null] }; });
    expect(r.a[0]).toContain('拆帳制'); if (r.a[1]) expect(r.a[1]).not.toContain('拆帳制');                                  // 誠馨：拆帳制；牛津：沒有拆帳制
    expect(r.b[1]).toBe(false); expect(r.split[0]).toBe(true);                                                           // 拿掉「時薪／拆帳」屬性就不是拆帳制
  });
});

/* 12/3：月薪制津貼清冊只處理一家公司（下載範本與匯入檢查） */
test('monthly pay allowance roster: one company at a time for the template and for import checks', async ({ page }) => {
  await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'monthly');
  const info = await page.evaluate(() => { const m = payDefault(), per = {}; STAFF.forEach(s => { if (onRoster(s, m) && !isHourlyPay(s) && BONUS_DEFAULT_TITLES.includes(s.title)) (per[s.unit] = per[s.unit] || []).push(s.id); });
    const units = Object.keys(per); return { per, units, hourly: STAFF.find(s => isHourlyPay(s)).id }; });
  expect(info.units.length).toBeGreaterThan(1);
  const [u1, u2] = info.units;
  await expect(page.locator('#bonusUnit option')).not.toHaveCount(1);
  await page.selectOption('#bonusUnit', u1);
  const rost = await page.evaluate(() => { const R = bonusRoster(payDefault()); return [...R.def, ...R.picked, ...R.rest].map(x => x.unit); });
  expect(new Set(rost)).toEqual(new Set([u1]));                                                   // 名單只剩這家公司
  await page.evaluate(() => { window.saveBlob = (b, n) => { window.__name = n; }; });
  await page.click('#bonusTpl');
  const out = await page.evaluate(() => ({ rows: bonusTplRows(payDefault()), name: window.__name }));
  const head = out.rows[0], idCol = head.indexOf('工號'), titleCol = head.indexOf('職稱');
  expect(titleCol).toBeGreaterThan(-1);                                                           // 範本有職稱欄
  const listed = out.rows.slice(1).filter(r => r[idCol]).map(r => r[idCol]);
  expect(listed.sort()).toEqual([...info.per[u1]].sort());                                        // 只有這家公司的督導與 A 個管
  expect(out.name).toContain(await page.evaluate(u => unit(u).zh, u1));
  // 匯入：別家公司的人、時薪制的人都被擋下
  const r2 = await page.evaluate(([a, b, h, u]) => { const row = id => ['', '', '', '', id, '訪案津貼', 3, '', ''], hd = ['公司別', '部門別', '職稱', '姓名', '工號', '獎金類別', '數量', '金額', '說明'];
    const o = bonusParse([hd, row(a), row(b), row(h)], { unit: u }); return { errs: o.errors.map(e => e.why), ok: Object.keys(o.by) }; }, [info.per[u1][0], info.per[u2][0], info.hourly, u1]);
  expect(r2.ok).toEqual([info.per[u1][0]]);
  expect(r2.errs.some(w => w.includes('不屬於所選公司'))).toBe(true);
  expect(r2.errs.some(w => w.includes('不是月薪制'))).toBe(true);
});

/* 12/3：薪資試算匯出只匯出選取的人，並遵守目前選的公司範圍 */
test('pay run: the draft CSV exports only the selected people within the chosen company', async ({ page }) => {
  await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'run');
  await page.evaluate(() => { window.__dl = []; window.downloadCSV = (d, n) => window.__dl.push({ n, d }); });
  const idsIn = () => page.locator('tr[data-payemp]').evaluateAll(rs => rs.map(r => r.dataset.payemp));
  const csvIds = d => d.split('\n').slice(1, -1).map(l => l.split(',')[0]);                        // 去掉表頭與合計列
  let all = await idsIn(); expect(all.length).toBeGreaterThan(3);
  await page.click('[data-paycsv]');
  let csv = await page.evaluate(() => window.__dl.pop());
  expect(csvIds(csv.d).sort()).toEqual([...all].sort());                                           // 預設：畫面上全部的人
  // 只勾兩個人
  await page.uncheck('[data-payselvis]');
  await expect(page.locator('[data-paycsv]')).toBeDisabled();
  await page.check(`tr[data-payemp="${all[0]}"] [data-paysel]`); await page.check(`tr[data-payemp="${all[2]}"] [data-paysel]`);
  await expect(page.locator('[data-paycsv]')).toContainText('2 人');
  await page.click('[data-paycsv]');
  csv = await page.evaluate(() => window.__dl.pop());
  expect(csvIds(csv.d).sort()).toEqual([all[0], all[2]].sort());
  const total = await page.evaluate(ids => { const m = payDefault(), r = allPay(m); return Math.round(ids.reduce((a, i) => a + r[i].net, 0)); }, [all[0], all[2]]);
  expect(csv.d.trim().split('\n').pop()).toContain(String(total));                                 // 合計列只算選到的人
  await expect(page.locator('tr[data-payemp] [data-paysel]:checked')).toHaveCount(2);
  // 點勾選框不會打開薪資單
  await expect(page.locator('#payslipDrawer, .drawer.open')).toHaveCount(0);
  // 換成單一公司：匯出只含那家公司，不會夾帶其他公司的人
  await page.check('[data-payselvis]');
  const offices = await page.evaluate(() => OFFICES.map(o => o.id));
  let tested = false;
  for (const o of offices) {
    await page.evaluate(id => { state.office = id; render(); }, o);
    const ids = await idsIn(); if (!ids.length || ids.length === all.length) continue;
    await page.click('[data-paycsv]');
    csv = await page.evaluate(() => window.__dl.pop());
    expect(csvIds(csv.d).sort()).toEqual([...ids].sort()); tested = true; break;
  }
  expect(tested).toBe(true);
});

/* 12/3：薪資發放——銀行出帳資料與員工全選／個別選取 */
test('pay run: bank transfer file lists only positive-net bank staff, select all / individual drives every export', async ({ page }) => {
  await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'run');
  await page.evaluate(() => { window.__dl = []; window.downloadCSV = (d, n) => window.__dl.push({ n, d }); window.saveBlob = (b, n) => window.__dl.push({ n }); });
  const info = await page.evaluate(() => { const m = payDefault(), res = allPay(m); return { m, ids: STAFF.filter(s => activeUnitIds().includes(s.unit) && res[s.id] && payMethodOf(s.id) === 'bank' && res[s.id].net > 0).map(s => s.id), cash: STAFF.filter(s => res[s.id] && payMethodOf(s.id) === 'cash').map(s => s.id) }; });
  expect(info.ids.length).toBeGreaterThan(2);
  const rows = page.locator('#bankList [data-paysel]');
  await expect(rows).toHaveCount(info.ids.length);
  await expect(page.locator('#bankList [data-payselall="bank"]')).toBeChecked();                 // 預設全選
  await expect(page.locator('#bankList')).not.toContainText(/\d{10,}/);                           // 畫面只顯示末 4 碼
  await page.click('[data-bankcsv]');
  let csv = await page.evaluate(() => window.__dl.pop());
  expect(csv.n).toBe(`銀行出帳資料_${info.m}.csv`);
  expect(csv.d.split('\n').length).toBe(info.ids.length + 1);
  expect(csv.d).toContain(info.ids[0]);
  // 全不選：匯出按鈕不能按；個別勾選一人：只匯出這個人
  await page.uncheck('#bankList [data-payselall="bank"]');
  await expect(page.locator('[data-bankcsv]')).toBeDisabled(); await expect(page.locator('[data-bankxlsx]')).toBeDisabled();
  await page.check(`#bankList [data-paysel="${info.ids[1]}"]`);
  await expect(page.locator('[data-bankxlsx]')).toContainText('1 人');
  await page.click('[data-bankcsv]');
  csv = await page.evaluate(() => window.__dl.pop());
  expect(csv.d.split('\n').length).toBe(2); expect(csv.d).toContain(info.ids[1]); expect(csv.d).not.toContain(info.ids[0]);
  await page.click('[data-bankxlsx]');
  expect((await page.evaluate(() => window.__dl.pop())).n).toBe(`銀行出帳資料_${info.m}.xlsx`);
  await page.check('#bankList [data-payselall="bank"]');
  await expect(page.locator('[data-bankxlsx]')).toContainText(`${info.ids.length} 人`);
  // Excel：一家銀行一個工作頁，每頁有小計；兆豐、土地銀行是主要往來銀行
  const book = await page.evaluate(m => { const res = allPay(m), ids = STAFF.filter(s => res[s.id] && payMethodOf(s.id) === 'bank' && res[s.id].net > 0).map(s => s.id);
    const t = [['員工編號', '姓名', '銀行', '分行', '帳號', '金額', '附言'], ...bankRows(res, ids).map(r => [...r, '薪資 ' + m])];
    return { sheets: bankBook(t, m).map(x => [x.name, x.rows.length - 2, x.rows[x.rows.length - 1][5]]), total: t.slice(1).reduce((a, r) => a + r[5], 0) }; }, info.m);
  expect(book.sheets.map(x => x[0])).toEqual(expect.arrayContaining(['兆豐銀行', '土地銀行']));
  expect(book.sheets.reduce((a, x) => a + x[1], 0)).toBe(info.ids.length);                         // 每個人都在某一頁
  expect(book.sheets.reduce((a, x) => a + x[2], 0)).toBe(book.total);                              // 各頁小計加起來等於總額
  // 現金簽收清冊用同一份選取
  if (info.cash.length) {
    await page.uncheck(`#cashList [data-paysel="${info.cash[0]}"]`);
    expect(await page.evaluate(m => { const res = allPay(m); return paySheets(res, m, STAFF.filter(s => payMethodOf(s.id) === 'cash').map(s => s.id).filter(paySelOn)).recv.length; }, info.m)).toBe(info.cash.length - 1);
  }
  // 員工只能看到自己的薪資、看不到這一頁；沒有薪資權限的人不能匯出
  await setRole(page, 'employee');
  expect(await page.evaluate(() => can('salary'))).toBeFalsy();
});

/* 12/3：簽核申請單送出後也跳到「表單追蹤」，並列在追蹤表裡可篩選、可抽單 */
test('approval forms: submitting jumps to 表單追蹤, the request is listed there and can be withdrawn', async ({ page }) => {
  await openPortal(page); await setRole(page, 'employee');
  await go(page, 'desk', 'biz');
  await page.click('[data-biznew="trip2"]');
  await page.fill('#bizForm [name="dest"]', '台北'); await page.fill('#bizForm [name="amount"]', '1000'); await page.fill('#bizForm [name="note"]', '開會');
  await page.click('#bizForm button[type="submit"]');
  await expect(page.locator('[data-dform="track"]')).toHaveAttribute('aria-current', 'true');       // 和請假、加班、補打卡等一樣跳到表單追蹤
  await expect(page.locator('#view')).toContainText('出差申請');
  await page.selectOption('#trkForm', '出差申請');
  await expect(page.locator('#trkCount')).toContainText('1');
  const wd = page.locator('[data-withdraw^="BZ"], [data-withdraw^="T"], [data-withdraw]').first();
  await wd.click();
  await expect(page.locator('#view')).toContainText('已抽單');
});

/* 11/19 會議：組織架構設定連動所有部門／職稱／單位下拉選單 */
test.describe('11/19 meeting: org settings drive every department / title / unit dropdown', () => {
  const openOrg = async (page, role) => { await openPortal(page); await setRole(page, role); await go(page, 'ann', 'orgcfg'); };
  const cfgIn = (page, kind, key, f) => page.locator(`[data-orgcfg="${kind}"][data-key="${key}"][data-f="${f}"]`);
  const openAddEmp = async page => { await go(page, 'hr', 'emp'); await page.click('[data-newemp]'); };
  const opts = (page, sel) => page.locator(`${sel} option`).allTextContents();

  test('no English-name column; the title table’s second column is 身份; filters are dropdowns of existing values', async ({ page }) => {
    await openOrg(page, 'hr');
    await expect(page.locator('#orgCfg')).not.toContainText('英文名稱');
    await expect(page.locator('#orgCfg [data-f="en"], #orgCfg [data-orgfac][data-f="en"], #orgCfg [name="en"]')).toHaveCount(0);
    const heads = await page.locator('#orgCfg table').first().locator('thead tr').first().locator('th').allTextContents();
    expect(heads[1]).toContain('身份');
    const f = page.locator('#orgCfg select[data-tfcol="1"]').first();                               // 身份欄的篩選是下拉
    await expect(f).toBeVisible();
    await expect(page.locator('#orgCfg input[type="search"]')).toHaveCount(0);                        // 沒有要自己打字的篩選框
    const n0 = await page.locator('#orgCfg table').first().locator('tbody tr:visible').count();
    await f.selectOption({ index: 1 });
    expect(await page.locator('#orgCfg table').first().locator('tbody tr:visible').count()).toBeLessThan(n0);
    // 新增職稱只要中文名稱
    await page.fill('[data-orgadd="title"] [name="zh"]', '測試身份'); await page.click('[data-orgadd="title"] button');
    await expect(page.locator('#orgCfg input[value="測試身份"]')).toHaveCount(1);
  });

  test('only HR and the system administrator can edit; everyone else only sees the chart', async ({ page }) => {
    await openPortal(page);
    for (const role of ['employee', 'manager']) {                                    // 其他身分連分頁都看不到
      await setRole(page, role); await go(page, 'ann');
      await expect(page.locator('[data-tab="orgcfg"]')).toHaveCount(0);
    }
    for (const role of ['hr', 'admin']) { await setRole(page, role); await go(page, 'ann', 'orgcfg'); await expect(page.locator('#orgCfg')).toBeVisible(); }
  });

  test('renaming a title updates the add-employee dropdown, the people shown and the org chart', async ({ page }) => {
    await openOrg(page, 'hr');
    expect(await page.evaluate(() => person('A004').zh)).toBe('照服員');
    await cfgIn(page, 'title', 'ca', 'zh').fill('照顧服務員');
    await cfgIn(page, 'title', 'ca', 'zh').dispatchEvent('change');
    await expect(page.locator('.toast')).toContainText('所有下拉選單已同步');
    expect(await page.evaluate(() => [person('A004').zh, person('A007').zh])).toEqual(['照顧服務員', '照顧服務員']);   // 所有人身上的職稱文字跟著變
    await openAddEmp(page);
    expect(await opts(page, '#newEmpForm select[name="title"]')).toContain('照顧服務員');
    expect(await opts(page, '#newEmpForm select[name="title"]')).not.toContain('照服員');
    await page.click('aside.drawer button.x');
    await setRole(page, 'admin'); await go(page, 'perm', 'orgfn');
    await expect(page.locator('#view')).toContainText('照顧服務員');                              // 組織圖上的職稱
    await expect(page.locator('#view')).not.toContainText('照服員');
  });

  test('a new department appears in the dropdowns once it is placed under a unit; retiring hides it but keeps people', async ({ page }) => {
    await openOrg(page, 'hr');
    await page.fill('[data-orgadd="dept"] input[name="zh"]', '營運企劃');
    await page.click('[data-orgadd="dept"] button');
    await expect(page.locator('.toast')).toContainText('營運企劃');
    await openAddEmp(page);                                                          // 還沒放進任何單位，部門選單不會出現
    await page.selectOption('#neUnit', 'O2');
    expect(await opts(page, '#neDept')).not.toContain('營運企劃');
    await page.click('aside.drawer button.x');
    await go(page, 'ann', 'orgcfg');
    const key = await page.evaluate(() => Object.keys(DEPTS).find(k => DEPTS[k].zh === '營運企劃'));
    await page.check(`[data-orgfd="F3:${key}"]`);                                      // 放進誠芯
    await openAddEmp(page);
    await page.selectOption('#neUnit', 'O2');
    expect(await opts(page, '#neDept')).toContain('營運企劃');
    await page.click('aside.drawer button.x');
    await go(page, 'ann', 'orgcfg');
    await page.click(`[data-orgoff="dept:${key}"]`);                                   // 停用
    await openAddEmp(page);
    await page.selectOption('#neUnit', 'O2');
    expect(await opts(page, '#neDept')).not.toContain('營運企劃');
    await page.click('aside.drawer button.x');
    await go(page, 'ann', 'orgcfg');
    await page.click('[data-orgoff="title:sw"]');                                      // 停用「社工」：選單不再出現，已經在用的人照舊顯示
    await expect(page.locator('.toast')).toContainText('人使用中，照舊顯示');
    await openAddEmp(page);
    expect(await opts(page, '#newEmpForm select[name="title"]')).not.toContain('社工');
    expect(await page.evaluate(() => person('A005').zh)).toBe('社工');
  });

  test('the org chart department filter follows the department list', async ({ page }) => {
    await openOrg(page, 'hr');
    await cfgIn(page, 'dept', 'day', 'zh').fill('日間照顧');
    await cfgIn(page, 'dept', 'day', 'zh').dispatchEvent('change');
    await setRole(page, 'admin'); await go(page, 'perm', 'orgfn');
    expect(await opts(page, '#orgDept')).toContain('日間照顧');
    expect(await opts(page, '#orgDept')).not.toContain('日照');
  });

  test('blank or duplicate names are refused, and a department in use cannot be removed from its unit', async ({ page }) => {
    await openOrg(page, 'hr');
    await cfgIn(page, 'title', 'ca', 'zh').fill('   ');
    await cfgIn(page, 'title', 'ca', 'zh').dispatchEvent('change');
    await expect(page.locator('.toast')).toContainText('不能空白');
    expect(await page.evaluate(() => TITLES.ca.zh)).toBe('照服員');
    await cfgIn(page, 'title', 'ca', 'zh').fill('護理師');                              // 與另一個職稱同名
    await cfgIn(page, 'title', 'ca', 'zh').dispatchEvent('change');
    await expect(page.locator('.toast')).toContainText('已經有同名');
    expect(await page.evaluate(() => TITLES.ca.zh)).toBe('照服員');
    await page.fill('[data-orgadd="title"] input[name="zh"]', '社工');
    await page.click('[data-orgadd="title"] button');
    await expect(page.locator('.toast')).toContainText('已經有同名');
    await expect(page.locator('[data-orgfd="F1:day"]')).toBeDisabled();                // 協會的日照有人在用
  });

  test('the guide records the org settings', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    const sec = page.locator('#newv35');
    for (const w of ['組織架構設定', '連動所有下拉選單', '停用']) await expect(sec).toContainText(w);
  });
});

/* ================================================================ */
/* 11/18 會議紀錄：新增員工時，選了部門，職稱選單自動連動該部門的職稱（依組織圖） */
test.describe('11/19 meeting: department drives the title dropdown', () => {
  const openAddEmp = async (page, role = 'hr') => { await openPortal(page); await setRole(page, role); await go(page, 'hr', 'emp'); await page.click('[data-newemp]'); };
  const titles = page => page.locator('#neTitle option').allTextContents();

  test('picking a department lists only that department’s titles, and switching company refreshes both', async ({ page }) => {
    await openAddEmp(page);
    expect(await page.inputValue('#neDept')).toBe('day');                              // 預設：協會的第一個部門
    expect(await titles(page)).toEqual(['日照主管', '社工', '護理師', '照服員', '司機']);
    await page.selectOption('#neDept', 'home');
    expect(await titles(page)).toEqual(['居家服務督導', '居服員']);
    await page.selectOption('#neDept', 'comm');
    expect(await titles(page)).toEqual(['個案管理員']);
    await page.selectOption('#neUnit', 'HQ');                                         // 換公司：部門與職稱一起更新
    expect(await page.inputValue('#neDept')).toBe('exec');
    expect(await titles(page)).toEqual(['老闆', '管理者']);
    await page.selectOption('#neDept', 'adm');
    expect(await titles(page)).toEqual(['人資', '教育訓練專員', '會計']);
  });

  test('HR sets which departments a title belongs to; the add-employee form follows', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'ann', 'orgcfg');
    await page.check('[data-orgtd="rn:comm"]');                                        // 護理師也屬於社區整合型中心
    await expect(page.locator('.toast')).toContainText('護理師');
    await expect(page.locator('[data-orgtd="rn:day"]')).toBeDisabled();                 // 有人在用的配對不能拿掉
    await page.fill('[data-orgadd="title"] input[name="zh"]', '行政助理');
    await page.click('[data-orgadd="title"] button');
    await expect(page.locator('.toast')).toContainText('勾選它適用哪些部門');
    await go(page, 'hr', 'emp'); await page.click('[data-newemp]');
    await page.selectOption('#neDept', 'comm');
    expect(await titles(page)).toEqual(['個案管理員', '護理師']);                      // 新勾選的出現；新職稱還沒指定部門，不出現
    await page.selectOption('#neDept', 'home');
    expect(await titles(page)).not.toContain('行政助理');
    await page.click('aside.drawer button.x');
    await go(page, 'ann', 'orgcfg');
    const key = await page.evaluate(() => Object.keys(TITLES).find(k => TITLES[k].zh === '行政助理'));
    await page.check(`[data-orgtd="${key}:home"]`);
    await go(page, 'hr', 'emp'); await page.click('[data-newemp]');
    await page.selectOption('#neDept', 'home');
    expect(await titles(page)).toContain('行政助理');
  });

  test('a department with no titles says so and cannot be submitted', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'ann', 'orgcfg');
    await page.fill('[data-orgadd="dept"] input[name="zh"]', '營運企劃');
    await page.click('[data-orgadd="dept"] button');
    const key = await page.evaluate(() => Object.keys(DEPTS).find(k => DEPTS[k].zh === '營運企劃'));
    await page.check(`[data-orgfd="F3:${key}"]`);
    await go(page, 'hr', 'emp'); await page.click('[data-newemp]');
    await page.selectOption('#neUnit', 'O2'); await page.selectOption('#neDept', key);
    await expect(page.locator('#neTitle option')).toHaveText('（這個部門還沒有設定職稱）');
    await page.fill('#newEmpForm input[name="name"]', '測試新人');
    await page.click('#newEmpForm button[type="submit"]');
    await expect(page.locator('#newEmpForm')).toBeVisible();                            // 沒選到職稱，表單送不出去
  });

  test('the guide records the department-to-title link', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const w of ['部門→職稱', '適用部門']) await expect(page.locator('#newv35')).toContainText(w);
  });
});

/* ================================================================ */
/* 11/19：勞保、健保、勞退分級表（依生效日換表）與每位員工的保費、稽核畫面 */
test.describe('11/19 meeting: labor / health / pension grade tables and premiums', () => {
  const E = (page, fn, arg) => page.evaluate(fn, arg);

  test('the official tables are loaded whole and look up the right grade (boundaries, top level, part-time notes)', async ({ page }) => {
    await openPortal(page);
    const r = await E(page, () => {
      const v = k => insVer(k, '2026-09');
      return {
        levels: [INS_TABLES.labor[0].rows.length, INS_TABLES.labor[1].rows.length, INS_TABLES.health[0].rows.length, INS_TABLES.pension[0].rows.length],
        labor: [28000, 29500, 29501, 30300, 30301, 45800, 99999].map(x => insGrade(v('labor'), x).amt),
        labor116: [30000, 30900, 30901, 43901, 99999].map(x => insGrade(insVer('labor', '2027-03'), x).amt),
        part: [10000, 11100, 12000, 20000, 28600, 29000].map(x => insLaborGrade(v('labor'), x, true).amt),
        notPart: [20000].map(x => insLaborGrade(v('labor'), x, false).amt),
        part116: [28591, 29500, 29501].map(x => insLaborGrade(insVer('labor', '2027-03'), x, true).amt),
        health: [29500, 29501, 150000, 150001, 303000, 303001, 400000].map(x => insGrade(v('health'), x).amt),
        pension: [1000, 1500, 1501, 29500, 147900, 147901, 999999].map(x => insGrade(v('pension'), x).amt)
      };
    });
    expect(r.levels).toEqual([11, 10, 58, 62]);                                  // 勞保 115 年 11 級、116 年 10 級；健保 58 級；勞退 62 級
    expect(r.labor).toEqual([29500, 29500, 30300, 30300, 31800, 45800, 45800]);
    expect(r.labor116).toEqual([30900, 30900, 31800, 45800, 45800]);
    expect(r.part).toEqual([11100, 11100, 12540, 20008, 29500, 29500]);          // 備註三、備註二、超過備註二改依第 1 級
    expect(r.notPart).toEqual([29500]);                                          // 非部分工時一律依主表（11,100 不是一般員工的最低級）
    expect(r.part116).toEqual([29500, 29500, 30900]);
    expect(r.health).toEqual([29500, 30300, 150000, 156400, 303000, 313000, 313000]);
    expect(r.pension).toEqual([1500, 1500, 3000, 29500, 147900, 150000, 150000]);
  });

  test('premiums follow the rules: labor 20% / 70%, health 30% per head / 60% × 1.56, pension 6% (hand-checked numbers)', async ({ page }) => {
    await openPortal(page);
    const r = await E(page, () => { const a = insCalc('2026-09', { labor: 29500, health: 29500, pension: 29500, dep: 2, selfPct: 3 }), b = insCalc('2026-09', { health: 29500, dep: 9 });
      return { lab: [a.lab.ee, a.lab.er], hel: [a.hel.ee1, a.hel.ee, a.hel.er], pen: [a.pen.er, a.pen.ee], dep9: b.hel.dep, tot: [a.ee, a.er] }; });
    expect(r.lab).toEqual([738, 2582]);              // 勞保局算法（分開進位）：個人 678.5→679＋59＝738；雇主 2,374.75→2,375＋206.5→207＝2,582
    expect(r.hel).toEqual([458, 1374, 1428]);        // 個人 457.5 → 458，本人＋眷屬 2 口＝1,374；雇主 1,428（與健保署負擔金額表一致）
    expect(r.pen).toEqual([1770, 885]);
    expect(r.dep9).toBe(3);                          // 眷屬最多計 3 口
    expect(r.tot).toEqual([738 + 1374 + 885, 2582 + 1428 + 1770]);
  });

  test('the table and rate version follow the pay month; unverified rates are marked', async ({ page }) => {
    await openPortal(page);
    const r = await E(page, () => ({ a: insVer('labor', '2026-12').eff, b: insVer('labor', '2027-01').eff, c: insVer('health', '2027-06').eff,
      ok115: insRate('2026-06').ok, ok116: insRate('2027-02').ok, p116: insCalc('2027-02', { labor: 30900 }).lab.ee, p115: insCalc('2026-02', { labor: 30900 }).lab.ee }));
    expect(r).toMatchObject({ a: '2026-01-01', b: '2027-01-01', c: '2026-01-01', ok115: true, ok116: false });
    expect(r.p116).toBe(804);                         // 30,900 × 12% × 20% = 741.6→742，就保 61.8→62（合併算 803.4→803 是舊的錯法）
    expect(r.p115).toBe(773);                         // 710.7→711＋61.8→62
  });

  test('the payroll uses the same engine: this tab equals the payslip figures for everyone', async ({ page }) => {
    await openPortal(page);
    const bad = await E(page, () => { const m = payDefault(), out = [];
      insRows(m).forEach(r => { const p = calcPay(r.s.id, m);
        if (p.labor + p.health + p.pension !== r.C.lab.ee + r.C.hel.ee + r.C.pen.ee) out.push(r.s.id + ' employee');
        if (p.er.labor !== r.C.lab.er || p.er.health !== r.C.hel.er || p.er.pension !== r.C.pen.er) out.push(r.s.id + ' employer'); });
      return { out, n: insRows(m).length }; });
    expect(bad.n).toBeGreaterThan(20);
    expect(bad.out).toEqual([]);
  });

  test('HR sees the tab: totals add up, a row opens the working, occupational rate stays “not set” until entered', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'ins');
    await expect(page.locator('#insVers')).toContainText('勞動部 114/11/21 勞動保 2 字第 1140091863 號令');
    await expect(page.locator('#insVers')).toContainText('已公布，尚未生效');                  // 116 年的勞保表已經載入
    await expect(page.locator('#insVers')).toContainText('已查證');
    const rows = page.locator('#insRun tbody tr[data-insemp]');
    expect(await rows.count()).toBeGreaterThan(20);
    const sums = await page.evaluate(() => { const m = insMonthNow(), t = insTotals(insRows(m)); return { ee: t.ee, er: t.er, n: t.n }; });
    expect(sums.n).toBe(await rows.count());
    await expect(page.locator('#insRun .tile').first()).toContainText('NT$' + sums.ee.toLocaleString('en-US'));
    await expect(page.locator('#insRun')).toContainText('待設定');                              // 職災費率沒填，不用假數字
    await rows.first().click();
    const d = page.locator('aside.drawer');
    for (const w of ['薪資基準', '勞保', '健保', '勞退', '合計', '投保異動紀錄', '全民健康保險投保金額分級表', '1140091863', '待設定']) await expect(d).toContainText(w);
    await page.click('aside.drawer button.x');
    const before = (await page.locator('#insRun .tile .v').nth(1).textContent());
    await page.fill('[data-insocc="O1:industry"]', '0.21');
    await page.locator('[data-insocc="O1:industry"]').dispatchEvent('change');
    expect(await page.locator('#insRun .tile .v').nth(1).textContent()).not.toBe(before);   // 填了就算進雇主負擔
    await expect(page.locator('[data-insocc="O1:industry"]')).toHaveValue('0.21');
  });

  test('the Excel for checking has one sheet for people, one per unit and one for versions; managers are view-only', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'ins');
    const r = await page.evaluate(async () => { const sh = insSheets(insMonthNow()), t = new TextDecoder().decode(new Uint8Array(await buildXlsxBook(sh).arrayBuffer()));
      const T = insTotals(insRows(insMonthNow()));
      return { names: [...t.matchAll(/<sheet name="([^"]*)"/g)].map(m => m[1]), head: sh[0].rows[1].slice(0, 3), n: sh[0].rows.length - 3, totalEe: sh[0].rows[sh[0].rows.length - 1][16], T: T.ee, hasNotice: t.includes('1140091863') }; });
    expect(r.names).toEqual(['每位員工', '單位合計', '版本與費率']);
    expect(r.head).toEqual(['員編', '姓名', '單位']);
    expect(r.totalEe).toBe(r.T);
    expect(r.n).toBeGreaterThan(20);
    expect(r.hasNotice).toBe(true);
    await setRole(page, 'manager');
    await expect(page.locator('[data-insocc="O1:industry"]')).toBeDisabled();
  });

  test('the guide records the insurance tab', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const w of ['勞健退', '分級表', '1140091863']) await expect(page.locator('#newv35')).toContainText(w);
  });
});

/* ================================================================ */
/* 11/19：上傳政府公告自動讀取（真實的政府 PDF）、預覽、檢查、比對、確認後生效、作廢與紀錄 */
test.describe('11/19 meeting: upload the government notice and let the system read it', () => {
  const GOV = path.resolve(__dirname, 'fixtures/gov');
  const FILES = { labor115: '勞工保險投保薪資分級表_115.1.1.pdf', labor116: '勞工保險投保薪資分級表_116.1.1.pdf', health: '全民健康保險投保金額分級表115.01.01.pdf', pension: '勞工退休金月提繳分級表1150101.pdf' };
  const openIns = async (page, role = 'hr') => { await openPortal(page); await setRole(page, role); await go(page, 'pay', 'ins'); };
  const upload = async (page, key) => { await page.setInputFiles('#insFile', { name: FILES[key], mimeType: 'application/pdf', buffer: fs.readFileSync(path.join(GOV, FILES[key])) }); await expect(page.locator('#insDraft')).toBeVisible(); };
  const paste = async (page, text) => { if (await page.locator('#insPaste').isHidden()) await page.click('#insPasteToggle'); await page.fill('#insPaste', text); await page.click('#insPasteGo'); await expect(page.locator('#insDraft')).toBeVisible(); };
  /* 自己編的小表（只測流程用）：每行 第 N 級 區間 金額 */
  const mini = (eff, amts = [32000, 33300, 34800, 36300, 38200, 40100]) => ['勞工保險投保薪資分級表', eff ? `自 ${eff} 施行` : ''].concat(amts.map((a, i) => {
    const lo = i ? amts[i - 1] + 1 : null; return i === 0 ? `第 1 級 ${a.toLocaleString('en-US')} 元以下 ${a.toLocaleString('en-US')} 元` : i === amts.length - 1 ? `第 ${i + 1} 級 ${lo.toLocaleString('en-US')} 元以上 ${a.toLocaleString('en-US')} 元` : `第 ${i + 1} 級 ${lo.toLocaleString('en-US')} 元至 ${a.toLocaleString('en-US')} 元 ${a.toLocaleString('en-US')} 元`; })).join('\n');

  test('the four real notices are read correctly: type, effective date, notice number, every level', async ({ page }) => {
    await openIns(page);
    const want = { labor115: ['勞工保險投保薪資分級表', '1140091863', '11 級'], labor116: ['勞工保險投保薪資分級表', '1150092891', '10 級'], pension: ['勞工退休金月提繳分級表', '1140153598', '62 級'], health: ['全民健康保險投保金額分級表', '檔案內文沒有公告文號', '58 級'] };
    for (const [key, words] of Object.entries(want)) {
      await upload(page, key);
      for (const w of words) await expect(page.locator('#insDraft')).toContainText(w);
      if (key === 'health') { await expect(page.locator('#insDraft .chip.crit')).toHaveCount(1); await page.check('#insEffOk'); }   // 唯一沒過的是「生效日要人資確認」
      await expect(page.locator('#insDraft .chip.crit')).toHaveCount(0);                    // 自動檢查全部通過
      await expect(page.locator('#insDraft')).toContainText('完全相同');                       // 和已載入的版本逐級相同
      await page.click('#insDiscard');
    }
  });

  test('what is read equals the official tables level by level (read through the page, compared with the loaded versions)', async ({ page }) => {
    await openIns(page);
    const out = {};
    for (const [key, kind, i] of [['labor115', 'labor', 0], ['labor116', 'labor', 1], ['health', 'health', 0], ['pension', 'pension', 0]]) {
      await upload(page, key);
      out[key] = await page.evaluate(([k, idx]) => ({ same: JSON.stringify(state.insDraft.rows) === JSON.stringify(INS_TABLES[k][idx].rows), n: state.insDraft.rows.length, eff: state.insDraft.eff, low: state.insDraft.extras && state.insDraft.extras.low.length }), [kind, i]);
      await page.click('#insDiscard');
    }
    expect(out.labor115).toEqual({ same: true, n: 11, eff: '2026-01-01', low: 15 });
    expect(out.labor116).toEqual({ same: true, n: 10, eff: '2027-01-01', low: 16 });
    expect(out.health).toMatchObject({ same: true, n: 58, eff: '2026-01-01' });
    expect(out.pension).toMatchObject({ same: true, n: 62, eff: '2026-01-01' });
  });

  test('the health notice does not state its effective date: it is taken from the file name and must be confirmed', async ({ page }) => {
    await openIns(page); await upload(page, 'health');
    await expect(page.locator('#insEff')).toHaveValue('2026-01-01');
    await expect(page.locator('#insDraft')).toContainText('檔名');
    await expect(page.locator('#insConfirm')).toBeDisabled();                           // 沒勾「我確認」不能啟用
    await page.check('#insEffOk');
    await expect(page.locator('#insConfirm')).toBeEnabled();
    const guess = await page.evaluate(() => ['1150101', '115.01.01', '115_1_1', '(116.1.1)', '勞退1170615版'].map(n => insParseText('勞工保險投保薪資分級表', n).eff));
    expect(guess).toEqual(['2026-01-01', '2026-01-01', '2026-01-01', '2027-01-01', '2028-06-15']);
  });

  test('uploading the same notice again replaces it; the old version is kept as void and the numbers do not change', async ({ page }) => {
    await openIns(page);
    const before = await page.evaluate(() => insTotals(insRows(insMonthNow())).er);
    await upload(page, 'labor115');
    await expect(page.locator('#insDraft')).toContainText('確認後會取代它');
    await page.click('#insConfirm');
    await expect(page.locator('.toast')).toContainText('已啟用');
    const r = await page.evaluate(() => ({ ids: INS_TABLES.labor.map(v => v.id + (v.void ? ':void' : '')), er: insTotals(insRows(insMonthNow())).er, up: INS_TABLES.labor.find(v => v.src === 'upload') }));
    expect(r.ids.filter(x => x.endsWith(':void'))).toHaveLength(1);
    expect(r.er).toBe(before);
    expect(r.up.hash).toMatch(/^[0-9a-f]{64}$/);                                         // 留下原始檔的 SHA-256
    await expect(page.locator('#insVers')).toContainText('已作廢');
    await expect(page.locator('#insVers')).toContainText('人資上傳');
    await expect(page.locator('#insUp')).toContainText('啟用');                            // 上傳與決定紀錄
  });

  test('a new table takes effect from its date: earlier months keep the old table; dropdowns and suggested grades follow', async ({ page }) => {
    await openIns(page);
    await paste(page, mini('117 年 1 月 1 日'));
    await expect(page.locator('#insDraft')).toContainText('2028-01-01');
    await expect(page.locator('#insDraft')).toContainText('沒讀到備註二、三');                  // 提醒，但不擋
    await expect(page.locator('#insConfirm')).toBeEnabled();
    await page.click('#insConfirm');
    const r = await page.evaluate(() => ({ a: insVer('labor', '2027-12').eff, b: insVer('labor', '2028-01').eff, g: insGrade(insVer('labor', '2028-03'), 31000).amt, old: insGrade(insVer('labor', '2027-12'), 31000).amt,
      carried: insVer('labor', '2028-03').partTime }));
    expect(r).toMatchObject({ a: '2027-01-01', b: '2028-01-01', g: 32000, old: 31800 });
    expect(r.carried).toEqual([11100, 12540]);                                           // 沒讀到備註時沿用上一版
    // 一份從 2026-06 起適用的表：目前月份（2026-09）的版本改了，下拉選單與建議投保薪資都跟著改
    const before = await page.evaluate(() => [insAmts('labor').length, insRowFor(person('A004'), '2026-09').sugL.amt]);
    expect(before).toEqual([11, 38200]);
    await paste(page, mini('115 年 6 月 1 日', [30000, 31000, 33000, 35000, 37000, 41000]));
    await page.click('#insConfirm');
    const after = await page.evaluate(() => [insAmts('labor'), insRowFor(person('A004'), '2026-09').sugL.amt, insRowFor(person('A004'), '2026-05').sugL.amt]);
    expect(after).toEqual([[30000, 31000, 33000, 35000, 37000, 41000], 41000, 38200]);   // 薪資 38,000：新表 41,000；5 月還是舊表 38,200
  });

  test('bad files are blocked: not a table, a gap in the levels, or a missing date', async ({ page }) => {
    await openIns(page);
    await paste(page, '這是一段不相干的文字');
    await expect(page.locator('#insDraft')).toContainText('認不出這是哪一種分級表');
    await expect(page.locator('#insConfirm')).toBeDisabled();
    await page.click('#insDiscard');
    await paste(page, mini('', [32000, 33300, 34800, 36300, 38200, 40100]).replace('33,301 元至', '33,305 元至'));   // 第 3 級下限接不起來
    await expect(page.locator('#insDraft')).toContainText('接不起來');
    await expect(page.locator('#insConfirm')).toBeDisabled();
    await page.click('#insDiscard');
    await paste(page, mini(''));                                                          // 內文與檔名都沒有生效日
    await expect(page.locator('#insDraft')).toContainText('請填入生效日');
    await expect(page.locator('#insConfirm')).toBeDisabled();
    await page.fill('#insEff', '2029-01-01'); await page.locator('#insEff').dispatchEvent('change');
    await expect(page.locator('#insConfirm')).toBeEnabled();                              // 人資親手填的日期就算確認
  });

  test('voiding an uploaded version needs a reason and puts the previous version back in force; everything is logged', async ({ page }) => {
    await openIns(page);
    await paste(page, mini('自 118 年 1 月 1 日施行'));
    await page.click('#insConfirm');
    expect(await page.evaluate(() => insVer('labor', '2029-05').eff)).toBe('2029-01-01');
    page.once('dialog', d => d.accept('短'));
    await page.click('[data-insvoid^="v:labor"]');
    await expect(page.locator('.toast')).toContainText('至少 5 個字');
    expect(await page.evaluate(() => insVer('labor', '2029-05').eff)).toBe('2029-01-01');   // 原因太短：沒有作廢
    page.once('dialog', d => d.accept('這份是測試用的錯誤版本'));
    await page.click('[data-insvoid^="v:labor"]');
    expect(await page.evaluate(() => insVer('labor', '2029-05').eff)).toBe('2027-01-01');   // 回到上一版
    expect(await page.evaluate(() => INS_LOG.map(l => l.action))).toEqual(['讀取', '啟用', '作廢']);
    await expect(page.locator('#insUp')).toContainText('這份是測試用的錯誤版本');
  });

  test('HR can add a rate version with a basis; unverified ones are marked and used from their date', async ({ page }) => {
    await openIns(page);
    await page.fill('#insRateForm [name="eff"]', '2028-01-01');
    await page.fill('#insRateForm [name="ord"]', '12.5'); await page.fill('#insRateForm [name="emp"]', '1');
    await page.fill('#insRateForm [name="health"]', '5.17'); await page.fill('#insRateForm [name="dep"]', '0.55'); await page.fill('#insRateForm [name="pen"]', '6');
    await page.fill('#insRateForm [name="src"]', '勞保局 117 年費率公告（測試）');
    await page.click('#insRateForm button[type="submit"]');
    await expect(page.locator('.toast')).toContainText('已新增費率版本');
    const r = await page.evaluate(() => ({ ok: insRate('2028-02').ok, p: insCalc('2028-02', { labor: 30000 }).lab.ee, dep: insRate('2028-02').health.avgDep, before: insRate('2027-12').eff }));
    expect(r).toEqual({ ok: false, p: 810, dep: 0.55, before: '2027-01-01' });             // 30,000 × 13.5% × 20% = 810；沒勾查證就標「尚未查證」
    await expect(page.locator('#insRates')).toContainText('勞保局 117 年費率公告（測試）');
    await page.fill('#insRateForm [name="eff"]', '2028-01-01');                           // 同一天已經有了：擋下
    await page.fill('#insRateForm [name="ord"]', '12'); await page.fill('#insRateForm [name="emp"]', '1'); await page.fill('#insRateForm [name="health"]', '5.17');
    await page.fill('#insRateForm [name="dep"]', '0.56'); await page.fill('#insRateForm [name="pen"]', '6'); await page.fill('#insRateForm [name="src"]', 'x');
    await page.click('#insRateForm button[type="submit"]');
    await expect(page.locator('.toast')).toContainText('已經有費率版本');
  });

  test('only HR (editor) can upload: the manager sees the result but has no upload, and the demo has no other role with it', async ({ page }) => {
    await openIns(page, 'manager');
    await expect(page.locator('#insFile')).toHaveCount(0);
    await expect(page.locator('#insRateForm')).toHaveCount(0);
    await expect(page.locator('#insVers')).toBeVisible();
    await setRole(page, 'employee');
    await expect(page.locator('[data-mod="pay"]')).toHaveCount(0);
  });

  test('the guide records the upload', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const w of ['上傳政府公告', '確認啟用', '作廢']) await expect(page.locator('#newv35')).toContainText(w);
  });
});

/* ================================================================ */
/* 11/19：每季（12/3 起改為 2、5、8、11 月）依前三個月平均經常性薪資建議新級距，人資一次核可 */
test.describe('11/19 meeting: quarterly grade review', () => {
  const openIns = async (page, role = 'hr') => { await openPortal(page); await setRole(page, role); await go(page, 'pay', 'ins'); };
  const rowOf = (page, id) => page.locator('#insQuarter tbody tr').filter({ hasText: id });

  test('the review months, the previous three months and the default month', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => ({ p1: insPrev3('2026-10'), p2: insPrev3('2027-02'), p3: insPrev3('2026-05'), qs: insQuarterMonths(), def: insQuarterDefault() }));
    expect(r.p1).toEqual(['2026-07', '2026-08', '2026-09']);
    expect(r.p2).toEqual(['2026-11', '2026-12', '2027-01']);                         // 跨年
    expect(r.p3).toEqual(['2026-02', '2026-03', '2026-04']);
    expect(r.qs).toEqual(['2026-02', '2026-05', '2026-08', '2026-11', '2027-02', '2027-05', '2027-08', '2027-11']);   // 12/3 會議：2、5、8、11 月
    expect(r.def).toBe('2026-08');                                                   // 展示日期 9/8：11 月那季的 9、10 月還沒結算，所以預設 8 月那季
  });

  test('the suggested grade is the table grade of the three-month average (recomputed independently)', async ({ page }) => {
    await openPortal(page);
    const bad = await page.evaluate(() => { const qm = '2026-08', out = [], rows = insQuarterRows(qm);
      rows.forEach(r => { if (r.avg == null) return;
        const regs = insPrev3(qm).map(m => Math.round(calcPay(r.s.id, m).regular)), avg = Math.round(regs.reduce((a, b) => a + b, 0) / regs.length);
        const h = insGrade(insVer('health', qm), avg).amt, l = insLaborGrade(insVer('labor', qm), avg, r.s.type === 'part').amt;
        if (r.avg !== avg || r.sugH.amt !== h || r.sugL.amt !== l) out.push(r.s.id + ' ' + r.avg + '/' + avg); });
      return { out, n: rows.length, changed: rows.filter(r => r.changed).length }; });
    expect(bad.n).toBeGreaterThan(20);
    expect(bad.changed).toBeGreaterThan(0);
    expect(bad.out).toEqual([]);
  });

  test('when only two months are closed the average is over those two months (not divided by three)', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => { const qm = '2026-10', out = [], rows = insQuarterRows(qm);
      rows.forEach(x => { const ms = insPrev3(qm).filter(m => m < CUR_MONTH && (!x.s.hired || x.s.hired.slice(0, 7) <= m) && onRoster(x.s, m));
        if (!ms.length) return; const regs = ms.map(m => Math.round(calcPay(x.s.id, m).regular)), avg = Math.round(regs.reduce((a, b) => a + b, 0) / regs.length);
        if (x.avg !== avg || x.have.length !== ms.length) out.push(x.s.id + ' ' + x.avg + '/' + avg); });
      return { out, two: rows.filter(x => x.have.length === 2).length }; });
    expect(r.two).toBeGreaterThan(10);
    expect(r.out).toEqual([]);
  });

  test('a month that is not closed yet is left out and the row says so; overtime pay is only counted when ticked', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => { const a = insQuarterRows('2026-10').find(x => x.s.id === 'A004'), b = insQuarterRows('2026-08').find(x => x.s.id === 'A004');
      state.insQOT = true; const c = insQuarterRows('2026-10').find(x => x.s.id === 'A004'); state.insQOT = false;
      return { haveOct: a.have.length, haveJul: b.have.length, flag: a.flags.map(f => f.zh), ev: a.evidence, avgNoOT: a.avg, avgOT: c.avg }; });
    expect(r.haveOct).toBe(2); expect(r.haveJul).toBe(3);
    expect(r.flag).toEqual(['只有 2 個月資料']);
    expect(r.ev).toContain('09月 還沒結算');
    expect(r.avgOT).toBeGreaterThan(r.avgNoOT);                                      // 8 月有核准的加班
  });

  test('HR approves the changes together: the new grade starts on the 1st of the review month and the payslip follows', async ({ page }) => {
    await openIns(page);
    await expect(page.locator('#insQuarter')).toContainText('2026-08');
    const before = await page.evaluate(() => { const rs = insQuarterRows('2026-08').filter(r => r.changed); return { ids: rs.map(r => r.s.id), first: rs[0].s.id, h0: rs[0].cur.health, h1: rs[0].sugH.amt,
      jun: calcPay(rs[0].s.id, '2026-07').health, jul: calcPay(rs[0].s.id, '2026-08').health }; });
    expect(before.ids.length).toBeGreaterThan(0);
    await expect(page.locator('#insQuarter [data-insq]')).toHaveCount(before.ids.length);
    await expect(page.locator('#insQApply')).toContainText(`核可勾選的 ${before.ids.length} 人`);
    page.once('dialog', d => d.accept());
    await page.click('#insQApply');
    await expect(page.locator('.toast')).toContainText(`已核可 ${before.ids.length} 人`);
    const after = await page.evaluate(id => { const ev = empRecord(id).ins.filter(x => x.date === '2026-08-01').slice(-1)[0];
      return { ev, left: insQuarterRows('2026-08').filter(r => r.changed).length, jun: calcPay(id, '2026-07').health, jul: calcPay(id, '2026-08').health, log: INS_LOG.slice(-1)[0] }; }, before.first);
    expect(after.ev).toMatchObject({ kind: 'adjust', health: before.h1 });
    expect(after.ev.note).toContain('每季調整');
    expect(after.ev.note).toContain('÷ 3');                                          // 依據寫進異動紀錄
    expect(after.left).toBe(0);                                                      // 重算一次：沒有人還需要調整（不會重複套用）
    expect(after.jun).toBe(before.jun);                                              // 6 月薪資單不變
    expect(after.jul).not.toBe(before.jul);                                          // 7 月起跟著新級距
    expect(after.log).toMatchObject({ action: '每季調整', eff: '2026-08-01' });
    await expect(page.locator('#insQuarter')).toContainText('這一季沒有需要調整的人');
  });

  test('unticked people are left alone and stay on the list', async ({ page }) => {
    await openIns(page);
    const ids = await page.evaluate(() => insQuarterRows('2026-08').filter(r => r.changed).map(r => r.s.id));
    expect(ids.length).toBeGreaterThan(1);
    await page.uncheck(`[data-insq="${ids[0]}"]`);
    await expect(page.locator('#insQApply')).toContainText(`核可勾選的 ${ids.length - 1} 人`);
    page.once('dialog', d => d.accept());
    await page.click('#insQApply');
    const r = await page.evaluate(([skip, ok]) => ({ skipped: empRecord(skip).ins.filter(x => x.date === '2026-08-01').length, approved: empRecord(ok).ins.filter(x => x.date === '2026-08-01' && x.note.includes('每季調整')).length,
      still: insQuarterRows('2026-08').filter(r => r.changed).map(r => r.s.id) }), [ids[0], ids[1]]);
    expect(r.approved).toBe(1);
    expect(r.still).toEqual([ids[0]]);
  });

  test('part-time staff use the part-time labor rule, and the Excel has every row', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => { const row = insQuarterRows('2026-08').find(x => x.s.type === 'part'), qm = '2026-07';
      const sh = insQuarterSheets(qm); return { part: !!row, amt: row.sugL.amt, want: insLaborGrade(insVer('labor', qm), row.avg, true).amt, n: sh[0].rows.length - 2, rows: insQuarterRows(qm).length, head: sh[0].rows[1].slice(0, 2) }; });
    expect(r.part).toBe(true); expect(r.amt).toBe(r.want);
    expect(r.n).toBe(r.rows);
    expect(r.head).toEqual(['員編', '姓名']);
  });

  test('the manager sees the suggestions but cannot approve them', async ({ page }) => {
    await openIns(page, 'manager');
    await expect(page.locator('#insQuarter')).toBeVisible();
    await expect(page.locator('#insQApply')).toBeDisabled();
    await expect(page.locator('#insQuarter [data-insq]').first()).toBeDisabled();
  });

  test('the guide records the quarterly review', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const w of ['每季建議', '前三個月', '核可']) await expect(page.locator('#newv35')).toContainText(w);
  });
});


/* 11/19 會議：組織架構單一來源（公司 → 機構／地點 → 部門 → 職稱） */
test.describe('11/19 meeting: org single source of truth', () => {
  const openCfg = async page => { await openPortal(page); await setRole(page, 'hr'); await go(page, 'ann', 'orgcfg'); };
  const addEmp = async page => { await go(page, 'hr', 'emp'); await page.click('[data-newemp]'); };
  const opts = (page, sel) => page.locator(sel + ' option').allTextContents();

  test('the add-employee form cascades company → facility → department → title', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await addEmp(page);
    expect(await opts(page, '#neFac')).toHaveLength(1);                                  // 協會：綜合式機構
    await page.selectOption('#neUnit', 'O2');
    const fac = await opts(page, '#neFac');
    expect(fac).toHaveLength(2);
    expect(fac.join('|')).toContain('誠芯居家'); expect(fac.join('|')).toContain('三館');
    await page.selectOption('#neFac', 'F3');                                             // 誠芯居家：居服、社區整合型
    expect(await opts(page, '#neDept')).toEqual(['居服', '社區整合型中心']);
    await page.selectOption('#neFac', 'F4');                                             // 三館：日照、居服
    expect(await opts(page, '#neDept')).toEqual(['日照', '居服']);
    await page.selectOption('#neUnit', 'HQ');
    expect(await opts(page, '#neFac')).toEqual(['（共用行政：不分機構）']);
    expect(await opts(page, '#neDept')).toContain('經營管理');
  });

  test('a new person carries the chosen facility and it is shown', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await addEmp(page);
    await page.selectOption('#neUnit', 'O2'); await page.selectOption('#neFac', 'F4'); await page.selectOption('#neDept', 'day');
    await page.fill('#newEmpForm input[name="name"]', '機構示範');
    await page.click('#newEmpForm button[type="submit"]');
    expect(await page.evaluate(() => STAFF[STAFF.length - 1].fac)).toBe('F4');
    await expect(page.locator('aside.drawer')).toContainText('三館');
    await expect(page.locator('aside.drawer')).toContainText('機構／地點');
  });

  test('existing staff default to the first facility that has their department', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => ({ b4: facOfPerson(person('B004')).id, b5: facOfPerson(person('B005')).id, c2: facOfPerson(person('C002')).id, a6: facOfPerson(person('A006')).id, h3: facOfPerson(person('H003')) }));
    expect(r).toEqual({ b4: 'F4', b5: 'F3', c2: 'F5', a6: 'F1', h3: null });
  });

  test('HR edits a facility: name, place, departments — the dropdown and the org chart follow', async ({ page }) => {
    await openCfg(page);
    await page.fill('[data-orgfac="F4"][data-f="place"]', '新竹縣');
    await page.press('[data-orgfac="F4"][data-f="place"]', 'Tab');
    await page.check('[data-orgfd="F4:comm"]');                                          // 三館加上社區整合型
    await addEmp(page); await page.selectOption('#neUnit', 'O2');
    expect(await opts(page, '#neFac')).toContain('附設私立誠芯三館綜合長照機構（新竹縣）');
    await page.selectOption('#neFac', 'F4');
    expect(await opts(page, '#neDept')).toContain('社區整合型中心');
    await page.click('aside.drawer button.x');
    await go(page, 'ann', 'org');
    await expect(page.locator('.orgf')).toContainText('（新竹縣）');                      // 組織圖也看到地點
  });

  test('a department in use cannot be removed from its facility; a new facility can be added', async ({ page }) => {
    await openCfg(page);
    await expect(page.locator('[data-orgfd="F3:home"]')).toBeDisabled();                  // 誠芯居家有居服員在用
    await page.fill('[data-facadd] input[name="zh"]', '示範新機構');
    await page.click('[data-facadd] button');
    expect(await page.evaluate(() => facAll().some(f => f.zh === '示範新機構' && f.oid === 'O1'))).toBe(true);
    await expect(page.locator('[data-orgfac][data-f="zh"]')).toHaveCount(6);
    await page.fill('[data-facadd] input[name="zh"]', '示範新機構');
    await page.click('[data-facadd] button');
    await expect(page.locator('.toast')).toContainText('已經有同名');
  });

  test('company departments roll up from facilities', async ({ page }) => {
    await openPortal(page);
    expect(await page.evaluate(() => unit('O2').depts)).toEqual(['day', 'home', 'comm']);
    expect(await page.evaluate(() => unit('O3').depts)).toEqual(['home']);
  });

  test('title flags drive pay type, CE credits and lead lookup instead of hard-coded titles', async ({ page }) => {
    await openCfg(page);
    expect(await page.evaluate(() => [isHourlyPay(person('A010')), isDriver(person('A008')), ceEligible(person('A004')), ceEligible(person('A008'))])).toEqual([true, true, true, false]);
    await page.uncheck('[data-orgfl="hca:hourly"]');
    expect(await page.evaluate(() => isHourlyPay(person('A010')))).toBe(false);          // 居服員取消「時薪／拆帳」
    await page.check('[data-orgfl="drv:ce"]');
    expect(await page.evaluate(() => ceEligible(person('A008')))).toBe(true);            // 司機勾選「需繼續教育積分」
    await page.uncheck('[data-orgfl="dir:lead"]');
    await addEmp(page); await page.selectOption('#neUnit', 'O4'); await page.selectOption('#neDept', 'day');
    await page.fill('#newEmpForm input[name="name"]', '主管示範'); await page.click('#newEmpForm button[type="submit"]');
    expect(await page.evaluate(() => STAFF[STAFF.length - 1].mgr)).toBe('H002');          // 日照主管不再是主管 → 退回管理者
  });

  test('the guide records the single source', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const w of ['組織架構單一來源', '機構／地點', '尚未統一']) await expect(page.locator('#newv35')).toContainText(w);
  });
});

/* 10/20 會議：報價單、出差申請、零佣金申請照組織圖 V3 逐層往上簽 */
test.describe('10/20 meeting: approval forms go up the chart level by level', () => {
  const open = async (page, role) => { await openPortal(page); await setRole(page, role); await go(page, 'desk', 'biz'); };
  const file = async (page, kind, fields) => {
    await page.click(`[data-biznew="${kind}"]`);
    for (const [k, v] of Object.entries(fields)) await page.fill(`#bizForm [name="${k}"]`, v);
    await page.click('#bizForm button[type="submit"]');
    await expect(page.locator('[data-dform="track"]')).toHaveAttribute('aria-current', 'true');   // 送出後跳到表單追蹤
    await go(page, 'desk', 'biz');                                                                 // 其餘檢查回到簽核申請單頁
  };
  const trip = { dest: '台北市', note: '外部會議', amount: '3000' };
  const toSignIds = page => page.locator('[data-bizact$=":ok"]').evaluateAll(els => els.map(e => e.dataset.bizact.split(':')[0]));

  test('three forms exist and the preview shows the supervisor chain up to manager and owner', async ({ page }) => {
    await open(page, 'daysw');
    await expect(page.locator('[data-biznew]')).toHaveText(['報價單', '出差申請', '零佣金申請']);
    await page.click('[data-biznew="trip2"]');
    await page.fill('#bizForm [name="amount"]', '3000');
    const prev = page.locator('#bizPreview');
    for (const w of ['日照主管', '管理者', '老闆']) await expect(prev).toContainText(w);
  });

  test('each level signs in turn; nobody sees it before their turn; the last approval finishes it', async ({ page }) => {
    await open(page, 'daysw');
    await file(page, 'trip2', trip);
    const id = await page.evaluate(() => BIZ_REQ[0].id);
    await expect(page.locator('#view')).toContainText('第 1 / 3 層簽核中');
    await setRole(page, 'manager'); await go(page, 'desk', 'biz');
    expect(await toSignIds(page)).not.toContain(id);                          // 輪不到管理者：第 1 層是日照主管
    await setRole(page, 'daydir'); await go(page, 'desk', 'biz');
    expect(await toSignIds(page)).toContain(id);
    await page.click(`[data-bizact="${id}:ok"]`);
    await setRole(page, 'boss'); await go(page, 'desk', 'biz');
    expect(await toSignIds(page)).not.toContain(id);                          // 還沒到老闆
    await setRole(page, 'manager'); await go(page, 'desk', 'biz');
    await page.click(`[data-bizact="${id}:ok"]`);
    await setRole(page, 'boss'); await go(page, 'desk', 'biz');
    await page.click(`[data-bizact="${id}:ok"]`);
    expect(await page.evaluate(i => BIZ_REQ.find(x => x.id === i).status, id)).toBe('approved');
    await setRole(page, 'daysw'); await go(page, 'desk', 'biz');
    await expect(page.locator('#view')).toContainText('已核准');
  });

  test('a rejection needs a reason, ends the request and shows the reason to the applicant', async ({ page }) => {
    await open(page, 'daysw');
    await file(page, 'zero', { who: '示範客戶', amount: '5000', note: '長期合作' });
    const id = await page.evaluate(() => BIZ_REQ[0].id);
    await setRole(page, 'daydir'); await go(page, 'desk', 'biz');
    await page.click(`[data-bizact="${id}:reject"]`);
    await expect(page.locator('.toast')).toContainText('駁回一定要寫理由');
    expect(await page.evaluate(i => BIZ_REQ.find(x => x.id === i).status, id)).toBe('pending');
    await page.fill(`[data-biznote="${id}"]`, '金額不合理');
    await page.click(`[data-bizact="${id}:reject"]`);
    await setRole(page, 'daysw'); await go(page, 'desk', 'biz');
    await expect(page.locator('#view')).toContainText('已駁回');
    await expect(page.locator('#view')).toContainText('金額不合理');
  });

  test('the applicant can withdraw while it is open; nobody can approve their own request', async ({ page }) => {
    await open(page, 'daysw');
    await file(page, 'quote', { who: '示範客戶', amount: '20000' });
    const id = await page.evaluate(() => BIZ_REQ[0].id);
    await page.click(`[data-bizwd="${id}"]`);
    expect(await page.evaluate(i => BIZ_REQ.find(x => x.id === i).status, id)).toBe('withdrawn');
    const res = await page.evaluate(() => { BIZ_REQ.unshift({ id: 'Q99', kind: 'quote', emp: me().id, filed: '2026-11-19', amount: 1, f: {}, steps: [{ emp: me().id, st: 'wait', at: '', note: '' }], cur: 0, status: 'pending' }); return bizAct('Q99', 'ok', ''); });
    expect(res.err).toContain('不能簽自己的單');
  });

  test('someone whose turn it is not cannot approve, even by calling the action directly', async ({ page }) => {
    await open(page, 'daysw');
    await file(page, 'trip2', trip);
    const id = await page.evaluate(() => BIZ_REQ[0].id);
    await setRole(page, 'manager');                                                // 第 1 層是日照主管，輪不到管理者
    const res = await page.evaluate(i => bizAct(i, 'ok', ''), id);
    expect(res.err).toContain('還沒輪到你簽核');
    expect(await page.evaluate(i => BIZ_REQ.find(x => x.id === i).cur, id)).toBe(0);
  });

  test('the owner has nobody above, so a request is approved on submit', async ({ page }) => {
    await open(page, 'boss');
    await file(page, 'quote', { who: '示範客戶', amount: '999999' });
    expect(await page.evaluate(() => BIZ_REQ[0].status)).toBe('approved');
  });

  test('amount rules cut the number of levels; only the manager / admin edit them', async ({ page }) => {
    await open(page, 'daysw');
    await expect(page.locator('[data-bizrule]')).toHaveCount(0);                   // 日照社工不能調整
    await setRole(page, 'manager'); await go(page, 'desk', 'biz');
    await page.click('[data-bizradd]');                                            // 新增一列（10,000 起）
    await page.selectOption('[data-bizrule="1"][data-f="levels"]', '1');           // 10,000 元以上只簽第 1 層
    await setRole(page, 'daysw'); await go(page, 'desk', 'biz');
    await file(page, 'quote', { who: 'A', amount: '9999' });
    expect(await page.evaluate(() => BIZ_REQ[0].steps.length)).toBe(3);            // 未達門檻：全部層級
    await file(page, 'quote', { who: 'B', amount: '10000' });
    expect(await page.evaluate(() => BIZ_REQ[0].steps.length)).toBe(1);            // 達到門檻：只簽第 1 層
    const id = await page.evaluate(() => BIZ_REQ[0].id);
    await setRole(page, 'daydir'); await go(page, 'desk', 'biz');
    await page.click(`[data-bizact="${id}:ok"]`);
    expect(await page.evaluate(i => BIZ_REQ.find(x => x.id === i).status, id)).toBe('approved');
  });

  const pathOf = (page, id) => page.evaluate(i => bizPath(i).steps.map(s => s.role + (s.emp ? '=' + s.emp : '=空缺')), id);

  test('the path follows the V3 chart for each position, not the demo reporting line', async ({ page }) => {
    await openPortal(page);
    expect(await pathOf(page, 'A004')).toEqual(['日照社工=A005', '日照主管（業務負責人）=A001', '管理者=H002', '老闆=H001']);   // 照服員：先到日照社工
    expect(await pathOf(page, 'B004')).toEqual(['日照社工=B008', '日照主管（業務負責人）=B001', '管理者=H002', '老闆=H001']);   // 只找同一家公司的人
    expect(await pathOf(page, 'H006')).toEqual(['HR（人資主管）=H003', '管理者=H002', '老闆=H001']);                       // 教育訓練專員：先到人資
    expect(await pathOf(page, 'H004')).toEqual(['管理者=H002', '老闆=H001']);                                             // 會計：直接到管理者
    expect(await pathOf(page, 'A005')).toEqual(['日照主管（業務負責人）=A001', '管理者=H002', '老闆=H001']);                 // 日照社工從自己的位置往上
  });

  test('a position on the chart with nobody in it is shown as vacant and skipped', async ({ page }) => {
    await openPortal(page);
    expect(await pathOf(page, 'A010')).toEqual(['居家服務督導=A009', '居服主管（業務負責人）=空缺', '管理者=H002', '老闆=H001']);
    expect(await pathOf(page, 'A006')).toEqual(['A個管主管=空缺', '管理者=H002', '老闆=H001']);
    await setRole(page, 'hca'); await go(page, 'desk', 'biz');
    await file(page, 'quote', { who: 'X', amount: '5000' });
    await expect(page.locator('#view')).toContainText('居服主管（業務負責人）：空缺（略過）');
    expect(await page.evaluate(() => { const r = BIZ_REQ[0]; return [r.cur, r.steps.length, r.steps.filter(s => s.emp).length]; })).toEqual([0, 4, 3]);
    await setRole(page, 'manager'); await go(page, 'desk', 'biz');
    const mgrId = await page.evaluate(() => BIZ_REQ[0].id);
    expect(await toSignIds(page)).not.toContain(mgrId);
  });

  test('after the supervisor signs, the vacant level is skipped and it lands on the manager', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hca'); await go(page, 'desk', 'biz');
    await file(page, 'quote', { who: 'X', amount: '5000' });
    const id = await page.evaluate(() => BIZ_REQ[0].id);
    await setRole(page, 'homesup'); await go(page, 'desk', 'biz');
    await page.click(`[data-bizact="${id}:ok"]`);
    expect(await page.evaluate(i => BIZ_REQ.find(x => x.id === i).cur, id)).toBe(2);       // 空缺略過，直接到管理者
    await setRole(page, 'manager'); await go(page, 'desk', 'biz');
    expect(await toSignIds(page)).toContain(id);
  });

  test('a title that is not on the V3 chart falls back to the reporting line and says so', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => { const p = bizPath('A002'); return [p.fallback, p.steps.map(s => s.emp)]; });   // 護理師
    expect(r).toEqual([true, ['A001', 'H002', 'H001']]);
  });

  test('amount levels count only real approvers, so a vacant position never leaves a request with nobody', async ({ page }) => {
    await open(page, 'manager');
    await page.click('[data-bizradd]');
    await page.selectOption('[data-bizrule="1"][data-f="levels"]', '1');
    const ids = await page.evaluate(() => bizChain('A010', 10000).steps.map(s => s.emp));
    expect(ids).toEqual(['A009']);                                                          // 第 1 層是居家服務督導
    const ids2 = await page.evaluate(() => bizChain('A006', 10000).steps.map(s => s.emp));
    expect(ids2).toEqual([null, 'H002']);                                                    // 空缺不算一層，第 1 個真正的人是管理者
  });

  test('the request records the applicant’s department and shows it', async ({ page }) => {
    await open(page, 'daysw');
    await file(page, 'trip2', trip);
    expect(await page.evaluate(() => BIZ_REQ[0].dept)).toBe('day');
    await expect(page.locator('#view')).toContainText('日照');
  });

  test('a request past its due date is marked overdue and the approver is reminded', async ({ page }) => {
    await open(page, 'manager');
    await expect(page.locator('#view')).toContainText('逾期');                                // Q1 十月初送出，超過 3 天
    expect(await page.evaluate(() => bizLate(BIZ_REQ.find(r => r.id === 'Q1')))).toBe(true);
    expect(await page.evaluate(() => bizLate(BIZ_REQ.find(r => r.id === 'Q2')))).toBe(false);   // Q2 昨天送出，還在期限內
    await page.click('#todoBtn');
    await expect(page.locator('#view')).toContainText('簽核申請單待簽');
    await expect(page.locator('#view')).toContainText('逾期');
  });

  test('the due period is set by the manager / admin and changes what counts as overdue', async ({ page }) => {
    await open(page, 'manager');
    await page.fill('#bizDueIn', '30'); await page.press('#bizDueIn', 'Tab');
    expect(await page.evaluate(() => bizLate(BIZ_REQ.find(r => r.id === 'Q1')))).toBe(false);
    await page.fill('#bizDueIn', '0'); await page.press('#bizDueIn', 'Tab');
    await expect(page.locator('.toast')).toContainText('1 到 60 天');
    await setRole(page, 'daysw'); await go(page, 'desk', 'biz');
    await expect(page.locator('#bizDueIn')).toHaveCount(0);
  });

  test('an approved request is closed by the applicant or HR, nobody else', async ({ page }) => {
    await open(page, 'boss');
    await file(page, 'quote', { who: 'X', amount: '100' });                                 // 老闆送出直接核准
    const id = await page.evaluate(() => BIZ_REQ[0].id);
    await page.click(`[data-bizclose="${id}"]`);
    expect(await page.evaluate(i => BIZ_REQ.find(x => x.id === i).status, id)).toBe('closed');
    await file(page, 'quote', { who: 'Y', amount: '100' });
    const id2 = await page.evaluate(() => BIZ_REQ[0].id);
    await setRole(page, 'daysw');
    expect((await page.evaluate(i => bizClose(i), id2)).err).toContain('只有申請人或人資');
    await setRole(page, 'hr'); await go(page, 'desk', 'biz');
    await expect(page.locator('#view')).toContainText('待結案');
    await page.click(`[data-bizclose="${id2}"]`);
    expect(await page.evaluate(i => BIZ_REQ.find(x => x.id === i).status, id2)).toBe('closed');
    expect((await page.evaluate(i => bizClose(i), id2)).err).toContain('核准後才能結案');   // 不能重複結案
  });

  test('the guide records the approval forms', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const w of ['簽核申請單', '逐層', '金額規則', '空缺', '辦理期限', '逾期', '結案']) await expect(page.locator('#newv35')).toContainText(w);
  });
});

/* 11/19 會議：表單簽核頁面加入 filter（所有欄位皆可篩選）；主管可全選一鍵核准 */
test.describe('11/19 meeting: filters on every column of the approval pages', () => {
  const visibleRows = (page, sel) => page.locator(sel + ' tbody tr:not([hidden])').count();
  const allRows = (page, sel) => page.locator(sel + ' tbody tr').count();

  test('Leave approvals: every data column has a filter, the action column does not', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'hr', 'leave');
    for (const id of ['lv-leave', 'lv-ot', 'lv-fix', 'lv-forms']) {
      const t = `table[data-filterable="${id}"]`;
      const heads = await page.locator(t + ' thead tr:first-child th').count();
      const filters = await page.locator(t + ' thead tr.filters [data-tfcol]').count();
      expect(filters, id).toBe(heads - 1);                                                // 全部欄位，除了「簽核」按鈕欄
    }
  });

  test('Leave approvals: filtering by status, by name and by text narrows the rows; clearing brings them back', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'hr', 'leave');
    const t = 'table[data-filterable="lv-leave"]', total = await allRows(page, t);
    expect(total).toBeGreaterThan(10);
    const pendingCount = await page.locator(t + ' tbody tr').evaluateAll(trs => trs.filter(r => r.cells[6].textContent.includes('待主管簽核')).length);
    await page.selectOption(t + ' [data-tfcol="6"]', '待主管簽核');                          // 狀態
    expect(await visibleRows(page, t)).toBe(pendingCount);
    expect(pendingCount).toBeGreaterThan(0); expect(pendingCount).toBeLessThan(total);
    await page.fill(t + ' [data-tfcol="0"]', 'L9999');                                       // 單號：沒有這張
    expect(await visibleRows(page, t)).toBe(0);
    await expect(page.locator('.tfcount').first()).toContainText('顯示 0 /');
    await page.click('.tfclear >> nth=0');
    expect(await visibleRows(page, t)).toBe(total);
  });

  test('Leave approvals: the filter stays after approving one request', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'hr', 'leave');
    const t = 'table[data-filterable="lv-leave"]';
    await page.selectOption(t + ' [data-tfcol="6"]', '待主管簽核');
    const before = await visibleRows(page, t);
    await page.locator(t + ' tbody tr:not([hidden]) [data-act="approve"]').first().click();
    expect(await page.locator(t + ' [data-tfcol="6"]').inputValue()).toBe('待主管簽核');   // 重畫後篩選還在
    expect(await visibleRows(page, t)).toBe(before - 1);
  });

  test('Approval forms: every field can be filtered (form, dept, text, amount, status, due, approver, no.)', async ({ page }) => {
    await openPortal(page); await setRole(page, 'manager'); await go(page, 'desk', 'biz');
    const vis = () => page.locator('[data-bizbar="sign"]').locator('xpath=..').locator('.bizcard:not([hidden])').evaluateAll(c => c.map(x => x.dataset.bizid));
    expect((await vis()).sort()).toEqual(['Q1', 'Q2']);
    await page.selectOption('[data-bizf="sign:kind"]', '報價單');           expect(await vis()).toEqual(['Q2']);
    await page.click('[data-bizfclear="sign"]');                              expect((await vis()).length).toBe(2);
    await page.selectOption('[data-bizf="sign:dept"]', '日照');             expect(await vis()).toEqual(['Q1']);
    await page.click('[data-bizfclear="sign"]');
    await page.fill('[data-bizf="sign:text"]', '評鑑');                      expect(await vis()).toEqual(['Q1']);
    await page.click('[data-bizfclear="sign"]');
    await page.fill('[data-bizf="sign:amt"]', '50000');                       expect(await vis()).toEqual(['Q2']);
    await page.click('[data-bizfclear="sign"]');
    await page.selectOption('[data-bizf="sign:st"]', '逾期');               expect(await vis()).toEqual(['Q1']);
    await page.click('[data-bizfclear="sign"]');
    await page.fill('[data-bizf="sign:id"]', 'Q2');                           expect(await vis()).toEqual(['Q2']);
    await page.click('[data-bizfclear="sign"]');
    await page.fill('[data-bizf="sign:appr"]', '老闆');                      expect((await vis()).length).toBe(2);
    await page.fill('[data-bizf="sign:who"]', '不存在的人');                 expect(await vis()).toEqual([]);
    await expect(page.locator('[data-bizcount="sign"]')).toContainText('顯示 0 / 2');
  });

  test('Approval forms: select all approves only what the filter shows; hidden requests are untouched', async ({ page }) => {
    await openPortal(page); await setRole(page, 'manager'); await go(page, 'desk', 'biz');
    page.on('dialog', d => d.accept());
    await page.selectOption('[data-bizf="sign:kind"]', '報價單');                // 只剩 Q2
    await page.check('#bizAll');
    await expect(page.locator('#bizBatch')).toContainText('核准勾選的 1 筆');
    await page.click('#bizBatch');
    const r = await page.evaluate(() => BIZ_REQ.filter(x => ['Q1', 'Q2'].includes(x.id)).map(x => [x.id, x.cur]));
    expect(r.sort()).toEqual([['Q1', 1], ['Q2', 2]]);                          // Q2 往下一層（老闆），Q1 沒動
    expect(await page.locator('[data-bizf="sign:kind"]').inputValue()).toBe('報價單');   // 篩選還在
  });

  test('Approval forms: select all with no filter approves everything waiting; nothing ticked means the button stays off', async ({ page }) => {
    await openPortal(page); await setRole(page, 'manager'); await go(page, 'desk', 'biz');
    page.on('dialog', d => d.accept());
    await expect(page.locator('#bizBatch')).toBeDisabled();
    await page.check('#bizAll');
    await expect(page.locator('#bizBatch')).toContainText('核准勾選的 2 筆');
    await page.click('#bizBatch');
    expect(await page.evaluate(() => ['Q1', 'Q2'].map(i => BIZ_REQ.find(x => x.id === i).cur))).toEqual([2, 2]);
    await expect(page.locator('#view')).toContainText('目前沒有輪到你簽核的單');
  });

  test('Approval forms: my requests can be filtered too', async ({ page }) => {
    await openPortal(page); await setRole(page, 'daysw'); await go(page, 'desk', 'biz');
    await expect(page.locator('[data-bizbar="mine"]')).toBeVisible();
    await page.selectOption('[data-bizf="mine:st"]', '已駁回');
    expect(await page.locator('[data-bizbar="mine"]').locator('xpath=..').locator('.bizcard:not([hidden])').count()).toBe(0);
    await page.click('[data-bizfclear="mine"]');
    expect(await page.locator('[data-bizbar="mine"]').locator('xpath=..').locator('.bizcard:not([hidden])').count()).toBe(1);   // Q1 是日照社工自己的
  });

  test('the guide records the filters', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const w of ['請假審核', '欄位篩選', '全選']) await expect(page.locator('#newv35')).toContainText(w);
  });
});

/* 11/19 會議延伸：薪資試算表、出勤明細、勞健退、權限對照表也都有欄位篩選 */
test.describe('column filters on the payroll, attendance, insurance and permission tables', () => {
  const rows = (page, id) => page.locator(`table[data-filterable="${id}"] tbody tr:not([hidden])`).count();
  const total = (page, id) => page.locator(`table[data-filterable="${id}"] tbody tr`).count();
  const filt = (page, id, col) => page.locator(`table[data-filterable="${id}"] [data-tfcol="${col}"]`);
  const openAs = async (page, role, mod, tab) => { await openPortal(page); await setRole(page, role); await go(page, mod, tab); };
  const cols = (page, id) => page.evaluate(i => { const t = document.querySelector(`table[data-filterable="${i}"]`); return [t.tHead.rows[0].cells.length, t.querySelectorAll('tr.filters [data-tfcol]').length]; }, id);

  test('every table has a filter on every column (except checkbox / button columns)', async ({ page }) => {
    await openAs(page, 'hr', 'pay', 'run');
    expect(await cols(page, 'pay-run')).toEqual([14, 13]);                                  // 第一欄是勾選框，不篩選
    await go(page, 'hr', 'att');
    expect(await cols(page, 'att-person')).toEqual([10, 10]);
    expect(await cols(page, 'att-punchloc')).toEqual([7, 7]);
    await go(page, 'pay', 'ins');
    expect(await cols(page, 'ins-run')).toEqual([16, 16]);
    const q = await cols(page, 'ins-quarter');
    expect(q[1]).toBe(q[0] - 1);                                                           // 第一欄是勾選框，不篩選
    await setRole(page, 'admin'); await go(page, 'perm', 'matrix');
    expect(await cols(page, 'perm-title')).toEqual([16, 16]);
    expect(await cols(page, 'perm-fine')).toEqual([16, 16]);
  });

  test('payroll register: filter by employee name and by pay method', async ({ page }) => {
    await openAs(page, 'hr', 'pay', 'run');
    const n = await total(page, 'pay-run');
    expect(n).toBeGreaterThan(20);
    const firstName = (await page.locator('table[data-filterable="pay-run"] tbody tr:first-child td:nth-child(2)').innerText()).trim().split(/\s+/)[0];
    await filt(page, 'pay-run', 1).fill(firstName);
    const byName = await rows(page, 'pay-run');
    expect(byName).toBeGreaterThan(0); expect(byName).toBeLessThan(n);
    await page.click('.tfclear >> nth=0');
    expect(await rows(page, 'pay-run')).toBe(n);
    const methods = await page.locator('table[data-filterable="pay-run"] [data-tfcol="12"] option').allTextContents();
    expect(methods.length).toBeGreaterThan(2);                                              // 全部 + 至少兩種發薪方式
    await filt(page, 'pay-run', 12).selectOption({ index: 1 });
    const one = await rows(page, 'pay-run');
    expect(one).toBeGreaterThan(0); expect(one).toBeLessThan(n);
  });

  test('attendance by person and punch locations: filter by company and by title', async ({ page }) => {
    await openAs(page, 'hr', 'hr', 'att');
    const n = await total(page, 'att-person');
    await filt(page, 'att-person', 1).selectOption({ index: 1 });                           // 公司
    const c = await rows(page, 'att-person');
    expect(c).toBeGreaterThan(0); expect(c).toBeLessThan(n);
    const company = await page.locator('table[data-filterable="att-person"] [data-tfcol="1"]').inputValue();
    const bad = await page.locator('table[data-filterable="att-person"] tbody tr:not([hidden])').evaluateAll((trs, co) => trs.filter(r => !r.cells[1].textContent.includes(co)).length, company);
    expect(bad).toBe(0);                                                                    // 留下來的每一列都是這家公司
    const m = await total(page, 'att-punchloc');
    expect(await page.locator('table[data-filterable="att-punchloc"] [data-tfcol="1"]').evaluate(e => e.tagName)).toBe('SELECT');   // 員工只有幾位：用下拉
    await filt(page, 'att-punchloc', 1).selectOption({ index: 1 });
    const one = await rows(page, 'att-punchloc');
    expect(one).toBeGreaterThan(0); expect(one).toBeLessThan(m);
    await filt(page, 'att-punchloc', 1).selectOption('');
    expect(await rows(page, 'att-punchloc')).toBe(m);
  });

  test('insurance: per-employee table and quarterly suggestions can be filtered', async ({ page }) => {
    await openAs(page, 'hr', 'pay', 'ins');
    const n = await total(page, 'ins-run');
    expect(n).toBeGreaterThan(20);
    await filt(page, 'ins-run', 1).selectOption({ index: 1 });                              // 單位
    const u = await rows(page, 'ins-run');
    expect(u).toBeGreaterThan(0); expect(u).toBeLessThan(n);
    const qn = await total(page, 'ins-quarter');
    await filt(page, 'ins-quarter', 1).fill('zzzz');
    expect(await rows(page, 'ins-quarter')).toBe(0);
    await page.locator('table[data-filterable="ins-quarter"]').locator('xpath=ancestor::div[contains(@class,"tablewrap")]/following-sibling::div[contains(@class,"tfbar")]//button[contains(@class,"tfclear")]').click();
    expect(await rows(page, 'ins-quarter')).toBe(qn);
  });

  test('permission tables: filter by item name and by a role column, also while editing', async ({ page }) => {
    await openAs(page, 'admin', 'perm', 'matrix');
    const n = await total(page, 'perm-title');
    await filt(page, 'perm-title', 0).fill('員工');
    const k = await rows(page, 'perm-title');
    expect(k).toBeGreaterThan(0); expect(k).toBeLessThan(n);
    await page.click('[data-perm-edit]');                                                   // 編輯中：篩選還在，也還能用
    expect(await filt(page, 'perm-title', 0).inputValue()).toBe('員工');
    expect(await rows(page, 'perm-title')).toBe(k);
    await filt(page, 'perm-title', 0).fill('');
    await page.selectOption('table[data-filterable="perm-title"] [data-tfcol="1"]', { index: 1 });   // 老闆那一欄的某個值
    expect(await rows(page, 'perm-title')).toBeLessThan(n);
    const f = await total(page, 'perm-fine');
    await filt(page, 'perm-fine', 0).fill('薪資');
    const kf = await rows(page, 'perm-fine');
    expect(kf).toBeGreaterThan(0); expect(kf).toBeLessThan(f);
  });

  test('the filter row sits right under the header, so it does not cover it when the table scrolls', async ({ page }) => {
    await openAs(page, 'hr', 'pay', 'ins');
    const r = await page.evaluate(() => { const t = document.querySelector('table[data-filterable="ins-run"]'), h = t.tHead.rows[0].offsetHeight, f = t.querySelector('tr.filters th'); return [h, parseInt(f.style.top, 10)]; });
    expect(r[1]).toBe(r[0]);
  });

  test('the guide records the new filters', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const w of ['薪資試算表', '出勤明細', '勞健退', '權限對照表']) await expect(page.locator('#newv35')).toContainText(w);
  });
});

/* 11/23：後端先備好檔案儲存層（使用指南的記載） */
test.describe('11/23 backend: file storage layer is recorded in the guide', () => {
  test('the guide says what exists, what is not done and what still needs checking', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const w of ['檔案儲存層', 'Google Cloud Storage', '雜湊值', '還沒做', '拿到儲存桶後要實測', '拒絕啟動', 'STORAGE_DRIVER']) await expect(page.locator('#newv35')).toContainText(w);
  });
});

/* 員工操作的各種情況：填表防呆、標籤、語言切換、所有身分所有頁面不出錯（11/23 全面檢查後補的測試） */
test.describe('employee journeys: forms are safe and easy to fill in', () => {
  const openForms = async (page, role = 'employee') => { await openPortal(page); await setRole(page, role); await go(page, 'desk', 'forms'); };
  const form = (page, id) => page.click(`[data-dform="${id}"]`);
  const counts = page => page.evaluate(() => ({ leave: LEAVE.length, ot: OT_REQ.length, forms: FORMS.length }));
  const leave = async (page, from, fromT, to, toT, reason = '測試') => {
    await form(page, 'leave');
    await page.fill('#leaveForm [name=from]', from); await page.fill('#leaveForm [name=fromT]', fromT);
    await page.fill('#leaveForm [name=to]', to); await page.fill('#leaveForm [name=toT]', toT); await page.fill('#leaveForm [name=reason]', reason);
    await page.click('#leaveForm button[type=submit]');
  };
  const ot = async (page, date, start, end, reason = '加班') => {
    await form(page, 'ot'); await page.fill('#otForm [name=date]', date); await page.fill('#otForm [name=start]', start); await page.fill('#otForm [name=end]', end); await page.fill('#otForm [name=reason]', reason);
    await page.click('#otForm button[type=submit]');
  };
  const toastText = page => page.locator('.toast').last().innerText();

  test('clicking a label focuses its field, and every field can be found by its label', async ({ page }) => {
    await openForms(page);
    await page.click('#leaveForm label:has-text("事由")');
    expect(await page.evaluate(() => document.activeElement.name)).toBe('reason');
    for (const l of ['假別', '事由']) await expect(page.getByLabel(l)).toHaveCount(1);
  });

  test('a required field with only spaces is refused and the field is named', async ({ page }) => {
    await openForms(page);
    const n0 = await counts(page);
    await leave(page, '2026-09-21', '08:00', '2026-09-21', '17:00', '    ');
    await expect(page.locator('.toast').last()).toContainText('請填寫「事由」');
    await ot(page, '2026-09-02', '17:00', '19:00', '   ');
    await expect(page.locator('.toast').last()).toContainText('請填寫');
    await form(page, 'trip');
    for (const [k, v] of [['from', '2026-09-15'], ['fromT', '09:00'], ['to', '2026-09-15'], ['toT', '12:00'], ['place', '   '], ['reason', '訪視']]) await page.fill(`#tripForm [name=${k}]`, v);
    await page.click('#tripForm button[type=submit]');
    await expect(page.locator('.toast').last()).toContainText('請填寫');
    expect(await counts(page)).toEqual(n0);                                              // 三張都沒有送出
    expect(await page.getAttribute('#tripForm [name=place]', 'aria-invalid')).toBe('true');
  });

  test('leave: the same or a partly overlapping time is refused, an adjacent time is fine, and withdrawing frees the slot', async ({ page }) => {
    await openForms(page);
    await leave(page, '2026-09-22', '08:00', '2026-09-22', '12:00');
    await expect(page.locator('.toast').last()).toContainText('已送出請假');
    const id = (await page.evaluate(() => LEAVE[LEAVE.length - 1].id)), n1 = (await counts(page)).leave;
    await leave(page, '2026-09-22', '08:00', '2026-09-22', '12:00');
    await expect(page.locator('.toast').last()).toContainText('時間重疊'); await expect(page.locator('.toast').last()).toContainText(id);
    await leave(page, '2026-09-22', '10:00', '2026-09-22', '14:00');
    await expect(page.locator('.toast').last()).toContainText('時間重疊');
    expect((await counts(page)).leave).toBe(n1);
    await leave(page, '2026-09-22', '13:00', '2026-09-22', '17:00');                       // 緊接著的下午：不重疊
    await expect(page.locator('.toast').last()).toContainText('已送出請假');
    await page.evaluate(i => { LEAVE.find(x => x.id === i).status = 'withdrawn'; }, id);   // 抽單之後，同一段時間又可以請
    await leave(page, '2026-09-22', '08:00', '2026-09-22', '12:00');
    await expect(page.locator('.toast').last()).toContainText('已送出請假');
  });

  test('overtime: overlap is refused (also across midnight), adjacent is fine, a future date points to the pre-approval form', async ({ page }) => {
    await openForms(page);
    await ot(page, '2026-09-02', '17:00', '19:00'); await expect(page.locator('.toast').last()).toContainText('加班申請已送出');
    await ot(page, '2026-09-02', '18:00', '20:00'); expect(await toastText(page)).toContain('時段重疊');
    await ot(page, '2026-09-02', '19:00', '20:00'); expect(await toastText(page)).toContain('加班申請已送出');
    await ot(page, '2026-09-03', '22:00', '02:00'); expect(await toastText(page)).toContain('4小時');     // 跨夜算 4 小時
    await ot(page, '2026-09-03', '23:00', '01:00'); expect(await toastText(page)).toContain('時段重疊');    // 跨夜也會重疊
    const n = (await counts(page)).ot;
    await form(page, 'ot'); await page.evaluate(() => document.querySelector('#otForm [name=date]').removeAttribute('max'));   // 繞過瀏覽器的日期上限，測程式自己的檢查
    await page.fill('#otForm [name=date]', '2027-01-01'); await page.fill('#otForm [name=start]', '17:00'); await page.fill('#otForm [name=end]', '19:00'); await page.fill('#otForm [name=reason]', '加班');
    await page.click('#otForm button[type=submit]');
    expect(await toastText(page)).toContain('預先加班單');
    expect((await counts(page)).ot).toBe(n);
  });

  test('pre-approval: a future slot can be filed, overlapping it is refused, and the later overtime form for the same time is fine', async ({ page }) => {
    await openForms(page);
    const pre = async (date, s, e) => { await form(page, 'preot'); await page.fill('#preotForm [name=date]', date); await page.fill('#preotForm [name=start]', s); await page.fill('#preotForm [name=end]', e); await page.fill('#preotForm [name=reason]', '趕案'); await page.click('#preotForm button[type=submit]'); };
    await pre('2026-09-30', '17:00', '19:00'); expect(await toastText(page)).toContain('預先加班單已送出');
    await pre('2026-09-30', '18:00', '20:00'); expect(await toastText(page)).toContain('時段重疊');
    await ot(page, '2026-09-02', '17:00', '19:00'); expect(await toastText(page)).toContain('加班申請已送出');
  });

  test('switching language keeps what was typed and recalculates', async ({ page }) => {
    await openForms(page);
    await page.fill('#leaveForm [name=reason]', '半填的事由'); await page.selectOption('#leaveForm [name=type]', 'sick');
    await page.fill('#leaveForm [name=from]', '2026-09-21'); await page.fill('#leaveForm [name=to]', '2026-09-21');
    await page.click('[data-lang="en"]');
    expect(await page.inputValue('#leaveForm [name=reason]')).toBe('半填的事由');
    expect(await page.inputValue('#leaveForm [name=type]')).toBe('sick');
    expect(await page.inputValue('#leaveForm [name=from]')).toBe('2026-09-21');
    await expect(page.locator('#leaveCalc')).toContainText('d');                         // 「1天」變成「1d」：即時計算有跟著重算
    await page.click('[data-lang="zh"]');
    expect(await page.inputValue('#leaveForm [name=reason]')).toBe('半填的事由');
  });

  test('the guide records what was found, what was fixed and what is still open', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const w of ['員工操作全面檢查', '重複請假', '只打空白', '524', '補請假可以追溯多久', '沒有真人試用']) await expect(page.locator('#newv35')).toContainText(w);
  });
  test('a form opened fresh is empty again (the saved text is only for the language switch)', async ({ page }) => {
    await openForms(page);
    await page.fill('#leaveForm [name=reason]', '舊的');
    await page.click('[data-lang="en"]'); await page.click('[data-lang="zh"]');
    await form(page, 'ot'); await form(page, 'leave');
    expect(await page.inputValue('#leaveForm [name=reason]')).toBe('');
  });
});

test.describe('every role, every page, both languages, desktop and phone width', () => {
  test('nothing throws, nothing shows undefined / NaN, nothing overflows sideways, every field has a name', async ({ page }) => {
    test.setTimeout(240000);
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message)); page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await openPortal(page);
    const roles = await page.evaluate(() => Object.keys(ROLES));
    const bad = [];
    for (const size of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      for (const role of roles) for (const lang of ['zh', 'en']) {
        await page.evaluate(([r, l]) => { state.role = r; state.lang = l; render(); }, [role, lang]);
        const mods = await page.evaluate(() => MODULES.filter(m => modVisible(m)).map(m => ({ id: m.id, tabs: m.tabs.length ? m.tabs.filter(t => tabAllowed(m, t)).map(t => t.id) : [null] })));
        for (const m of mods) for (const t of m.tabs) {
          await page.evaluate(([mm, tt]) => { state.module = mm; state.tab = tt; render(); }, [m.id, t]);
          const r = await page.evaluate(() => {
            const txt = document.getElementById('app').innerText, vis = e => { const b = e.getBoundingClientRect(), s = getComputedStyle(e); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
            const named = e => e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.title || e.closest('label') || (e.id && document.querySelector(`label[for="${e.id}"]`));
            return { text: /undefined|NaN|\[object Object\]/.test(txt), wide: document.documentElement.scrollWidth > window.innerWidth + 1,
              unnamed: [...document.querySelectorAll('#view input:not([type=hidden]),#view select,#view textarea')].filter(e => vis(e) && !named(e)).length };
          });
          if (r.text || r.wide || r.unnamed) bad.push(`${size.width} ${role}/${lang}/${m.id}:${t || '-'} ${JSON.stringify(r)}`);
        }
      }
    }
    expect(bad).toEqual([]);
    expect(errors).toEqual([]);
  });
});

/* 所有長表都能篩選、手機上好點（11/23） */
test.describe('every long table can be filtered, and phone tap targets are big enough', () => {
  const visibleRows = (page, id) => page.locator(`#view table:has(tr#tf-${id}) tbody tr:not([hidden])`).count();

  test('every table with 8 or more rows has a filter row (apart from the ones that have their own filters or no header)', async ({ page }) => {
    test.setTimeout(240000);
    await openPortal(page);
    const roles = ['admin', 'hr', 'manager', 'boss', 'training', 'accountant', 'daydir', 'employee'], missing = [];
    for (const role of roles) {
      await page.evaluate(r => { state.role = r; state.lang = 'zh'; render(); }, role);
      const mods = await page.evaluate(() => MODULES.filter(m => modVisible(m)).map(m => ({ id: m.id, tabs: m.tabs.length ? m.tabs.filter(t => tabAllowed(m, t)).map(t => t.id) : [null] })));
      for (const m of mods) for (const t of m.tabs) {
        await page.evaluate(([mm, tt]) => { state.module = mm; state.tab = tt; render(); }, [m.id, t]);
        const bad = await page.evaluate(() => [...document.querySelectorAll('#view table')].filter(tb => {
          const rows = tb.tBodies[0] ? tb.tBodies[0].rows.length : 0;
          if (rows < 8 || !tb.tHead || !tb.tHead.rows.length) return false;                    // 沒有表頭的清單不算
          if (tb.matches('.cetable') || tb.closest('#calcOut')) return false;                 // 課程積分總表有自己的篩選；計算結果不是資料表
          return !tb.querySelector('tr.filters,[data-cf],[data-fcol]');
        }).map(tb => (tb.closest('section,.card') || document).querySelector('h2')?.innerText || '?'));
        if (bad.length) missing.push(`${role} ${m.id}:${t || '-'} ${bad.join(',')}`);
      }
    }
    expect(missing).toEqual([]);
  });

  test('a long reference table filters by keyword (the follow-up list has 30 rows)', async ({ page }) => {
    await openPortal(page); await setRole(page, 'admin'); await go(page, 'doc', 'meeting');
    const t = page.locator('table:has(tr.filters)').last(), total = await t.locator('tbody tr').count();
    expect(total).toBeGreaterThanOrEqual(8);
    const word = (await t.locator('tbody tr').first().locator('td').nth(1).innerText()).trim().slice(0, 4);
    await t.locator('[data-tfcol="1"]').fill(word);
    const shown = await t.locator('tbody tr:not([hidden])').count();
    expect(shown).toBeGreaterThan(0); expect(shown).toBeLessThan(total);
    await expect(page.locator('.tfcount').last()).toContainText(`顯示 ${shown} / ${total}`);
  });

  test('a table with group headings keeps a heading only when something under it still shows', async ({ page }) => {
    await openPortal(page); await setRole(page, 'admin'); await go(page, 'doc', 'cmp104');
    const t = page.locator('table:has(tr.filters)').filter({ hasText: '104' }).first();                // 47 列、有分組標題的那一張
    const groups = await t.locator('tbody tr').evaluateAll(trs => trs.filter(r => r.cells.length === 1 && r.cells[0].colSpan > 1).length);
    expect(groups).toBeGreaterThan(0);
    await t.locator('[data-tfcol="0"]').fill('zzzzzz');
    expect(await t.locator('tbody tr:not([hidden])').count()).toBe(0);                      // 沒有任何符合：連分組標題也收起來
    await t.locator('[data-tfcol="0"]').fill('');
    expect(await t.locator('tbody tr:not([hidden])').count()).toBe(await t.locator('tbody tr').count());
  });

  test('with a partial match only the headings that still have rows under them stay', async ({ page }) => {
    await openPortal(page); await setRole(page, 'admin'); await go(page, 'doc', 'cmp104');
    const t = page.locator('table:has(tr.filters)').filter({ hasText: '104' }).first();
    const info = await t.locator('tbody tr').evaluateAll(trs => { const g = r => r.cells.length === 1 && r.cells[0].colSpan > 1; let cur = -1; const under = []; trs.forEach(r => { if (g(r)) { cur++; under.push([]); } else if (cur >= 0) under[cur].push(r.cells[0].textContent.trim()); }); return under; });
    expect(info.length).toBeGreaterThan(1);
    const word = info.find(u => u.length)[0].slice(0, 3);                                          // 取某一組底下的一個字
    await t.locator('[data-tfcol="0"]').fill(word);
    const res = await t.locator('tbody tr').evaluateAll(trs => { const g = r => r.cells.length === 1 && r.cells[0].colSpan > 1; return { groupsShown: trs.filter(r => g(r) && !r.hidden).length, rowsShown: trs.filter(r => !g(r) && !r.hidden).length }; });
    expect(res.rowsShown).toBeGreaterThan(0);
    expect(res.groupsShown).toBeGreaterThan(0);                                                    // 有符合的那組標題還在
    expect(res.groupsShown).toBeLessThanOrEqual(info.length);
    const noMatchGroups = info.filter(u => !u.some(x => x.toLowerCase().includes(word.toLowerCase()))).length;
    if (noMatchGroups) expect(res.groupsShown).toBe(info.length - noMatchGroups);                  // 沒有任何符合的組，標題收起來
  });

  test('inputs and dropdowns inside cells are filtered by their current value', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'ann', 'orgcfg');
    const t = page.locator('table:has(tr.filters)').first(), total = await t.locator('tbody tr').count();
    const name = await t.locator('tbody tr').first().locator('input').first().inputValue();       // 名稱放在輸入框裡
    await t.locator('[data-tfcol="1"]').selectOption(name);                                     // 組織架構設定的篩選是下拉選單
    const shown = await t.locator('tbody tr:not([hidden])').count();
    expect(shown).toBeGreaterThan(0); expect(shown).toBeLessThan(total);
  });

  test('on a phone the filter row starts folded, opens with the button, and stays open while a filter is set', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPortal(page);
    await page.evaluate(() => { state.role = 'admin'; state.module = 'doc'; state.tab = 'meeting'; render(); });
    const t = page.locator('table:has(tr.filters)').last();
    await expect(t.locator('tr.filters')).toBeHidden();
    const tog = page.locator('.tftoggle').last();
    await expect(tog).toBeVisible(); await expect(tog).toHaveAttribute('aria-expanded', 'false');
    await tog.click(); await expect(t.locator('tr.filters')).toBeVisible(); await expect(tog).toHaveAttribute('aria-expanded', 'true');
    await t.locator('[data-tfcol="1"]').fill('a');
    await expect(tog).toBeDisabled(); await expect(tog).toContainText('篩選中 (1)');              // 有條件時一定展開，按鈕不假裝能收起
    await expect(t.locator('tr.filters')).toBeVisible();
    await page.locator('.tfclear').last().click();
    await expect(t.locator('tr.filters')).toBeVisible(); await expect(tog).toBeEnabled();         // 清掉條件後維持展開，由使用者自己收
    await tog.click();
    await expect(t.locator('tr.filters')).toBeHidden();
  });

  test('a filter that is already set shows the filter row on a phone even if the user never opened it', async ({ page }) => {
    await openPortal(page); await setRole(page, 'admin'); await go(page, 'doc', 'meeting');
    await page.locator('table:has(tr.filters)').last().locator('[data-tfcol="1"]').fill('a');         // 在桌面設定條件
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => render());                                                            // 換成手機寬度後重畫
    const t = page.locator('table:has(tr.filters)').last();
    await expect(t.locator('tr.filters')).toBeVisible();                                            // 沒按過「篩選」，條件也不會被藏起來
    await expect(page.locator('.tftoggle').last()).toContainText('篩選中 (1)');
  });

  test('on a desktop the filter row is simply there, without a toggle button', async ({ page }) => {
    await openPortal(page); await setRole(page, 'admin'); await go(page, 'doc', 'meeting');
    await expect(page.locator('table:has(tr.filters)').last().locator('tr.filters')).toBeVisible();
    await expect(page.locator('.tftoggle').last()).toBeHidden();
  });

  test('phone: every button, dropdown, text box and link is at least 40px tall; every checkbox at least 24px', async ({ page }) => {
    test.setTimeout(240000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openPortal(page);
    const small = [];
    for (const role of ['admin', 'hr', 'manager', 'employee', 'boss', 'daydir', 'training', 'accountant']) {
      await page.evaluate(r => { state.role = r; state.lang = 'zh'; render(); }, role);
      const mods = await page.evaluate(() => MODULES.filter(m => modVisible(m)).map(m => ({ id: m.id, tabs: m.tabs.length ? m.tabs.filter(t => tabAllowed(m, t)).map(t => t.id) : [null] })));
      for (const m of mods) for (const t of m.tabs) {
        await page.evaluate(([mm, tt]) => { state.module = mm; state.tab = tt; render(); }, [m.id, t]);
        const r = await page.evaluate(() => {
          const vis = e => { const b = e.getBoundingClientRect(), s = getComputedStyle(e); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
          return [...document.querySelectorAll('#app button,#app a[href],#app select,#app input:not([type=hidden]),#app [role=tab]')].filter(vis).filter(e => {
            const cb = e.type === 'checkbox' || e.type === 'radio', box = cb && e.closest('label') ? e.closest('label') : e, b = box.getBoundingClientRect();
            return cb ? (b.height < 24 || b.width < 24) : b.height < 40;
          }).map(e => e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0] + ' ' + Math.round(e.getBoundingClientRect().height));
        });
        if (r.length) small.push(`${role} ${m.id}:${t || '-'} ${r.slice(0, 3).join(', ')}`);
      }
    }
    expect(small).toEqual([]);
  });

  test('the guide records the table filters and the phone tap sizes', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const w of ['所有長表', '8 列', '手機上篩選列預設收起', '40px']) await expect(page.locator('#newv35')).toContainText(w);
  });
});

/* 欄位排序：點表頭排序（11/23） */
test.describe('click a column header to sort', () => {
  const heads = (page, sel) => page.locator(sel + ' thead tr:first-child th');
  const col = (page, sel, i) => page.evaluate(([s, k]) => [...document.querySelectorAll(s + ' tbody tr')].filter(r => !r.hidden && r.cells.length > 1).map(r => r.cells[k].textContent.replace(/\s+/g, ' ').trim()), [sel, i]);
  const nums = a => a.map(x => +x.replace(/[^\d.-]/g, ''));
  const PAY = 'table[data-filterable="pay-run"]';
  const openPay = async page => { await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'run'); };

  test('how each kind of cell is read for sorting', async ({ page }) => {
    await openPortal(page);
    const k = await page.evaluate(() => Object.fromEntries(['NT$45,800', 'NT$ 9,000', '95.5%', '12 筆', '4小時', '1天', '1天2.5小時', '1d 2h', '-NT$500', '—', '', '待設定', '2026-09-08', 'A010', '3'].map(t => [t, cellSortKey(t)])));
    expect(k['NT$45,800']).toEqual({ n: 45800 }); expect(k['NT$ 9,000']).toEqual({ n: 9000 }); expect(k['95.5%']).toEqual({ n: 95.5 }); expect(k['12 筆']).toEqual({ n: 12 });
    expect(k['4小時']).toEqual({ n: 4 }); expect(k['1天']).toEqual({ n: 8 }); expect(k['1天2.5小時']).toEqual({ n: 10.5 }); expect(k['1d 2h']).toEqual({ n: 10 });   // 1 天 = 8 小時
    expect(k['-NT$500']).toEqual({ n: -500 });
    expect(k['—']).toBeNull(); expect(k['']).toBeNull(); expect(k['待設定']).toBeNull();
    expect(k['2026-09-08']).toEqual({ s: '2026-09-08' }); expect(k['A010']).toEqual({ s: 'A010' });                  // 日期與編號不當數字
  });

  test('amounts sort by value, a second click reverses, a third restores the original order', async ({ page }) => {
    await openPay(page);
    const orig = await col(page, PAY, 9);
    await heads(page, PAY).nth(9).click();
    const asc = nums(await col(page, PAY, 9)); expect(asc).toEqual([...asc].sort((a, b) => a - b));
    expect(asc[0]).toBeLessThan(asc[asc.length - 1]);
    expect(await heads(page, PAY).nth(9).getAttribute('aria-sort')).toBe('ascending');
    await heads(page, PAY).nth(9).click();
    const desc = nums(await col(page, PAY, 9)); expect(desc).toEqual([...desc].sort((a, b) => b - a));
    expect(await heads(page, PAY).nth(9).getAttribute('aria-sort')).toBe('descending');
    await heads(page, PAY).nth(9).click();
    expect(await col(page, PAY, 9)).toEqual(orig);
    expect(await heads(page, PAY).nth(9).getAttribute('aria-sort')).toBe('none');
  });

  test('9,000 sorts before 10,000 (by value, not by letters), and IDs sort naturally (A9 before A10)', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => {
      document.getElementById('view').innerHTML = `<div class="tablewrap"><table data-filterable="t-nat"><thead><tr><th>編號</th><th>金額</th></tr></thead><tbody>
        ${[['A10','NT$10,000'],['A9','NT$9,000'],['A100','NT$100'],['A2','NT$2,500'],['A1','NT$99,999'],['A11','NT$1'],['A3','NT$20'],['A4','NT$30']].map(x => `<tr><td>${x[0]}</td><td>${x[1]}</td></tr>`).join('')}</tbody></table></div>`;
      bindTableFilters(); bindTableSort();
      const out = {}; const read = i => [...document.querySelectorAll('table[data-filterable="t-nat"] tbody tr')].map(r => r.cells[i].textContent);
      const h = document.querySelectorAll('table[data-filterable="t-nat"] thead tr:first-child th');
      h[1].click(); out.amt = read(1); h[1].click(); h[1].click(); h[0].click(); out.id = read(0); return out;
    });
    expect(r.amt).toEqual(['NT$1', 'NT$20', 'NT$30', 'NT$100', 'NT$2,500', 'NT$9,000', 'NT$10,000', 'NT$99,999']);
    expect(r.id).toEqual(['A1', 'A2', 'A3', 'A4', 'A9', 'A10', 'A11', 'A100']);
  });

  test('durations sort by hours (4 hours before 1 day), in both languages', async ({ page }) => {
    await openPortal(page);
    for (const lang of ['zh', 'en']) {
      const r = await page.evaluate(l => {
        state.lang = l; render();
        const id = 't-dur-' + l;                                                              // 每種語言用不同代號（同一個代號的排序狀態會被記住）
        document.getElementById('view').innerHTML = `<div class="tablewrap"><table data-filterable="${id}"><thead><tr><th>名稱</th><th>時數</th></tr></thead><tbody>
          ${[24, 4, 8, 10.5, 16, 2, 9, 40].map((h, i) => `<tr><td>r${i}</td><td>${fmtDH(h)}</td></tr>`).join('')}</tbody></table></div>`;
        bindTableFilters(); bindTableSort(); document.querySelectorAll(`table[data-filterable="${id}"] thead tr:first-child th`)[1].click();
        return [...document.querySelectorAll(`table[data-filterable="${id}"] tbody tr`)].map(r => r.cells[1].textContent);
      }, lang);
      expect(r.length).toBe(8);
      const hours = r.map(x => { const m = x.match(/^(?:(\d+)(?:天|d))?\s*(?:(\d+(?:\.\d+)?)(?:小時|h))?\s*(?:(\d+)(?:分|m))?$/); return (+(m[1] || 0)) * 8 + (+(m[2] || 0)) + (+(m[3] || 0)) / 60; });
      expect(hours).toEqual([2, 4, 8, 9, 10.5, 16, 24, 40]);                                   // 由小到大：2 小時 … 1 天 … 5 天
    }
  });

  test('empty values and “—” always go last, both ways', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => {
      document.getElementById('view').innerHTML = `<div class="tablewrap"><table data-filterable="t-empty"><thead><tr><th>名稱</th><th>金額</th></tr></thead><tbody>
        ${[['a','NT$5'],['b','—'],['c','NT$1'],['d',''],['e','NT$3'],['f','待設定'],['g','NT$2'],['h','NT$4']].map(x => `<tr><td>${x[0]}</td><td>${x[1]}</td></tr>`).join('')}</tbody></table></div>`;
      bindTableFilters(); bindTableSort(); const h = document.querySelectorAll('table[data-filterable="t-empty"] thead tr:first-child th')[1];
      const read = () => [...document.querySelectorAll('table[data-filterable="t-empty"] tbody tr')].map(r => r.cells[0].textContent).join('');
      h.click(); const asc = read(); h.click(); const desc = read(); return { asc, desc };
    });
    expect(r.asc.slice(0, 5)).toBe('cgeha');                              // c(1) g(2) e(3) h(4) a(5)，空白的 b d f 在後面
    expect(r.asc.slice(5).split('').sort().join('')).toBe('bdf');
    expect(r.desc.slice(0, 5)).toBe('ahegc');                             // a(5) h(4) e(3) g(2) c(1)
    expect(r.desc.slice(5).split('').sort().join('')).toBe('bdf');        // 反向排序，空白仍在最後
  });

  test('sorting and filtering work together: hidden rows stay hidden, visible rows are sorted', async ({ page }) => {
    await openPay(page);
    await page.locator(PAY + ' [data-tfcol="2"]').selectOption({ index: 1 });                          // 篩一種計薪方式
    const n = await page.locator(PAY + ' tbody tr:not([hidden])').count(), total = await page.locator(PAY + ' tbody tr').count();
    expect(n).toBeLessThan(total);
    await heads(page, PAY).nth(9).click(); await heads(page, PAY).nth(9).click();
    expect(await page.locator(PAY + ' tbody tr:not([hidden])').count()).toBe(n);
    const v = nums(await col(page, PAY, 9)); expect(v).toEqual([...v].sort((a, b) => b - a));
  });

  test('the order survives a redraw (language switch) and the arrow stays', async ({ page }) => {
    await openPay(page);
    await heads(page, PAY).nth(9).click();
    const before = await col(page, PAY, 9);
    await page.click('[data-lang="en"]');
    expect(await col(page, PAY, 9)).toEqual(before);
    expect(await heads(page, PAY).nth(9).getAttribute('aria-sort')).toBe('ascending');
  });

  test('the keyboard works: tab to a header and press Enter or Space', async ({ page }) => {
    await openPay(page);
    const h = heads(page, PAY).nth(9); await h.focus();
    await page.keyboard.press('Enter'); expect(await h.getAttribute('aria-sort')).toBe('ascending');
    await page.keyboard.press('Space'); expect(await h.getAttribute('aria-sort')).toBe('descending');
    expect(await h.getAttribute('tabindex')).toBe('0');
  });

  test('typing in a filter box never sorts, and the columns that hold buttons or tick boxes are not sortable', async ({ page }) => {
    await openPay(page);
    await page.locator(PAY + ' [data-tfcol="1"]').fill('A');
    expect(await page.locator(PAY + ' thead th[aria-sort="ascending"],' + PAY + ' thead th[aria-sort="descending"]').count()).toBe(0);
    await go(page, 'hr', 'leave');
    const t = 'table[data-filterable="lv-leave"]', last = await heads(page, t).count();
    expect(await heads(page, t).nth(last - 1).getAttribute('aria-sort')).toBeNull();               // 最後一欄是「簽核」按鈕
  });

  test('a table with group headings sorts inside each group and the headings stay put', async ({ page }) => {
    await openPortal(page); await setRole(page, 'admin'); await go(page, 'doc', 'cmp104');
    const t = page.locator('table:has(tr.filters)').filter({ hasText: '104' }).first();
    const shape = () => t.locator('tbody tr').evaluateAll(trs => trs.map(r => (r.cells.length === 1 && r.cells[0].colSpan > 1) ? 'G' : 'r').join(''));
    const before = await shape();
    expect(before).toMatch(/^G(r+G)+r+$/);                                                           // 標題與資料列是交錯的（G r r G r …），不是標題全擠在最上面
    await t.locator('thead tr:first-child th.sortable').first().click();
    expect(await shape()).toBe(before);                                                              // 分組標題的位置不變，只有各組裡面在排
    const groups = await t.locator('tbody tr').evaluateAll(trs => { const out = []; let cur = null; trs.forEach(r => { if (r.cells.length === 1 && r.cells[0].colSpan > 1) { cur = []; out.push(cur); } else if (cur) cur.push(r.cells[0].textContent.trim()); }); return out; });
    for (const g of groups) { const s = [...g].sort((a, b) => new Intl.Collator('zh-Hant-TW', { numeric: true, sensitivity: 'base' }).compare(a, b)); expect(g).toEqual(s); }
    expect(groups.length).toBeGreaterThan(1);                                                         // 至少兩組，才看得出「有沒有跨組亂排」
    const grouped = () => t.locator('tbody tr').evaluateAll(trs => { const out = []; let cur = null; trs.forEach(r => { if (r.cells.length === 1 && r.cells[0].colSpan > 1) { cur = { h: r.textContent.trim(), ids: [] }; out.push(cur); } else if (cur) cur.ids.push(r.cells[0].textContent.trim()); }); return out; });
    const asc = await grouped();
    await t.locator('thead tr:first-child th.sortable').first().click();                          // 第二下：由大到小，每一列仍在原本那一組
    const desc = await grouped();
    expect(desc.map(g => g.h)).toEqual(asc.map(g => g.h));
    asc.forEach((g, i) => { expect([...desc[i].ids].sort()).toEqual([...g.ids].sort()); expect(desc[i].ids).toEqual([...g.ids].sort((x, y) => new Intl.Collator('zh-Hant-TW', { numeric: true, sensitivity: 'base' }).compare(y, x))); });
  });

  test('the employee table and the sign-forms table can be sorted too, and rows still open when clicked', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'hr', 'emp');
    expect(await page.locator('.emptable thead tr:first-child th.sortable').count()).toBeGreaterThan(5);
    await page.locator('.emptable thead tr:first-child th.sortable').first().click();
    const ids = await page.evaluate(() => [...document.querySelectorAll('.emptable tbody tr[data-emp]')].map(r => r.dataset.emp));
    expect(ids).toEqual([...ids].sort((a, b) => new Intl.Collator('zh-Hant-TW', { numeric: true }).compare(a, b)));
    await page.locator('.emptable tbody tr[data-emp]').first().click();
    await expect(page.locator('aside.drawer')).toBeVisible();                                         // 排完序，點列還是開得了員工資料
  });

  test('columns made of buttons or checkboxes are not sortable (even without a no-filter mark)', async ({ page }) => {
    await openPortal(page); await setRole(page, 'admin'); await go(page, 'ann', 'orgcfg');
    const info = await page.evaluate(() => { const tb = [...document.querySelectorAll('#view table')].find(x => /^(auto:ann:orgcfg|org-)/.test(x.dataset.sortid || '')); const rows = [...tb.tBodies[0].rows]; const hs = [...tb.tHead.rows[0].cells];
      const btn = hs.map((h, i) => rows.filter(r => r.cells[i] && r.cells[i].querySelector('button,input[type=checkbox]')).length > rows.length / 2);
      return { btnSortable: hs.filter((h, i) => btn[i] && h.classList.contains('sortable')).length, btnCols: btn.filter(Boolean).length, plainSortable: hs.filter((h, i) => !btn[i] && h.classList.contains('sortable')).length }; });
    expect(info.btnCols).toBeGreaterThan(0);
    expect(info.btnSortable).toBe(0);                                                               // 全是按鈕／勾選框的欄不能排序
    expect(info.plainSortable).toBeGreaterThan(0);                                                  // 其他欄照常可排
  });

  test('on a phone the sortable headers are big enough to tap', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPortal(page); await page.evaluate(() => { state.role = 'hr'; state.module = 'pay'; state.tab = 'run'; render(); });   // 手機上角色下拉收起了，直接設定
    const h = await heads(page, PAY).nth(9).evaluate(e => e.getBoundingClientRect().height);
    expect(h).toBeGreaterThanOrEqual(40);
  });

  test('the guide records the sorting', async ({ page }) => {
    await page.goto('file://' + path.resolve(__dirname, '../guide.html'));
    for (const w of ['點表頭排序', '第三下', '1 天 = 8 小時', '空白']) await expect(page.locator('#newv35')).toContainText(w);
  });
});

test.describe('Revenue-share pay: the 25 Nov rules (incentives, transport, additions, deductions)', () => {
  const HEAD2 = ['案號', '服務項目代碼', '服務項目類別', '項目服務次數', '居服員姓名', '服務日期', '服務時間長度(分)', '項目單價', '加班類型', '居住(區)'];
  const SVC = [HEAD2,
    ['T-1', 'BA07', '協助沐浴及洗頭', '1', '測試員甲', '2026-10-05', '60', '325', '正常班', '竹北市'],
    ['T-2', 'BA07', '協助沐浴及洗頭', '1', '測試員甲', '2026-10-06', '60', '325', '國定假日', '五峰鄉'],
    ['T-3', 'BA20', '陪伴服務', '2', '測試員乙', '2026-10-07', '30', '175', '正常班', '竹北市'],
    ['T-4', 'XX99', '未知項目', '1', '測試員乙', '2026-10-08', '30', '100', '正常班', '竹北市']];
  const AA_H = ['序號', '姓名', '身分證字號', 'AA服務項目', 'AA服務金額', '個案姓名', '服務日期', '原員工拆帳比率', '最優拆帳比率', '員工拆帳金額', '分配比例', '分配金額', '參與員工(2)'];
  const AA = [['社團法人（測試）'], AA_H,
    ['1', '測試員甲', 'A000000001', 'AA05', '200', '機密個案甲', '2026/10/05', '0', '0', '0', '0.5', '55', '測試員乙'],
    ['2', '測試員甲', 'A000000001', 'AA06', '200', '機密個案甲', '2026/10/05', '0', '0', '0', '1', '110', ''],
    ['3', '測試員乙', 'A000000002', 'AA05', '200', '機密個案乙', '2026/10/06', '0', '0', '0', '1', '60', ''],
    ['4', '測試員甲', 'A000000001', 'AA05', '200', '機密個案甲', '2026-09-30', '0', '0', '0', '1', '999', ''],      // 九月的一列：不能算進十月
    ['5', '路人丙', 'A000000003', 'AA05', '200', '機密個案丙', '2026/10/07', '0', '0', '0', '1', '70', '']];        // 不在十月居服員名單
  const TRIP = [['居服員姓名', '姓名', '交通津貼', '服務趟數', '金額', '備註', '', '居服員', '10公里以上', '20公里以上', '金額'],
    ['測試員甲', '機密個案甲', '(10公里)', '2', '60', '', '', '測試員甲', '2', '0', '60'],
    ['測試員甲', '機密個案丁', '(偏鄉區)', '1', '60', '在某地陪洗腎，未至案家', '', '測試員乙', '0', '3', '180'],
    ['測試員乙', '機密個案乙', '(20公里)', '3', '180', '', '', '', '', '', '']];
  const ADD = [['員工編號', '員工', '計薪月份', '發放項目', '發放金額', '備註'],
    ['CSHRT01', '測試員甲', '115年10月', '開案費', '500', '機密備註'], ['CSHRT01', '測試員甲', '115年9月', '開案費', '700', ''], ['CSHRT09', '日照同事', '115年10月', '日照司機', '29500', '']];
  const DED = [['員工編號', '員工', '計薪月份', '扣除項目', '扣除金額', '備註'],
    ['CSHRT02', '測試員乙', '115年10月', '長照責任險', '300', ''], ['CSHRT02', '測試員乙', '115年10月', '1001-1010勞保代扣', '120', '']];
  const book = (over = {}) => ({ svc: SVC, aa: AA, trip: TRIP, add: ADD, ded: DED, ...over });
  const upload = async (page, b, name = 'pay.xlsx') => {
    const bytes = await page.evaluate(async b => {
      const sheets = [{ name: '拆帳金額', rows: [['居服員拆帳金額']] }, { name: '服務紀錄總表', rows: b.svc }];
      if (b.aa) sheets.push({ name: '員工AA碼拆帳明細', rows: b.aa }); if (b.trip) sheets.push({ name: '交通津貼', rows: b.trip });
      if (b.add) sheets.push({ name: '其他加項-115年', rows: b.add }); if (b.ded) sheets.push({ name: '其他扣項-115年', rows: b.ded }); if (b.ins) sheets.push({ name: '投保資料', rows: b.ins });
      return Array.from(new Uint8Array(await buildXlsxBook(sheets).arrayBuffer()));
    }, b);
    await go(page, 'svc', 'case');
    await page.setInputFiles('#svcFile', { name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
    await expect(page.locator('#svcDash')).toBeVisible();
  };
  const data = page => page.evaluate(() => { const d = splitData(state.svcImp); return { w: Object.fromEntries(d.workers.map(x => [x.n, x])), tot: d.tot, ex: d.ex }; });

  test('reads the four extra sheets and adds them up per worker; the service subtotal is unchanged', async ({ page }) => {
    await openPortal(page); await upload(page, book());
    await expect(page.locator('#svcMsg')).toContainText('服務獎勵金 5 列');
    const d = await data(page);
    expect(d.w['測試員甲']).toMatchObject({ aa: 165, trip: 120, add: 500, ded: 0, total: 958, net: 958 + 165 + 120 + 500 });   // AA：55 + 110（九月那列不算）；交通：10 公里 60 + 偏鄉 60；加項只算十月
    expect(d.w['測試員乙']).toMatchObject({ aa: 60, trip: 180, add: 0, ded: 300, stat: 120, total: 200, net: 200 + 60 + 180 - 420 });   // 責任險 300 是「其他扣項」，勞保代扣 120 是「勞健退代扣」
    expect(d.tot).toMatchObject({ aa: 225, trip: 300, add: 500, ded: 300, stat: 120, net: 1743 + 20 });
    await go(page, 'pay', 'split');
    const card = page.locator('#paySplit');
    await expect(card).toContainText('服務獎勵金：NT$225'); await expect(card).toContainText('交通津貼：NT$300');
    await expect(card).toContainText('其他加項：NT$500'); await expect(card).toContainText('其他扣項：NT$300'); await expect(card).toContainText('勞健退代扣：NT$120'); await expect(card).toContainText('實發合計：NT$1,763');
  });

  test('says what could not be matched and what was assumed', async ({ page }) => {
    await openPortal(page); await upload(page, book()); await go(page, 'pay', 'split');
    const card = page.locator('#paySplit');
    await expect(card).toContainText('服務獎勵金有 1 位不在這個月的居服員名單');
    await expect(card).toContainText('路人丙');
    await expect(card).toContainText('還有其他月份');                                    // AA 明細混了九月的一列
    await expect(card).toContainText('交通津貼表沒有月份欄');
    await expect(card).toContainText('手動登錄的勞保、健保、勞退代扣');                  // 提醒之後接自動代扣會重複
  });

  test('the performance bonus follows the accumulated item pay (拆帳薪資), not the billed amount (25 Nov meeting)', async ({ page }) => {
    const big = (n) => [...SVC, ['T-9', 'BA07', '協助沐浴及洗頭', String(n), '測試員甲', '2026-10-09', '60', '325', '正常班', '竹北市']];
    await openPortal(page); await upload(page, book({ svc: big(100) })); await go(page, 'pay', 'split');
    let d = await data(page);
    expect(d.w['測試員甲'].amt).toBeGreaterThan(30000);                                  // 服務金額 32,500＋：若以服務金額為基準會是 3,000
    expect(d.w['測試員甲']).toMatchObject({ pay: 358 + 163 * 100, bonus: 0 });   // 拆帳薪資＝原本的 358（平日 163＋假日 195）＋ 100 次 × 163 ＝ 16,658 → 未達 20,000，獎金 0
    await expect(page.locator('#paySplit')).toContainText('拆帳薪資累積金額');
    await expect(page.locator('#paySplit')).not.toContainText('業績獎金基準待確認');
    await go(page, 'svc', 'case'); await page.click('#svcClear');
    await upload(page, book({ svc: big(130) })); d = await data(page);
    expect(d.w['測試員甲'].pay).toBeGreaterThanOrEqual(20000); expect(d.w['測試員甲'].pay).toBeLessThan(30000);
    expect(d.w['測試員甲'].bonus).toBe(1000);                                            // 拆帳薪資落在 20,000 區間（服務金額會落在 40,000 區間 → 4,000）
    expect(d.tot.bonus).toBe(1000);
  });

  test('keeps only totals: no ID numbers, client names or remarks stay in the page state', async ({ page }) => {
    await openPortal(page); await upload(page, book());
    const dump = await page.evaluate(() => JSON.stringify({ x: state.svcExtra, g: state.svcImp, m: state.svcMsg }));
    for (const secret of ['A000000001', 'A000000003', '機密個案', '機密備註', '在某地陪洗腎']) expect(dump).not.toContain(secret);
    expect(dump).toContain('測試員甲');                                                  // 只留居服員姓名與金額
    await page.click('#svcClear');
    expect(await page.evaluate(() => state.svcExtra)).toBeNull();
  });

  test('finds columns by their header text, not by letters, so a re-ordered sheet still reads', async ({ page }) => {
    const swap = r => r.map((x, i) => i === 0 ? x : [x[11], x[1], x[6], ...x.slice(2, 6), ...x.slice(7, 11), x[0], x[12]]);
    const aa2 = [AA[0], ['分配金額', '姓名', '服務日期', '身分證字號', 'AA服務項目', 'AA服務金額', '個案姓名', '原員工拆帳比率', '最優拆帳比率', '員工拆帳金額', '分配比例', '序號', '參與員工(2)'], ...swap(AA.slice(1)).slice(1)];
    await openPortal(page); await upload(page, book({ aa: aa2 }));
    const d = await data(page);
    expect(d.w['測試員甲'].aa).toBe(165); expect(d.w['測試員乙'].aa).toBe(60);
  });

  test('a month with no incentive rows says so; a sheet missing its columns is reported, not silently skipped', async ({ page }) => {
    const aaSep = AA.map((r, i) => i < 2 ? r : [r[0], r[1], r[2], r[3], r[4], r[5], '2026/09/05', ...r.slice(7)]);
    await openPortal(page); await upload(page, book({ aa: aaSep, trip: [['隨便', '亂填'], ['a', 'b']] })); await go(page, 'pay', 'split');
    const card = page.locator('#paySplit');
    await expect(card).toContainText('沒有 2026-10 的資料');
    await expect(card).toContainText('「交通津貼」找不到');
    expect((await data(page)).tot.aa).toBe(0);
  });

  test('names match even with stray spaces, and the transport sheet follows the incentive sheet’s month', async ({ page }) => {
    const sp = rows => rows.map((r, i) => i < 2 ? r : r.map(c => c === '測試員甲' ? '測試員 甲' : c === '測試員乙' ? '測試員　乙' : c));
    await openPortal(page); await upload(page, book({ aa: sp(AA), trip: [TRIP[0], ...sp(TRIP.slice(1))], add: ADD.map(r => r.map(c => c === '測試員甲' ? ' 測試員甲 ' : c)) }));
    const d = await data(page);
    expect(d.w['測試員甲']).toMatchObject({ aa: 165, trip: 120, add: 500 }); expect(d.w['測試員乙']).toMatchObject({ aa: 60, trip: 180 });
  });

  test('a transport sheet has no month: it is assumed to be the incentive sheet’s month, so another month gets nothing and says so', async ({ page }) => {
    const aaSep = AA.map((r, i) => i < 2 ? r : [r[0], r[1], r[2], r[3], r[4], r[5], '2026/09/05', ...r.slice(7)]);
    await openPortal(page); await upload(page, book({ aa: aaSep })); await go(page, 'pay', 'split');
    expect((await data(page)).tot.trip).toBe(0);
    await expect(page.locator('#paySplit')).toContainText('我把它當成 2026-09 的資料，所以 2026-10 沒有帶入');
  });

  test('without the extra sheets (CSV or a plain workbook) the page works as before and tells how to add them', async ({ page }) => {
    await openPortal(page); await upload(page, { svc: SVC }); await go(page, 'pay', 'split');
    const card = page.locator('#paySplit');
    await expect(card).toContainText('拆帳薪資：NT$558'); await expect(card).toContainText('服務獎勵金、交通津貼、其他加項、其他扣項：上傳');
    await expect(card).not.toContainText('服務獎勵金：NT$');
    const d = await data(page); expect(d.tot.net).toBe(d.tot.total);
  });

  test('the Excel export has the new columns', async ({ page }) => {
    await openPortal(page); await upload(page, book()); await go(page, 'pay', 'split');
    await page.evaluate(() => { window.__saved = null; saveBlob = (b, n) => { window.__saved = b.arrayBuffer().then(a => ({ n, t: new TextDecoder().decode(new Uint8Array(a)) })); }; });
    await page.click('#splitXlsx');
    const r = await page.evaluate(() => window.__saved);
    expect(r.n).toContain('拆帳制計薪_2026-10');
    for (const w of ['服務獎勵金', '交通津貼', '其他加項', '其他扣項', '實發']) expect(r.t).toContain(w);
  });
  /* ---- 勞健退自動代扣與組長津貼（11/25 之後） ---- */
  const INS = [['姓名', '勞保投保薪資', '健保投保金額', '眷屬口數', '勞退提繳工資', '自提%', '投保日數'], ['測試員乙', '30300', '30300', '1', '30300', '3', ''], ['測試員甲', '0', '0', '0', '0', '0', '']];

  test('insurance data from the workbook: the listed rows are used until “automatic” is chosen, then each person is deducted once', async ({ page }) => {
    await openPortal(page); await upload(page, book({ ins: INS })); await go(page, 'pay', 'split');
    await expect(page.locator('#svcMsg').or(page.locator('#paySplit'))).toBeVisible();
    let d = await data(page);
    expect(d.w['測試員乙']).toMatchObject({ stat: 120, useAuto: false, man: 120, ded: 300 });           // 預設：照清冊
    expect(d.w['測試員乙'].auto).toMatchObject({ lab: 758, hel: 940, total: 758 + 940 + 909 });          // 30,300 × 12.5% × 20% ＝ 757.5 → 758；健保 470 × 2 人；勞退自提 3% ＝ 909
    expect(d.w['測試員甲'].auto).toBeNull();                                                              // 投保薪資 0＝沒有投保資料
    await page.locator('#splitInsBox summary').click(); await page.selectOption('#splitInsMode', 'auto');
    d = await data(page);
    expect(d.w['測試員乙']).toMatchObject({ stat: 2607, useAuto: true, ded: 300, net: 200 + 60 + 180 - 2607 - 300 });   // 清冊那筆 120 不再扣
    expect(d.w['測試員甲']).toMatchObject({ useAuto: false });                                            // 沒有投保資料的照清冊（甲清冊沒有 → 0）
    await expect(page.locator('#paySplit')).toContainText('有投保資料的 1 位改用自動計算');
  });

  test('the automatic figures are presented as a check on the bill: labels, the decision, and how many people differ from the list', async ({ page }) => {
    await openPortal(page); await upload(page, book({ ins: INS })); await go(page, 'pay', 'split');
    const box = page.locator('#splitInsBox');
    await expect(box.locator('summary')).toContainText('勞健退核對'); await expect(box.locator('summary')).toContainText('供核對帳單');
    await expect(box.locator('summary')).toContainText('與清冊有差異：1 位');                               // 乙：自動 2,607 與清冊 120 不同；甲沒有投保資料
    await box.locator('summary').click();
    await expect(box).toContainText('遞延一個月'); await expect(box).toContainText('依帳單'); await expect(box).toContainText('不預扣');
    await expect(page.locator('#splitInsMode option[value="list"]')).toContainText('帳單登錄的金額，正式扣款，預設');
    await expect(page.locator('#splitInsMode option[value="auto"]')).toContainText('預扣或帳單還沒到時的參考');
    await expect(box.locator('thead')).toContainText('自動計算（核對用）'); await expect(box.locator('thead')).toContainText('清冊登錄（依帳單）');
    await expect(page.locator('#paySplit')).toContainText('依帳單、遞延一個月');                            // 還在照清冊時的提醒
    await page.selectOption('#splitInsMode', 'auto'); await expect(box.locator('summary')).toContainText('與清冊有差異：1 位');
  });

  test('typing the insurance data on the page works too: days prorate labor insurance and pension but not health; inputs are clamped', async ({ page }) => {
    await openPortal(page); await upload(page, { svc: SVC }); await go(page, 'pay', 'split');
    await page.locator('#splitInsBox summary').click();
    const f = (f, v) => page.locator(`[data-sins="測試員甲"][data-f="${f}"]`);
    await f('labor').selectOption('30300'); await f('health').selectOption('30300'); await f('pension').selectOption('30300');
    await f('dep').fill('1'); await f('dep').blur(); await f('selfPct').fill('3'); await f('selfPct').blur(); await f('days').fill('15'); await f('days').blur();
    await page.selectOption('#splitInsMode', 'auto');
    const d = await data(page);
    expect(d.w['測試員甲'].auto).toMatchObject({ lab: 378, hel: 940, pen: 455, total: 1773 });             // 勞保（勞保局算法，分開進位）：348.45→348＋30.3→30；健保整月 940；勞退 909 × 15/30 ＝ 454.5 → 455
    await f('days').fill('99'); await f('days').blur(); await f('selfPct').fill('99'); await f('selfPct').blur();
    const o = await page.evaluate(() => state.splitIns['測試員甲']); expect(o.days).toBe(30); expect(o.selfPct).toBe(6);   // 日數最多 30、自提最多 6%
    await go(page, 'svc', 'case'); await page.click('#svcClear'); expect(await page.evaluate(() => [state.splitIns, state.splitLead])).toEqual([null, null]);   // 清掉匯入時，投保資料與組長勾選也一起清掉
  });

  test('team-lead allowance: a ticked lead gets the table’s 4% column for each item they served, and the hand-keyed 組長津貼 is not counted twice', async ({ page }) => {
    const add2 = [...ADD, ['CSHRT01', '測試員甲', '115年10月', '組長津貼', '100', '']];
    await openPortal(page); await upload(page, book({ add: add2 })); await go(page, 'pay', 'split');
    let d = await data(page);
    expect(d.w['測試員甲']).toMatchObject({ isLead: false, lead: 0, leadAvail: 26, add: 600 });            // 沒勾：BA07 × 2 次 × 13＝26 只是可得金額；清冊的 100 照算
    await page.locator('[data-splead="測試員甲"]').check();
    d = await data(page);
    expect(d.w['測試員甲']).toMatchObject({ isLead: true, lead: 26, add: 500, net: 958 + 26 + 165 + 120 + 500 });   // 勾了：加 26，清冊的 100 不再算
    expect(d.w['測試員乙'].lead).toBe(0);
    await expect(page.locator('#paySplit')).toContainText('「組長津貼」1 筆不再計入');
    await expect(page.locator('#paySplit')).toContainText('組長津貼：NT$26');
  });

  test('the Excel export also has the team-lead and insurance columns', async ({ page }) => {
    await openPortal(page); await upload(page, book({ ins: INS })); await go(page, 'pay', 'split');
    await page.locator('[data-splead="測試員甲"]').check();
    await page.evaluate(() => { window.__saved = null; saveBlob = (b, n) => { window.__saved = b.arrayBuffer().then(a => new TextDecoder().decode(new Uint8Array(a))); }; });
    await page.click('#splitXlsx'); const t = await page.evaluate(() => window.__saved);
    for (const w of ['組長津貼', '勞健退代扣', '組長']) expect(t).toContain(w);
  });
  test('every kind of hand-keyed insurance withholding row is recognised (labor, health, pension, and combined names), while other deductions are not', async ({ page }) => {
    const ded2 = [...DED, ['CSHRT02', '測試員乙', '115年10月', '7月健保代扣', '40', ''], ['CSHRT02', '測試員乙', '115年10月', '11410勞退自提', '50', ''], ['CSHRT02', '測試員乙', '115年10月', '0901-0930勞保健保勞退代扣', '10', ''], ['CSHRT02', '測試員乙', '115年10月', '法院強制執行', '70', '']];
    await openPortal(page); await upload(page, book({ ded: ded2 }));
    const d = await data(page);
    expect(d.w['測試員乙']).toMatchObject({ man: 120 + 40 + 50 + 10, stat: 220, ded: 300 + 70 });          // 勞保、健保、勞退（含合併名稱）都算代扣；責任險、強制執行是其他扣項
  });
});

test.describe('Pay systems follow the company (25 Nov meeting)', () => {
  const tabsOf = page => page.evaluate(() => { const m = MODULES.find(x => x.id === 'pay'); return ['monthly', 'hourly', 'split'].filter(id => tabAllowed(m, m.tabs.find(t => t.id === id))); });
  const pick = async (page, v) => { await page.selectOption('#offSel', v); };

  test('each company shows only its own pay systems; “all companies” shows all three', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'run');
    expect(await tabsOf(page)).toEqual(['monthly', 'hourly', 'split']);                               // 全部公司：三種都有
    await pick(page, 'O1'); expect(await tabsOf(page)).toEqual(['monthly', 'split']);                  // 誠馨協會（附設機構）：月薪＋拆帳
    await pick(page, 'O2'); expect(await tabsOf(page)).toEqual(['monthly', 'split']);                  // 誠芯：月薪＋拆帳
    await pick(page, 'O3'); expect(await tabsOf(page)).toEqual(['monthly', 'hourly']);                 // 牛津：月薪＋時薪
    await pick(page, 'O4'); expect(await tabsOf(page)).toEqual(['monthly']);                           // 誠馨健康：只有月薪
    await pick(page, 'HQ'); expect(await tabsOf(page)).toEqual(['monthly']);                           // 共用行政：先當月薪
  });

  test('the tab buttons really disappear, and switching company while on a hidden tab lands on a tab that exists', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'split');
    await expect(page.locator('[data-tab="split"]')).toBeVisible();
    await pick(page, 'O3');                                                                            // 牛津沒有拆帳制
    await expect(page.locator('[data-tab="split"]')).toHaveCount(0);
    await expect(page.locator('[data-tab="hourly"]')).toHaveCount(1);
    expect(await page.evaluate(() => state.tab)).not.toBe('split');                                    // 原本停在拆帳制，自動換到看得到的頁籤
    await expect(page.locator('#view')).not.toBeEmpty();
    await pick(page, 'O4'); await expect(page.locator('[data-tab="hourly"]')).toHaveCount(0); await expect(page.locator('[data-tab="monthly"]')).toHaveCount(1);
  });

  test('permissions still apply on top: a role without payroll access sees none of the three, whatever the company', async ({ page }) => {
    await openPortal(page); await setRole(page, 'employee');
    expect(await tabsOf(page)).toEqual([]);
  });

  test('a driver gets the “monthly + revenue-share” option only in a company that has revenue-share pay', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'pay', 'monthly');
    await expect(page.locator('[data-drvmode]').first()).toBeVisible();                               // 全部公司：司機有兩種計薪方式
    const r = await page.evaluate(() => ({ o1: paySplitOk('O1'), o2: paySplitOk('O2'), o3: paySplitOk('O3'), o4: paySplitOk('O4'), hq: paySplitOk('HQ') }));
    expect(r).toEqual({ o1: true, o2: true, o3: false, o4: false, hq: false });
    expect(await page.evaluate(() => [...paySystemsOf(['ZZ'])].sort())).toEqual(['hourly', 'monthly', 'split']);   // 不在表內的單位保守地三種都顯示，不會把人藏起來
    const before = await page.locator('[data-drvmode]').count();
    await page.evaluate(() => { person('A008').unit = 'O4'; render(); });                              // 把一位示範司機放到沒有拆帳制的誠馨健康
    await expect(page.locator('[data-drvmode="A008"]')).toHaveCount(0);                                // 他的「月薪＋拆帳」選項不見了
    await expect(page.locator('[data-drvmode="B007"]')).toHaveCount(1);                                // 誠芯的司機仍然有
    expect(await page.locator('[data-drvmode]').count()).toBe(before - 1);
  });
});

/* ================================================================ */
/* 11/25 會議：人事資料的月薪制三欄（本薪、專業加給、其他加給） */
test.describe('Monthly pay: base, professional allowance and other allowance (25 Nov meeting)', () => {
  const monthlyId = page => page.evaluate(() => STAFF.find(s => !isHourlyPay(s) && s.status === 'active' && s.salary > 0).id);
  const openEmp = async (page, id) => { await page.evaluate(i => openPerson(i), id); await expect(page.locator('aside.drawer')).toBeVisible(); };
  const form = page => page.locator('aside.drawer form[data-add="paysetting"]');
  const fillParts = async (page, b, p, o) => { await page.locator('aside.drawer details.addbox:has(form[data-add="paysetting"]) > summary').click(); await form(page).locator('[name="base"]').fill(String(b)); await form(page).locator('[name="prof"]').fill(String(p)); await form(page).locator('[name="other"]').fill(String(o)); await form(page).locator('button[type="submit"]').click(); };

  test('people without a breakdown keep their monthly pay: the three parts add up to it and “other” is 0', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => STAFF.filter(s => !isHourlyPay(s)).slice(0, 12).map(s => { const x = payParts(s); return { sum: x.base + x.prof + x.other, sal: s.salary, other: x.other, prof: x.prof, expect: Math.round(s.salary * 0.12 / 100) * 100 }; }));
    expect(r.length).toBeGreaterThan(5);
    for (const x of r) { expect(x.sum).toBe(x.sal); expect(x.other).toBe(0); expect(x.prof).toBe(x.expect); }
  });

  test('HR sets the three amounts on the employee: the monthly pay becomes their sum and the history keeps an entry', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); const id = await monthlyId(page); await openEmp(page, id);
    const dl = page.locator('aside.drawer dl').first();
    for (const w of ['本薪', '專業加給', '其他加給', '月薪']) await expect(dl).toContainText(w);
    await fillParts(page, 30000, 4000, 2500);
    const r = await page.evaluate(i => { const p = person(i), x = payParts(p), h = empRecord(i).hist.slice(-1)[0]; return { sal: p.salary, x, h }; }, id);
    expect(r.sal).toBe(36500); expect(r.x).toMatchObject({ base: 30000, prof: 4000, other: 2500 });
    expect(r.h).toMatchObject({ salary: 36500, kind: 'raise' }); expect(r.h.note).toContain('其他加給 2500');
    await expect(page.locator('aside.drawer dl').first()).toContainText('NT$36,500');
  });

  test('only roles with both the pay and edit permissions get the form; hourly staff do not get it', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); const id = await monthlyId(page); await openEmp(page, id);
    await expect(form(page)).toHaveCount(1);
    const hid = await page.evaluate(() => STAFF.find(s => isHourlyPay(s) && s.status === 'active').id);
    await openEmp(page, hid); await expect(form(page)).toHaveCount(0);                                // 時薪制不用三欄
    for (const role of ['employee', 'training']) { await setRole(page, role); await page.evaluate(i => openPerson(i), id); await expect(form(page)).toHaveCount(0); }
  });

  test('amounts are whole numbers and never negative, whatever is passed in', async ({ page }) => {
    await openPortal(page); const id = await monthlyId(page);
    const r = await page.evaluate(i => { const p = person(i); const s = setPayParts(p, -5, 100.4, 'x'); return { s, base: p.base, prof: p.prof, other: p.other, sal: p.salary }; }, id);
    expect(r).toEqual({ s: 100, base: 0, prof: 100, other: 0, sal: 100 });
  });

  test('payroll: the other allowance is paid as its own line, but leave deductions and overtime use base + professional allowance', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => {
      const mk = other => { const inp = payInputs(STAFF.find(s => !isHourlyPay(s) && s.status === 'active').id, '2026-10'); Object.assign(inp, { monthly: 40000, allow: 4800, other, wd1: 2, wd2: 0, rd1: 0, rd2: 0, rd3: 0, hol: 0, lateMin: 0, lateDays: 0, missing: 0, leave: {}, adjust: [], settleAnnual: 8, settleComp: 0, eve: 0, night: 0, aReward: 0, incentive: 0, visits: 0, overN: 0, bonus: false }); return payMath(inp); };
      const a = mk(0), b = mk(3000), find = (c, re) => c.lines.find(l => re.test(l.zh));
      return { aBase: find(a, /^底薪/).amt, bBase: find(b, /^底薪/).amt, bOther: (find(b, /^其他加給/) || {}).amt, aOT: find(a, /加班/).amt, bOT: find(b, /加班/).amt, aAnn: find(a, /特休結算/).amt, bAnn: find(b, /特休結算/).amt, aHas: !!find(a, /^其他加給/) };
    });
    expect(r.aHas).toBe(false);                                                                       // 其他加給是 0 就不出現一行
    expect(r.aBase).toBe(35200); expect(r.bBase).toBe(32200); expect(r.bOther).toBe(3000);              // 月薪 40,000：底薪＝月薪－專業加給－其他加給
    expect(r.aOT).toBe(444); expect(r.bOT).toBe(411);                                                 // 加班：2 小時 × 4/3 × 時薪（月薪 40,000 → 166.67；扣掉其他加給 3,000 → 154.17）
    expect(r.aAnn).toBe(1333); expect(r.bAnn).toBe(1333);                                              // 特休結算 8 小時：以三項加總（40,000 ÷ 240）計，不受其他加給影響
  });

  test('with the night-shift allowance counted in the overtime base, the other allowance is still left out of it; the professional allowance can never exceed base + professional', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => {
      const mk = (other, allow) => { const inp = payInputs(STAFF.find(s => !isHourlyPay(s) && s.status === 'active').id, '2026-10'); Object.assign(inp, { monthly: 40000, allow, other, wd1: 2, wd2: 0, rd1: 0, rd2: 0, rd3: 0, hol: 0, lateMin: 0, lateDays: 0, missing: 0, leave: {}, adjust: [], settleAnnual: 0, settleComp: 0, eve: 1, eveRate: 300, night: 0, nightRate: 0, nightInBase: true, aReward: 0, incentive: 0, visits: 0, overN: 0, bonus: false }); return payMath(inp); };
      const find = (c, re) => c.lines.find(l => re.test(l.zh));
      const a = mk(0, 4800), b = mk(3000, 4800), c = mk(39000, 4800);
      return { aOT: find(a, /加班/).amt, bOT: find(b, /加班/).amt, cBase: find(c, /^底薪/).amt, cAllow: find(c, /^專業加給/).amt, cOther: find(c, /^其他加給/).amt };
    });
    expect(r.aOT).toBe(448); expect(r.bOT).toBe(414);                                                  // (40,000＋300) ÷ 240 與 (37,000＋300) ÷ 240，各 × 2 小時 × 4/3
    expect(r).toMatchObject({ cBase: 0, cAllow: 1000, cOther: 39000 });                                // 其他加給 39,000 → 本薪＋專業加給只剩 1,000：專業加給封頂在 1,000，底薪不會變負數
  });

  test('saving the pay setting is refused in code too: hourly staff and roles without the permissions are ignored', async ({ page }) => {
    await openPortal(page); const id = await monthlyId(page);
    const hid = await page.evaluate(() => STAFF.find(s => isHourlyPay(s) && s.status === 'active').id);
    const run = (who, role) => page.evaluate(([i, r]) => { state.role = r; const before = person(i).salary, fd = new FormData(); fd.set('base', '1'); fd.set('prof', '1'); fd.set('other', '1'); saveRec(i, 'paysetting', fd); return [before, person(i).salary]; }, [who, role]);
    let [b, a] = await run(id, 'employee'); expect(a).toBe(b);                                         // 一般員工：沒有薪資與編輯權限
    [b, a] = await run(hid, 'hr'); expect(a).toBe(b);                                                  // 時薪制：不適用
    [b, a] = await run(id, 'hr'); expect(a).toBe(3);                                                   // 人資改月薪制人員：生效
  });

  test('the monthly-pay tab and the pay calculator show the new column and field', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); const id = await monthlyId(page);
    await page.evaluate(i => setPayParts(person(i), 30000, 4000, 2500), id);
    await go(page, 'pay', 'monthly');
    await expect(page.locator('#view thead').first()).toContainText('其他加給');
    const row = page.locator('#view tbody tr', { hasText: id }).first();
    await expect(row).toContainText('NT$2,500'); await expect(row).toContainText('NT$36,500');
    await go(page, 'pay', 'calc'); await expect(page.locator('#calcForm [name="other"]')).toHaveCount(1);
  });

  test('adding an employee takes the three amounts and stores their sum as the monthly pay', async ({ page }) => {
    await openPortal(page); await setRole(page, 'hr'); await go(page, 'hr', 'emp'); await page.click('[data-newemp]');
    await expect(page.locator('#newEmp [name="salary"], [name="salary"]')).toHaveCount(0);            // 舊的單一「月薪」欄不見了
    await page.fill('[name="name"]', '測試新人'); await page.fill('[name="base"]', '30000'); await page.fill('[name="prof"]', '3000'); await page.fill('[name="other"]', '2000');
    await page.locator('form:has([name="base"]) button[type="submit"]').click();
    const r = await page.evaluate(() => { const p = STAFF[STAFF.length - 1]; return { sal: p.salary, x: payParts(p), name: empRecord(p.id).basic.name }; });
    expect(r.name).toBe('測試新人'); expect(r.sal).toBe(35000); expect(r.x).toMatchObject({ base: 30000, prof: 3000, other: 2000 });
  });
});

/* ================================================================ */
/* 11/25 會議：拆帳金額表由人資在頁面自行調整（版本、生效月份） */
test.describe('Revenue-share amounts: HR edits the pay table (25 Nov meeting)', () => {
  const csvOf = rows => '﻿' + rows.map(r => r.join(',')).join('\r\n') + '\r\n';
  const HEAD2 = ['案號', '服務項目代碼', '服務項目類別', '項目服務次數', '居服員姓名', '服務日期', '服務時間長度(分)', '項目單價', '加班類型', '居住(區)'];
  const ROWS = [HEAD2,
    ['T-1', 'BA07', '協助沐浴及洗頭', '1', '測試員甲', '2026-10-05', '60', '325', '正常班', '竹北市'],
    ['T-2', 'BA07', '協助沐浴及洗頭', '1', '測試員甲', '2026-10-06', '60', '325', '國定假日', '五峰鄉'],
    ['T-3', 'BA20', '陪伴服務', '2', '測試員乙', '2026-10-07', '30', '175', '正常班', '竹北市'],
    ['T-4', 'XX99', '未知項目', '1', '測試員乙', '2026-10-08', '30', '100', '正常班', '竹北市']];
  const open = async (page, rows = ROWS, role = 'hr') => {
    await openPortal(page); await go(page, 'svc', 'case');                                              // 預設身分可匯入；匯入後再換成要測的身分
    await page.setInputFiles('#svcFile', { name: 'oct.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(rows), 'utf8') });
    await expect(page.locator('#svcDash')).toBeVisible(); await setRole(page, role); await go(page, 'pay', 'split');
    await page.locator('#splitCfgBox summary').click();
  };
  const idx = (page, code) => page.evaluate(c => splitVers()[0].rates.findIndex(r => r.code === c), code);
  const setIn = async (page, sel, v) => { await page.locator(sel).fill(String(v)); await page.locator(sel).blur(); };
  const save = async (page, eff, note = '測試') => { await page.fill('#splitEff', eff); await page.fill('#splitNote', note); await page.click('#splitSave'); };
  const card = page => page.locator('#paySplit');

  test('the default version is exactly the 28 Oct table, so nothing changes until HR edits', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => ({ same: JSON.stringify(splitCfgRates(splitCfgFor('2026-10'))) === JSON.stringify(SPLIT_RATES), bonus: splitCfgFor('2026-10').bonus, allow: splitCfgFor('2026-10').allow, n: splitVers().length }));
    expect(r.same).toBe(true); expect(r.bonus).toEqual([[0, 19999, 0], [20000, 29999, 1000], [30000, 39999, 3000], [40000, 49999, 4000], [50000, 100000, 5000]]); expect(r.allow).toBe(600); expect(r.n).toBe(1);
  });

  test('editing an item amount and saving a new version changes pay from the effective month; earlier months keep the old version', async ({ page }) => {
    await open(page); await expect(card(page)).toContainText('拆帳薪資：NT$558');
    const i = await idx(page, 'BA07');
    await setIn(page, `[data-scr="${i}"][data-f="A"]`, 200);                                           // 計薪-A 163 → 200（假日總薪自動變 200＋32＝232）
    await expect(page.locator('#splitCfg')).toContainText('有未儲存的修改');
    await expect(card(page)).toContainText('拆帳薪資：NT$558');                                          // 還沒儲存，不影響計算
    await save(page, '2026-10');
    await expect(card(page)).toContainText('拆帳薪資：NT$632');                                          // 甲：200＋232；乙：200
    const v = await page.evaluate(() => ({ sep: splitCfgFor('2026-09').id, oct: splitCfgFor('2026-10').id, dec: splitCfgFor('2026-12').id, n: splitVers().length, by: splitVers()[1].by }));
    expect(v.sep).toBe('v0'); expect(v.oct).not.toBe('v0'); expect(v.dec).toBe(v.oct); expect(v.n).toBe(2);
    expect(v.by).toBeTruthy();                                                                          // 留修改人與時間
    await expect(page.locator('#splitCfg tbody').last()).toContainText('測試');                          // 版本紀錄有這一筆
  });

  test('bonus brackets and the remote allowance are editable too', async ({ page }) => {
    const rows = [...ROWS, ['T-9', 'BA07', '協助沐浴及洗頭', '130', '測試員甲', '2026-10-09', '60', '325', '正常班', '竹北市']];   // 甲的拆帳薪資 21,548 → 20,000 區間
    await open(page, rows);
    await expect(card(page)).toContainText('業績獎金：NT$1,000'); await expect(card(page)).toContainText('偏鄉津貼：NT$600');
    await setIn(page, '[data-sbn="1"][data-c="2"]', 1500); await setIn(page, '#splitAllow', 700);
    await save(page, '2026-10', '調整獎金與偏鄉');
    await expect(card(page)).toContainText('業績獎金：NT$1,500'); await expect(card(page)).toContainText('偏鄉津貼：NT$700');
  });

  test('a service code that is missing from the table can be added, and then it is paid', async ({ page }) => {
    await open(page); await expect(card(page)).toContainText('XX99');                                   // 「不在給付表」的提醒
    await page.click('#splitAddRow'); const n = await page.evaluate(() => state.splitDraft.rates.length);
    await setIn(page, `[data-scr="${n - 1}"][data-f="code"]`, 'XX99'); await setIn(page, `[data-scr="${n - 1}"][data-f="name"]`, '未知項目');
    await setIn(page, `[data-scr="${n - 1}"][data-f="A"]`, 50); await setIn(page, `[data-scr="${n - 1}"][data-f="B"]`, 50);
    await save(page, '2026-10', '新增 XX99');
    await expect(card(page)).toContainText('拆帳薪資：NT$608');                                          // 乙多 50（XX99 × 1）
    await expect(card(page)).not.toContainText('不在給付表');
  });

  test('a version that would break the rules cannot be saved, and the reasons are listed', async ({ page }) => {
    await open(page);
    await setIn(page, '[data-sbn="2"][data-c="0"]', 30500);                                             // 下限沒有接在前一個上限之後
    await setIn(page, '[data-scr="0"][data-f="A"]', -5);                                                // 負數
    await expect(page.locator('#splitCfg [role="alert"]')).toContainText('不能重疊或留空'); await expect(page.locator('#splitCfg [role="alert"]')).toContainText('整數');
    await page.fill('#splitEff', '2026-10'); await page.click('#splitSave');
    expect(await page.evaluate(() => splitVers().length)).toBe(1);                                      // 沒有存成新版本
    await expect(page.locator('#splitCfg [role="alert"]')).toBeVisible();
    await page.click('#splitDiscard'); await expect(page.locator('#splitCfg [role="alert"]')).toHaveCount(0);
    const dup = await page.evaluate(() => { const D = splitCfgCheck({ eff: '2026-10', rates: [{ code: 'A1', name: 'x', price: 1, priceN: 1, A: 1, aA: 0, B: 1, aB: 0, lead: 0 }, { code: 'A1', name: 'x', price: 1, priceN: 1, A: 1, aA: 0, B: 1, aB: 0, lead: 0 }], bonus: [[0, 10, 1]], allow: 600 }); return D; });
    expect(dup.join('；')).toContain('重複');
    expect(await page.evaluate(() => splitCfgCheck({ eff: '2026-10', rates: [{ code: '服務未遇', name: 'a', price: 1, priceN: 1, A: 1, aA: 0, B: 1, aB: 0, lead: 0 }, { code: '服務未遇', name: 'b', price: 1, priceN: 1, A: 1, aA: 0, B: 1, aB: 0, lead: 0 }], bonus: [[0, 10, 1]], allow: 600 }))).toEqual([]);   // 同碼別、不同名稱可以（現有的「服務未遇」兩列）
  });

  test('the effective month is required, and a draft started without picking a version begins from the version that applies to the month shown', async ({ page }) => {
    await open(page);
    await setIn(page, '#splitAllow', 650); await page.fill('#splitNote', '沒填月份'); await page.click('#splitSave');
    await expect(page.locator('#splitCfg [role="alert"]')).toContainText('生效月份'); expect(await page.evaluate(() => splitVers().length)).toBe(1);   // 沒選生效月份不能存
    await save(page, '2026-10', '十月版');                                                                 // 補上月份就能存
    await page.evaluate(() => { state.splitVerSel = null; state.splitDraft = null; render(); });          // 沒指定版本：顯示與編輯都要以「這個月（匯入檔的 10 月）套用的版本」為準
    await page.locator('#splitCfgBox').evaluate(el => { el.open = true; });
    await setIn(page, '[data-scr="0"][data-f="lead"]', 1);
    expect(await page.evaluate(() => [state.splitDraft.from === splitCfgFor('2026-10').id, state.splitDraft.allow])).toEqual([true, 650]);
  });

  test('saving with the same effective month replaces that version instead of piling up; the version list can be viewed', async ({ page }) => {
    await open(page);
    await setIn(page, '#splitAllow', 650); await save(page, '2026-10', '第一次');
    await page.locator('#splitCfgBox').evaluate(el => { el.open = true; });
    await setIn(page, '#splitAllow', 700); await save(page, '2026-10', '第二次');
    const r = await page.evaluate(() => ({ n: splitVers().length, allow: splitCfgFor('2026-10').allow, note: splitCfgFor('2026-10').note }));
    expect(r).toEqual({ n: 2, allow: 700, note: '第二次' });
    await page.locator('#splitVerSel').selectOption('v0'); await expect(page.locator('#splitAllow')).toHaveValue('600');   // 看舊版
    await setIn(page, '[data-scr="0"][data-f="A"]', 721);                                         // 從舊版開始改：草稿的其他欄位要是舊版的值（偏鄉 600），不是目前最新版的 700
    expect(await page.evaluate(() => [state.splitDraft.from, state.splitDraft.allow])).toEqual(['v0', 600]);
  });

  test('roles that can only view see the table but cannot edit or save', async ({ page }) => {
    await open(page, ROWS, 'manager');
    expect(await page.evaluate(() => payEdit())).toBe(false);
    await expect(page.locator('#splitCfg')).toContainText('只能檢視');
    await expect(page.locator('#splitAddRow')).toHaveCount(0); await expect(page.locator('#splitSave')).toHaveCount(0);
    await expect(page.locator('[data-scr="0"][data-f="A"]')).toBeDisabled();
    await page.evaluate(() => { const i = document.querySelector('[data-scr="0"][data-f="A"]'); i.disabled = false; i.value = '999'; i.dispatchEvent(new Event('change')); });
    expect(await page.evaluate(() => [splitVers()[0].rates[0].A, !!state.splitDraft])).toEqual([720, false]);   // 就算硬改欄位，程式也擋下，不會產生草稿
  });
});

/* ================================================================ */
/* 11/25 會議：勞健保試算工具（HR 輸入投保級距、加退保日期，帶出預扣金額；離職預扣用） */
test.describe('Insurance estimate tool for leavers (25 Nov meeting)', () => {
  const calc = (page, over = {}) => page.evaluate(o => insToolCalc({ from: '2026-10', to: '2026-10', labor: 30300, health: 30300, pension: 30300, dep: 1, selfPct: 3, start: '', end: '', hmode: 'full', ...o }), over);
  const openTool = async (page, role = 'hr') => { await openPortal(page); await setRole(page, role); await go(page, 'pay', 'ins'); await expect(page.locator('#insTool')).toBeVisible(); };

  test('leaves on 10/20 and starts a new job in November: months, dates, why health is charged or not, and the gap warning', async ({ page }) => {
    await openTool(page);
    const set = (k, v) => page.evaluate(([k, v]) => { insToolIn()[k] = v; render(); }, [k, v]);
    await page.evaluate(() => { Object.assign(insToolIn(), { from: '2026-09', to: '2026-11', labor: 30300, health: 30300, pension: 30300, start: '2025-03-01', end: '2026-10-20', next: '2026-11-03', hmode: 'rule' }); render(); });
    const r = await page.evaluate(() => insToolCalc(insToolIn()));
    expect(r.rows.map(x => [x.month, x.period, x.days])).toEqual([['2026-09', '09/01–09/30', 30], ['2026-10', '10/01–10/20', 20], ['2026-11', '—', 0]]);
    expect(r.rows[0].hel.ee).toBeGreaterThan(0);                                                      // 9 月：整月健保
    expect([r.rows[1].hel.ee, r.rows[1].hel.er]).toEqual([0, 0]);                                     // 10 月中退保：原雇主不收健保
    expect(r.rows[1].lab.ee).toBeGreaterThan(0);                                                      // 勞保照日數：20/30
    expect(r.rows[1].helNote).toContain('退保當月免繳'); expect(r.rows[2].helNote).toContain('不在保');
    expect(r.gap).toMatchObject({ days: 13, from: '2026-10-21', to: '2026-11-02', sameMonth: false });  // 10/21–11/02 共 13 天空窗
    await expect(page.locator('#insTool')).toContainText('13 天空窗');
    await expect(page.locator('#insTool')).toContainText('第六類');                                    // 告訴使用者怎麼銜接
    await expect(page.locator('#insTool')).toContainText('退保當月免繳');
    // 同月轉職：當月由月底在保的新雇主計收；原雇主仍不收
    await set('next', '2026-10-25');
    let r2 = await page.evaluate(() => insToolCalc(insToolIn()));
    expect(r2.rows[1].hel.ee).toBe(0); expect(r2.rows[1].helNote).toContain('同月轉職'); expect(r2.gap.sameMonth).toBe(true);
    // 10/31 月底最後一天退保：生效日算次月 1 日，整月健保仍由原雇主收；沒有空窗提醒
    await page.evaluate(() => { Object.assign(insToolIn(), { end: '2026-10-31', next: '' }); render(); });
    r2 = await page.evaluate(() => insToolCalc(insToolIn()));
    expect(r2.rows[1].hel.ee).toBeGreaterThan(0); expect(r2.rows[1].helNote).toContain('月底最後一天'); expect(r2.gap).toBe(null);
    await expect(page.locator('#insTool')).toContainText('次月 1 日');
    // 新工作加保日早於或等於退保日：沒有空窗
    await page.evaluate(() => { Object.assign(insToolIn(), { end: '2026-10-20', next: '2026-10-20' }); render(); });
    expect((await page.evaluate(() => insToolCalc(insToolIn()))).gap).toBe(null);
    await expect(page.locator('#insTool')).toContainText('沒有空窗');
  });

  test('a whole month: 30 days, with the amounts worked out by hand', async ({ page }) => {
    await openPortal(page); const r = await calc(page);
    expect(r.errs).toEqual([]); const x = r.rows[0];
    expect(x.days).toBe(30);                                                                          // 十月有 31 天，整月仍算 30 天
    expect(x.lab).toEqual({ ee: 758, er: 2651 });                                                     // 30,300 × 12.5% ＝ 3,787.5；個人 20% ＝ 757.5 → 758；雇主 70% ＝ 2,651.25 → 2,651
    expect(x.hel).toEqual({ ee: 940, er: 1466 });                                                     // 30,300 × 5.17% × 30% ＝ 470 × (1＋1 眷屬)；雇主 60% × (1＋0.56) ＝ 1,466
    expect(x.pen).toEqual({ ee: 909, er: 1818 });                                                     // 30,300 × 3% 自提；× 6% 雇主
    expect([x.ee, x.er]).toEqual([758 + 940 + 909, 2651 + 1466 + 1818]);
  });

  test('a leaver withdrawn on the 18th: labor insurance and pension by 18/30, health for the whole month by default', async ({ page }) => {
    await openPortal(page);
    const a = (await calc(page, { end: '2026-10-18' })).rows[0];
    expect(a.days).toBe(18);
    expect(a.lab).toEqual({ ee: 454, er: 1590 }); expect(a.pen).toEqual({ ee: 545, er: 1091 });          // 勞保局算法：普通事故、就保分開算再相加。個人 417.14→418＋36.36→36；雇主 1,463.49→1463＋127.26→127；勞退 909 × 0.6 ＝ 545.4；1,818 × 0.6 ＝ 1,090.8
    expect(a.hel).toEqual({ ee: 940, er: 1466 }); expect(a.ee).toBe(454 + 940 + 545);                    // 健保整月
    const b = (await calc(page, { end: '2026-10-18', hmode: 'prorate' })).rows[0]; expect(b.hel).toEqual({ ee: 564, er: 880 });   // 940 × 0.6；1,466 × 0.6 ＝ 879.6
    const c = (await calc(page, { end: '2026-10-18', hmode: 'none' })).rows[0]; expect(c.hel).toEqual({ ee: 0, er: 0 }); expect(c.ee).toBe(454 + 545);
  });

  test('enrolled part-way through the month, withdrawn on the last day, and dates outside the month', async ({ page }) => {
    await openPortal(page);
    expect((await calc(page, { start: '2026-10-10' })).rows[0].days).toBe(21);                           // 勞保局：加保日起算到月底，以 30 日計：30 − 10 ＋ 1 ＝ 21 天（不是實際的 22 天）
    expect((await calc(page, { end: '2026-10-31' })).rows[0].days).toBe(30);                             // 退保日是月底＝整月
    expect((await calc(page, { start: '2026-10-01', end: '2026-10-01' })).rows[0].days).toBe(1);         // 同一天加退保＝1 天
    const out = (await calc(page, { start: '2026-11-05' })).rows[0]; expect(out.days).toBe(0); expect([out.ee, out.er]).toEqual([0, 0]);   // 十一月才加保：十月沒有保費（健保也不收）
    expect((await calc(page, { from: '2026-02', to: '2026-02', end: '2026-02-28' })).rows[0].days).toBe(28);   // 勞保局算例：2 月 28 日退保計收 28 日（只有「整個月都在保」才是 30 日）
    expect((await calc(page, { from: '2026-02', to: '2026-02' })).rows[0].days).toBe(30);
  });

  test('several months at once: each month on its own, the totals add up, and a month after withdrawal is zero', async ({ page }) => {
    await openPortal(page);
    const r = await calc(page, { from: '2026-09', to: '2026-11', start: '2026-01-01', end: '2026-10-18' });
    expect(r.rows.map(x => x.days)).toEqual([30, 18, 0]);
    expect(r.rows[0].ee).toBe(2607); expect(r.rows[1].ee).toBe(1939); expect(r.rows[2].ee).toBe(0);
    expect(r.tot).toMatchObject({ days: 48, ee: 2607 + 1939, er: 5935 + 1590 + 1466 + 1091 });
  });

  test('days follow the BLI examples exactly (30-day basis; 31st counts as 30th; February end)', async ({ page }) => {
    await openPortal(page);
    const d = (month, start = '', end = '') => page.evaluate(a => insToolDays(...a), [month, start, end]);
    // 勞保局「保費計算說明」(一) 當月加保：加保日起算到月底
    expect(await d('2026-01', '2026-01-15')).toBe(16); expect(await d('2026-01', '2026-01-30')).toBe(1); expect(await d('2026-01', '2026-01-31')).toBe(1);
    expect(await d('2026-02', '2026-02-08')).toBe(23); expect(await d('2026-02', '2026-02-28')).toBe(3);
    // (二) 當月退保：當月 1 日起算到退保日
    expect(await d('2026-01', '', '2026-01-15')).toBe(15); expect(await d('2026-01', '', '2026-01-30')).toBe(30); expect(await d('2026-01', '', '2026-01-31')).toBe(30);
    expect(await d('2026-02', '', '2026-02-08')).toBe(8); expect(await d('2026-02', '', '2026-02-28')).toBe(28);
    // (三) 同月加退保
    expect(await d('2026-01', '2026-01-05', '2026-01-20')).toBe(16); expect(await d('2026-01', '2026-01-20', '2026-01-31')).toBe(11);
    expect(await d('2026-02', '2026-02-03', '2026-02-18')).toBe(16); expect(await d('2026-02', '2026-02-18', '2026-02-28')).toBe(11);
    expect(await d('2026-01', '2026-01-30', '2026-01-31')).toBe(1);
    expect(await d('2026-03')).toBe(30); expect(await d('2026-03', '2026-04-02')).toBe(0); expect(await d('2026-03', '', '2026-02-27')).toBe(0);
  });

  test('labor insurance rounding follows the BLI way (each item rounded on its own, 4 decimals cut)', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => ({
      six: insLab('2026-06', 11100, 6), full: insLab('2026-06', 11100, 30), one: insLab('2026-06', 1500, 1), calc: insCalc('2026-06', { labor: 11100 }).lab, zero: insLab('2026-06', 0, 30), none: insLab('2026-06', 11100, 0),
      y116: insLab('2027-02', 11100, 6) }));
    // 勞保局 115 年算例：投保薪資 11,100、6 天：個人 勞保 51.06→51、就保 4.44→4（合計 55）；單位 勞保 178.71→179、就保 15.54→16（合計 195，另加災保）
    expect(r.six).toEqual({ ee: 55, er: 195 });
    // 整月：11,100 × 11.5% × 20% ＝ 255.3→255；× 1% × 20% ＝ 22.2→22；合計 277（合併算 277.5 會變成 278）。雇主：893.55→894、77.7→78
    expect(r.full).toEqual({ ee: 277, er: 972 }); expect([r.calc.ee, r.calc.er]).toEqual([277, 972]);
    expect(r.one).toEqual({ ee: 2, er: 5 });                    // 投保薪資 1,500、1 天：個人 勞保 1.15→1、就保 0.1→小於 1 元算 1；雇主 勞保 4.025→4、就保 0.35→算 1
    expect(r.zero).toEqual({ ee: 0, er: 0 }); expect(r.none).toEqual({ ee: 0, er: 0 });
    // 116 年（普通事故 12%）：11,100 × 12% × 20% × 6/30 ＝ 53.28→53、就保 4.44→4
    expect(r.y116.ee).toBe(57);
  });

  test('health insurance follows the NHI rule by default: whole month when enrolled, nothing in the month of withdrawal (unless withdrawn on the last day)', async ({ page }) => {
    await openPortal(page);
    const h = async over => { const r = (await calc(page, { hmode: 'rule', ...over })).rows[0]; return [r.hel.ee, r.hel.er]; };
    const whole = [940, 1466];
    expect(await h({})).toEqual(whole);                                                   // 整月在保
    expect(await h({ start: '2026-10-10' })).toEqual(whole);                              // 加保當月：整月，不按日數
    expect(await h({ end: '2026-10-18' })).toEqual([0, 0]);                               // 退保當月免繳
    expect(await h({ end: '2026-10-31' })).toEqual(whole);                                // 月底最後一天退保：生效日算次月 1 日，仍收整月
    expect(await h({ end: '2026-10-30' })).toEqual([0, 0]);                               // 30 日不是 10 月最後一天
    expect(await h({ from: '2026-02', to: '2026-02', end: '2026-02-28' })).toEqual(whole);   // 2 月的最後一天是 28 日
    expect(await h({ start: '2026-10-05', end: '2026-10-18' })).toEqual([0, 0]);         // 同月加退保（待向健保署確認）
    expect(await h({ start: '2026-11-05' })).toEqual([0, 0]);                             // 還沒加保
    const old = (await calc(page, { hmode: 'full', end: '2026-10-18' })).rows[0]; expect([old.hel.ee, old.hel.er]).toEqual(whole);   // 舊算法還在選單裡
    const multi = await calc(page, { from: '2026-09', to: '2026-11', start: '2026-01-01', end: '2026-10-18', hmode: 'rule' });
    expect(multi.rows.map(x => x.hel.ee)).toEqual([940, 0, 0]);
    const ui = await page.evaluate(() => insToolDefault().hmode); expect(ui).toBe('rule');
  });

  test('occupational-injury salary follows the BLI rule: floor 29,500, cap 72,800, same as labor in between, higher pay entered separately', async ({ page }) => {
    await openPortal(page);
    const r = await page.evaluate(() => { state.insOcc = { O1: { industry: 0.002 } }; const f = (labor, occSalary) => insCalc('2026-06', { labor, unitId: 'O1', occSalary }).occ;
      return { low: f(11100), edge: f(28590), min: f(29500), mid: f(30300), top: f(45800), hi: f(45800, 60000), cap: f(45800, 90000), floor: f(45800, 20000), none: f(0), base: [insOccBase(11100), insOccBase(30300), insOccBase(45800, 72800)] }; });
    expect(r.low).toMatchObject({ base: 29500, er: 59 });          // 勞保 11,100–28,590 → 災保自動帶 29,500（× 0.2% ＝ 59）
    expect(r.edge).toMatchObject({ base: 29500, er: 59 });
    expect(r.min).toMatchObject({ base: 29500, er: 59 }); expect(r.mid).toMatchObject({ base: 30300, er: 61 });   // 29,500–45,800 同一薪資
    expect(r.top).toMatchObject({ base: 45800, er: 92 });          // 45,800 × 0.2% ＝ 91.6
    expect(r.hi).toMatchObject({ base: 60000, er: 120 }); expect(r.cap).toMatchObject({ base: 72800, er: 146 }); expect(r.floor.base).toBe(29500);   // 另外填的災保薪資：上限 72,800、下限 29,500
    expect(r.none).toMatchObject({ base: 0 }); expect(r.base).toEqual([29500, 30300, 72800]);
    const e = await page.evaluate(() => { state.insOcc = {}; return insCalc('2026-06', { labor: 11100, unitId: 'O1' }).occ; }); expect(e).toMatchObject({ rate: null, er: null });   // 沒填費率仍是「待設定」
  });

  test('problems are explained instead of giving a wrong number', async ({ page }) => {
    await openPortal(page);
    expect((await calc(page, { labor: 0, health: 0, pension: 0 })).errs.join()).toContain('至少要選一種投保級距');
    expect((await calc(page, { start: '2026-10-20', end: '2026-10-10' })).errs.join()).toContain('退保日期不能早於加保日期');
    expect((await calc(page, { from: '2026-10', to: '2026-09' })).errs.join()).toContain('結束月份不能早於開始月份');
    expect((await calc(page, { from: '2026-01', to: '2028-12' })).errs.join()).toContain('最多試算 24 個月');
    expect((await calc(page, { from: '', to: '' })).errs.join()).toContain('起訖月份');
    const r = await calc(page, { dep: 99, selfPct: 99 }); expect([r.rows[0].hel.ee, r.rows[0].pen.ee]).toEqual([470 * 4, 1818]);   // 眷屬最多 3 口（＋本人 4 份）、自提最多 6%
  });

  test('typing a monthly pay picks the matching grades; the page shows the result and exports it', async ({ page }) => {
    await openTool(page);
    await page.fill('[data-instool="salary"]', '36000'); await page.locator('[data-instool="salary"]').blur();
    await expect(page.locator('[data-instool="labor"]')).toHaveValue('36300'); await expect(page.locator('[data-instool="health"]')).toHaveValue('36300');   // 36,000 落在 36,300 這一級
    await page.selectOption('[data-instool="labor"]', '30300'); await page.selectOption('[data-instool="health"]', '30300'); await page.selectOption('[data-instool="pension"]', '30300');
    await page.fill('[data-instool="dep"]', '1'); await page.locator('[data-instool="dep"]').blur(); await page.fill('[data-instool="selfPct"]', '3'); await page.locator('[data-instool="selfPct"]').blur();
    await page.fill('[data-instool="from"]', '2026-10'); await page.locator('[data-instool="from"]').blur(); await page.fill('[data-instool="to"]', '2026-10'); await page.locator('[data-instool="to"]').blur();
    await page.fill('[data-instool="end"]', '2026-10-18'); await page.locator('[data-instool="end"]').blur();
    await expect(page.locator('#insTool')).toContainText('個人負擔合計（預扣）：NT$999'); await expect(page.locator('#insTool')).toContainText('雇主負擔合計：NT$2,681');
    await page.evaluate(() => { window.__t = null; saveBlob = (b) => { window.__t = b.arrayBuffer().then(a => new TextDecoder().decode(new Uint8Array(a))); }; });
    await page.click('#insToolXlsx'); const x = await page.evaluate(() => window.__t);
    for (const w of ['勞健保試算', '估算，不是扣款', '投保日數', '999']) expect(x).toContain(w);
  });

  test('the form shows a problem instead of a table, and the tool is available only where the payroll pages are', async ({ page }) => {
    await openTool(page);
    await page.selectOption('[data-instool="labor"]', '0'); await page.selectOption('[data-instool="health"]', '0'); await page.selectOption('[data-instool="pension"]', '0');
    await expect(page.locator('#insTool [role="alert"]')).toContainText('至少要選一種投保級距'); await expect(page.locator('#insToolXlsx')).toHaveCount(0);
    await setRole(page, 'employee');
    expect(await page.evaluate(() => { const m = MODULES.find(x => x.id === 'pay'); return tabAllowed(m, m.tabs.find(t => t.id === 'ins')); })).toBe(false);
  });
});

/* ================================================================ */
/* 11/25 會議：月薪制津貼清冊（範本預設督導與 A 個管、其他人用選單加入；項目含「其他」） */
test.describe('Monthly pay: allowance roster (25 Nov meeting)', () => {
  const csv = rows => '﻿' + rows.map(r => r.join(',')).join('\r\n') + '\r\n';
  const BH = ['公司別', '部門別', '姓名', '工號', '獎金類別', '數量', '金額', '說明'];
  const goMonthly = async (page, role = 'hr') => { await openPortal(page); await setRole(page, role); await go(page, 'pay', 'monthly'); };
  const tpl = async page => { await page.evaluate(() => { window.__t = null; saveBlob = (b, n) => { window.__t = b.arrayBuffer().then(a => new TextDecoder().decode(new Uint8Array(a))); }; }); await page.click('#bonusTpl'); return page.evaluate(() => window.__t); };

  test('the template starts with the home-care supervisors and the A-unit case managers only', async ({ page }) => {
    await goMonthly(page);
    const r = await page.evaluate(() => { const m = payDefault(), R = bonusRoster(m), want = STAFF.filter(x => onRoster(x, m) && !isHourlyPay(x) && ['sup', 'cm'].includes(x.title)).map(x => x.id).sort(); return { def: R.def.map(x => x.id).sort(), want, titles: [...new Set(R.def.map(x => x.title))].sort(), restHasDay: R.rest.some(x => x.id === 'A004'), defHasDay: R.def.some(x => x.id === 'A004') }; });
    expect(r.def.length).toBeGreaterThan(0); expect(r.def).toEqual(r.want); expect(r.titles.every(x => ['sup', 'cm'].includes(x))).toBe(true);
    expect(r.defHasDay).toBe(false); expect(r.restHasDay).toBe(true);                                       // 日照人員不在預設名單，但可以用選單加入
    const text = await tpl(page); expect(text).not.toContain('A004');
    for (const id of r.def) expect(text).toContain(id);
    await expect(page.locator('#monthlyImp')).toContainText('居家服務督導與 A 個管');
  });

  test('HR adds anyone else from the dropdown and removes them again; the template follows', async ({ page }) => {
    await goMonthly(page);
    await page.selectOption('#bonusAddSel', 'A004'); await page.click('#bonusAdd');
    await expect(page.locator('#monthlyImp')).toContainText('A004'); await expect(page.locator('#monthlyImp')).toContainText('另加 1 位');
    expect(await tpl(page)).toContain('A004');
    expect(await page.evaluate(() => [...document.querySelectorAll('#bonusAddSel option')].some(o => o.value === 'A004'))).toBe(false);   // 已加入的人不會再出現在選單
    await page.click('[data-bonusdel="A004"]');
    expect(await tpl(page)).not.toContain('A004'); await expect(page.locator('#monthlyImp')).not.toContainText('另加');
    await page.evaluate(() => { state.bonusExtra = ['A004', 'A004']; render(); });
    expect(await page.evaluate(() => bonusRoster(payDefault()).picked.length)).toBe(1);                      // 重複的只算一次
  });

  test('view-only roles cannot add people, and an employee who left is not offered', async ({ page }) => {
    await goMonthly(page, 'manager');
    await expect(page.locator('#bonusAddSel')).toHaveCount(0); await expect(page.locator('#bonusAdd')).toHaveCount(0); await expect(page.locator('#bonusTpl')).toBeVisible();
    await setRole(page, 'hr');
    const r = await page.evaluate(() => { const s = STAFF.find(x => !isHourlyPay(x) && x.status === 'active' && !['sup', 'cm'].includes(x.title)); s.status = 'left'; s.statusSince = '2026-01-01'; return { id: s.id, offered: bonusRoster(payDefault()).rest.some(x => x.id === s.id) }; });
    expect(r.offered).toBe(false);
  });

  test('the handlers refuse changes from a role that cannot edit, even if the buttons were still on the page', async ({ page }) => {
    await goMonthly(page);
    await page.selectOption('#bonusAddSel', 'A004'); await page.click('#bonusAdd');
    await page.evaluate(() => { state.role = 'manager'; });                                              // 換成只能檢視的身分，但不重畫畫面：舊按鈕還在
    await page.click('[data-bonusdel="A004"]');
    expect(await page.evaluate(() => state.bonusExtra)).toEqual(['A004']);                              // 移除被擋下
    const other = await page.evaluate(() => bonusRoster(payDefault()).rest[0].id);
    await page.evaluate(i => { state.bonusExtra = ['A004']; const s = document.getElementById('bonusAddSel'); if (s) { s.value = i; } }, other);
    await page.evaluate(() => { document.getElementById('bonusAdd') && document.getElementById('bonusAdd').click(); });
    expect(await page.evaluate(() => state.bonusExtra)).toEqual(['A004']);                              // 加入也被擋下
  });

  test('“其他” and “獎勵獎金” rows are paid as their own lines; the old name still imports; rows with problems are reported', async ({ page }) => {
    await goMonthly(page); const month = await page.evaluate(() => payDefault());
    await page.setInputFiles('#bonusFile', { name: 'roster.csv', mimeType: 'text/csv', buffer: Buffer.from(csv([BH,
      ['誠馨協會', '日照', '甲', 'A004', '獎勵獎金', '', '3000', ''],
      ['誠馨協會', '日照', '甲', 'A004', '其他', '', '800', '夜間支援'],
      ['誠馨協會', '日照', '甲', 'A004', '其他', '', '200', '夜間支援'],                 // 同一個說明不重複寫
      ['誠馨協會', '日照', '甲', 'A004', '其他', '', '100', '代班'],
      ['誠馨協會', '日照', '乙', 'A005', '激勵獎金', '', '500', ''],                    // 舊稱
      ['', '', '', 'A004', '其他', '', '', '沒填金額'],
      ['', '', '', 'A004', '其他', '', '-5', '負數']]), 'utf8') });
    await expect(page.locator('#monthlyImp')).toContainText('已匯入獎金：5 筆'); await expect(page.locator('#monthlyImp')).toContainText('2 列有問題');
    const r = await page.evaluate(m => { const c = calcPay('A004', m), o = c.lines.find(l => l.zh === '其他津貼'), d = calcPay('A005', m); return { lines: c.lines.map(l => l.zh + ':' + l.amt), note: o && o.formula, old: d.lines.map(l => l.zh + ':' + l.amt) }; }, month);
    expect(r.lines).toContain('獎勵獎金:3000'); expect(r.lines).toContain('其他津貼:1100');               // 800 + 200 + 100
    expect(r.note).toBe('津貼清冊匯入：夜間支援；代班');                                                    // 說明合併、不重複
    expect(r.old).toContain('獎勵獎金:500');
    await expect(page.locator('#monthlyImp')).toContainText('其他');
  });

  test('the template explains every item, including “其他”, and uses the new name', async ({ page }) => {
    await goMonthly(page);
    const text = await tpl(page);
    for (const s of ['訪案津貼', '超案獎金', '獎勵獎金', '其他', '說明欄寫原因', '請先在 Portal 的選單加入']) expect(text).toContain(s);
    expect(text).not.toContain('激勵獎金');
  });
});
