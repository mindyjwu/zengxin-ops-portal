# 誠馨日照 Ops Portal — Role-Based Testing Plan

Manual test plan for `ltc-portal.html`. Each check names the automated test in
`__tests__/portal.e2e.test.js` that covers it, if one exists. Checks marked
**manual** have no automated coverage yet.

Run the automated suite with `npm run test:e2e`. If your machine's Chromium
build doesn't match the one Playwright expects, point `PW_CHROMIUM_PATH` at it
(see `playwright.config.js`), and set `LANG=C.UTF-8` so Chinese download
filenames come through.

## Test Objectives
Verify that the four built roles correctly restrict or allow:
- Sensitive employee data (pay, bank account, national ID, contact details, insurance)
- Cross-company data visibility (data scope: 誠馨、誠芯、牛津 and 共用行政)
- Leave, overtime and missed-punch approvals
- Payroll and CSV exports
- Employee self-service (私人秘書): own attendance, forms, payslips and nothing else

---

## Test Data

The prototype has no login and no database. All data is fictional and lives in
browser memory, so **reloading the page resets everything**. Staff names are
generated demo data.

The demo date defaults to **2026-10-07**. Add `?demoDate=YYYY-MM-DD` to change
it; the automated tests open the page with `?demoDate=2026-09-08`, so the
request IDs and dates below refer to that date.

The content is based only on the 9/20 meeting minutes, the 15-page requirements
deck, the v2.0 spec and decisions the owner gave directly. All three companies
are in greater Hsinchu and work the same way. 彰化 and 台中 are listed only as
a future expansion idea.

| Unit | ID | Staff |
|------|----|-------|
| 共用行政 (shared admin) | HQ | 6 (H001–H006) |
| 誠馨 | O1 | 10 (A001–A010) |
| 誠芯 | O2 | 9 (B001–B009) |
| 牛津 | O3 | 3 (C001–C003) |
| **Total** | | **28** |

---

## Roles & Permissions Matrix

Switch roles with the **身分 / Role** selector (`#roleSel`) at the top of every page.

| | 系統管理員 System Admin (`admin`) | 人資 HR (`hr`) | 管理者（日照主管）Manager (`manager`) | 一般員工 Employee (`employee`) |
|---|---|---|---|---|
| Persona | H005, 共用行政 | H003, 共用行政 | A001, 日照主管 at 誠馨 | A004, 照服員 at 誠馨 |
| Data scope | All companies | All companies | 誠馨 only (all if the assumption toggle is ON) | Own records only; announcements and directory for 誠馨 |
| 私人秘書 My Desk (own calendar, forms, payslips) | ✅ | ✅ | ✅ | ✅ (lands here) |
| Back office (人事、權限、文件、線上申請、業務資料整合、報表) | ✅ | ✅ | ✅ | Hidden |
| See pay, band, bank account | ❌ | ✅ | ❌ | Own payslip only |
| Full national ID | ❌ (masked, last 3 shown) | ✅ | ❌ (masked) | Own, masked |
| Contact details (mobile, address, emergency) | ✅ | ✅ | ❌ | Own only |
| Edit personnel file | ✅ | ✅ | ❌ | ❌ |
| Add performance appraisal | ✅ | ✅ | ✅ | ❌ |
| Approve leave / overtime / punch fixes / other forms | ❌ | ✅ | ✅ | ❌ |
| HR countersign (final approval) | ❌ | ✅ | ❌ | ❌ |
| Post announcements | All companies | All companies | Own company only | ❌ |
| Payroll module | Hidden | ✅ | Hidden | Hidden |
| Settings (系統設定) | ✅ | Hidden | Hidden | Hidden |
| Permission matrix (權限與範圍) | Full matrix, editable | Own column, read-only | Own column, read-only | Hidden |
| Payroll (financial) CSV export | ❌ | ✅ | ❌ | ❌ |
| Other CSV exports | ✅ (all companies) | ✅ (all companies) | ✅ (誠馨 only) | ❌ |

The **假設 / Assumption: 管理者可跨公司查看** button (`#assumeBtn`) is a discussion
toggle: when it is ON, the manager reads all three companies. The page header
shows a **目前公司** chip naming the company in view. It is hidden for the
employee role, whose scope never widens. In every role, nobody can approve their
own request.

The deck's role matrix (p.6) also lists 老闆, 教育訓練專員 and 會計. They are
shown on 原型說明 › 角色與權限 but not built, and don't appear in the role selector.

---

## Testing Procedure

### Phase 1: Shell & Data Scope

#### Test 1.1: Shell
- [ ] The page loads with 誠馨日照 branding, as `admin` — *Shell & role switching › loads with brand…*
- [ ] The role selector offers only admin, hr, manager and employee — *…role selector offers only the built roles*
- [ ] The **目前視角 / Viewing as** chip changes with the role — *…switching role updates the persona chip*
- [ ] HR shows four tabs: 員工資料, 我的工時, 出勤管理, 請假審核 — *…HR module exposes its four tabs*
- [ ] The top bar (身分, 公司, 假設 switch, 導覽, 使用指南, language) stays on one line at desktop widths in both languages: the other language folds away as the window narrows (all bilingual text below 1900 px, labels below 1450 px) — *…the top bar stays on a single line…*

#### Test 1.1b: Settings & permission matrix
- [ ] 系統設定 is in the nav for admin only (not hr, manager or employee) — *Settings & permission matrix › settings is in the nav for admin only*
- [ ] Switching to hr while on 系統設定 returns to 原型說明 — *…switching away from admin while on settings…*
- [ ] admin sees all four role columns with 36 editable checkboxes (the payroll row follows 查看薪資); admin's own 管理角色與權限 and 使用管理後台 boxes are disabled; employee has no 管理後台 — *…admin sees the full matrix…*
- [ ] hr and manager see only their own column, read-only, and can still open 待決議題 — *…sees only their own column…*
- [ ] Granting manager 查看薪資 makes pay and Payroll appear for manager; 還原預設 removes them again — *…a change made by admin takes effect…*

#### Test 1.2: Data scope (HR › 員工資料)
- [ ] admin and hr see all 28 employees — *Data scope › admin and hr see all 28 employees*
- [ ] manager sees only the 10 誠馨 staff; the company filter is disabled; a note says 18 records are hidden — *…manager sees only O1 staff…*
- [ ] With the assumption toggle ON, manager sees all 28 and the filter is enabled — *…assumption toggle opens the manager…*
- [ ] admin filtering to 誠芯 shows 9 employees — *…office filter narrows admin…*
- [ ] manager's 出勤管理 and 請假審核 show only 誠馨 — *…manager attendance and leave views are limited to O1*

#### Test 1.3: Announcements, org chart, directory (公告欄)
- [ ] Board: the posts come from the meeting minutes and the spec (A01–A08); admin sees all of them; manager sees the all-company posts plus 誠馨's — **manual**
- [ ] Board: admin and hr get **發布公告** (all companies); manager gets **發布本公司公告** (own company) — **manual**
- [ ] Calendar: only the 9/20 meeting, the 9/27 and 9/30 due items, the 9/30 meeting, the 10/15 Renbao / MOHW due date and the 10/31 MVP target — **manual**
- [ ] Org chart: columns for 共用行政 and each company, grouped by department; for manager, other companies show their supervisors dimmed plus a count of the rest — **manual**
- [ ] Directory: manager sees 10 / 28, with mobile numbers locked (僅人資／管理員) — **manual**

#### Test 1.4: Employee role & 私人秘書 (My Desk)
Modelled on the 104 企業大師「私人秘書」employee page: 首頁 / 表單 / 查詢 / 課程.
- [ ] Switching to employee lands on 私人秘書 › 首頁; the nav holds only 原型說明, 私人秘書 and 公告欄; the assumption toggle is gone — *Employee role & 私人秘書 › employee lands on 私人秘書…*
- [ ] The month calendar shows 正常 / 遲到 / 未打卡 / 請假 / 例假日 / 休息日 / 國定假日 per day with punch times, 尚未打卡 today, and 審核中 on days with a pending form — *…home calendar shows each day's status…*
- [ ] 未簽核表單 reads 太好了！您目前沒有待處理事項 for an employee; 追蹤表單 lists their open forms (L242, OT31) — *…nothing to sign and tracks their own open forms*
- [ ] 抽單 on a pending leave marks it 已抽單 — *…withdrawing a pending leave closes it*
- [ ] Clicking a day and 請假單 opens the leave form for that date — *…clicking a calendar day prefills the leave form…*
- [ ] 公出差旅單: employee files → manager approves (from 私人秘書 › 表單簽核) → HR countersigns → 已核准 — *…off-site form goes through director approval and HR countersign*
- [ ] 銷假單 on approved leave L236: manager → HR → L236 shows 已銷假 — *…cancelling approved leave marks it cancelled…*
- [ ] 文件證明申請單 goes straight to HR (待人資複核); the manager never sees it — *…certificate requests skip the director…*
- [ ] 查詢 › 薪資袋 lists only paid months (06–08), matches the payroll figure, and shows no employer-cost lines — *…payslip shows the employee's own paid months…*
- [ ] 部屬資料 (部屬出勤資料, 部屬工作日誌) appears only for approvers; the 誠馨 manager sees 6 day care reports — *…only approvers get the 部屬資料 look-ups*
- [ ] 同事今天請假或公出嗎？ shows only the names of colleagues at the same company who are out — no title, leave or off-site, leave type or approval status — *…who-is-out shows only colleagues' names*
- [ ] 批次忘刷 files one 忘刷申請單 per ticked day — *…batch missed punches files one correction per ticked day*
- [ ] 預先加班單, 勞健保證明申請單, 表單通知, 保險費, 所得稅, 人事資料, 年度假勤, 公司規章下載 and 課程 render and submit without errors — **manual**
- [ ] At 390px width the calendar fits the screen with no sideways scrolling — **manual**

---

### Phase 2: Salary Visibility & Personnel File

#### Test 2.1: Employee table (HR › 員工資料)
- [ ] hr sees 月薪 amounts (A003 = NT$58,000) — *Salary visibility › hr sees monthly pay*
- [ ] admin and manager see 🔒 僅人資可見 and no NT$ amounts — *…admin / manager sees the lock instead of pay*

#### Test 2.2: Personnel-file drawer (click an employee row)
The drawer has six sections: 概要, 基本與金融資料, 任職與薪資歷程, 勞健保資料, 資格與契約, 績效與文件.
- [ ] Every section opens and the drawer closes with ✕ — *Personnel file drawer › every section renders…*
- [ ] **hr:** full national ID, pay, bank account, pay history and insurance grades are shown — *…hr sees full ID, pay…*
- [ ] **admin:** national ID masked (•••, last 3 shown), contact details shown, bank account locked, pay-history bands shown as •••, insurance premiums locked — *…admin gets contact details but masked ID…*
- [ ] **manager:** mobile and address restricted (受限); bank account locked — *…manager cannot see contact details or pay*
- [ ] **manager, out of scope:** opening a 誠芯 person from the org chart shows the position only, a 不在您目前的資料範圍內 note, and no section buttons — *…manager opening an out-of-scope person…*
- [ ] **admin / hr:** 編輯 on 基本與金融資料 saves changes for this browser session — **manual**
- [ ] **manager:** no 編輯 button; 新增考核 is available under 績效與文件 — **manual**

---

### Phase 3: Leave Approval Workflow (HR › 請假審核)

Flow: **待主管簽核 (pending) → 待人資複核 (countersign) → 已核准 (approved)**, or 已駁回 (rejected).

- [ ] manager approves L241 → it moves to 待人資複核 and shows 🔒 待人資處理; hr countersigns → 已核准 — *Leave approval flow › pending → countersign → approved*
- [ ] manager rejects L242 → 已駁回 — *…reject ends the request*
- [ ] admin sees 🔒 無簽核權限 with no buttons — *…admin has no approval rights*
- [ ] hr files a leave request, then sees it locked as 本人申請 — *…an approver cannot sign their own request*
- [ ] Overtime and missed-punch requests go through the same approve / countersign steps — **manual**

---

### Phase 4: My Hours (HR › 我的工時)

Shifts: 白班 (day) 08:00–17:00 with a 12:00–13:00 lunch; 小夜 (evening) 16:00–00:00, 8 h straight
with no lunch deduction. There is no 大夜 (overnight) shift at present: `NIGHT_SHIFT = false` in
`ltc-portal.html` keeps it off the roster, and setting it to `true` brings back 00:00–08:00 with its
leave and allowance rules. Only nurses and care attendants
outside 共用行政 rotate; HQ staff and every other title always work day shifts. 1 day = 8 h; minimum
leave unit 0.5 h.

- [ ] Clock in at 08:00 and out at 17:30 → today's row shows 白班 and 8.5 h — *My Hours › clock in and out…*
- [ ] Clocking in and out in the same minute shows no hours (—), not 24 h — *…clocking in and out in the same minute counts 0 h…*
- [ ] Punch records show a 班別 column. None of the management roles works rotating shifts, so My Hours shows 白班 for them; the employee role (A004) rotates and its 私人秘書 calendar shows evening shifts — **manual**
- [ ] Leave: the 上午 4h and 下午 4h quick picks each compute 4 h; submitting creates a pending request — *…half-day leave computes 4 h…*
- [ ] Rotating staff (nurses and care attendants outside 共用行政) get start and end times from 00:00 to 24:00, the start date's shift, and 整班 / 前半班 / 後半班 quick picks that fill in that day's shift: on a day shift, 整班 = 08:00–17:00; on an evening day, 後半班 = 20:00–24:00 (4 h). 2026-08-27, formerly an overnight shift, is now a day shift. The test points admin's persona at B003 — *…rotating staff can request leave for evening shifts; there is no overnight shift*
- [ ] Overtime: 17:00–19:00 = 2 h, 17:00–20:30 = 3.5 h, 22:00–02:00 = 4 h (crosses midnight) — *…overtime hours compute…*
- [ ] Balance (admin, H005): annual leave 120 h entitlement, 4 h used, 116 h left; comp time 4 h; a pending 4 h request leaves 112 h — *…balance tab reflects entitlement…*
- [ ] Overtime over the 46 h monthly cap is refused — **manual**
- [ ] 出勤異常 lists exceptions and links to 補打卡 or 補請假 — **manual**
- [ ] 工作日誌 entries appear in the attendance and personnel CSVs — **manual**

---

### Phase 5: Payroll (薪資計算, hr only)

- [ ] The Payroll module appears in the menu for hr only — **manual**
- [ ] Switching from hr to another role while on Payroll returns to 原型說明 — **manual**
- [ ] 薪資試算 excludes requests that aren't approved yet and says how many — **manual**
- [ ] Shift allowance: NT$200 per evening shift (NT$400 per overnight shift once one opens). For B003 in 2026-08 (5 evening shifts), the breakdown shows NT$1,000 and no 大夜 line, and the overtime hourly base becomes (58,500 + 1,000) ÷ 240 = 247.92 — *Payroll night-shift allowance › rotating nurse is paid per evening shift…*
- [ ] No overnight shift appears in any month's roster, and the calculator hides the 大夜 fields — *…no overnight shifts are rostered…*
- [ ] Day-shift staff (H003) get no allowance lines — *…day-shift staff get no allowance*
- [ ] The calculator adds the allowance per shift, and the allowance can be excluded from the overtime base — *…calculator adds allowance per shift…*
- [ ] For a part-time worker the allowance is also in the overtime rate: (160 h × 200 + 800) ÷ 160 h = 205 per hour — *…calculator includes a part-timer's allowance in their OT rate*
- [ ] With `NIGHT_SHIFT` switched on, leave is counted against the shift worked that day: on B003's 2026-08-27 overnight shift, 00:00–08:00 or a full-day 08:00–17:00 request is 8 h; on the 2026-08-21 evening shift, 13:00–17:00 is 1 h — *…leave is counted against the evening or overnight shift…*
- [ ] Partial leave on an evening or overnight shift keeps that shift's allowance; only a full-shift leave removes it — *…partial leave on an overnight shift keeps the allowance*
- [ ] Open B003's payslip for 2026-08: the 小夜 row lists the shift dates, and late minutes follow each shift's start time — **manual**
- [ ] The payroll CSV has 小夜班次, 夜班津貼 and 發薪方式 columns, and no 大夜班次 column while there is no overnight shift — *Cash pay… › payroll CSV has a pay-method column…*
- [ ] Cash pay: A007 and B006 (no salary account) show 現金發放 in the register; the 現金發放 tile totals their net pay; 現金發薪簽收清冊 lists them with signature columns and exports as `現金發薪簽收清冊_<月份>.csv` — *Cash pay… › payroll run lists cash-paid staff…*
- [ ] HR can switch an employee to 現金發放 under 薪資帳戶 in the personnel file, and they then appear on the cash list — *…HR can switch an employee to cash…*
- [ ] The employee's 薪資袋 says 匯入薪資帳戶 (masked account) or 現金發放：發薪日至人資領取並簽收 — *…the employee's payslip says how they are paid*
- [ ] A warning shows when the labor insured salary is below the bracket for regular pay including the allowance — **manual**
- [ ] 薪資計算機 shows the formula for every line — **manual**
- [ ] 版本與覆核: save version → submit → approve (locks the month) or return; unlock to recalculate — **manual**

---

### Phase 6: Reports Export (報表匯出)

- [ ] Attendance, personnel, leave and payroll CSVs download as `<報表名>_<月份>.csv` with a UTF-8 BOM and the expected header row; every report has both 員工編號 and 姓名 — *CSV exports › … report downloads with a BOM and header*; *Updates from the 9/30 meeting › every report lists both…*
- [ ] With 匯出格式 set to Excel, the same reports download as `.xlsx` (a real zip with the workbook parts; employee numbers stay text, counts stay numbers) — *Updates from the 9/30 meeting › reports can be downloaded as a real Excel…*
- [ ] Changing the month changes the filename and the rows — *…month selector changes filename and content*
- [ ] Personnel CSV: 薪資 is 受限 for admin and numeric for hr — *…personnel report masks salary…*
- [ ] admin and manager see 🔒 僅人資可匯出薪資資料 instead of the payroll export — *…cannot export the payroll (financial) report*
- [ ] manager's exports contain only O1 staff — *…manager exports contain only O1 staff*
- [ ] An approval made in the session shows up in the leave CSV — *…leave report reflects an approval…*

---

### Phase 7: UI

- [ ] The 中文 / EN buttons switch the primary language; the other language stays as a secondary line — **manual**
- [ ] Layout is readable at 1920px, 768px and 375px widths — **manual**

---

### Phase 8: Cross-Role Scenario

1. As **admin**, file a half-day leave in 我的工時.
2. Switch to **hr**, open 請假審核, and approve it. (manager can't: the request is from HQ, outside O1.)
3. Still as **hr**, countersign it → 已核准.
4. Switch back to **admin** and check 假別餘額: the hours move from pending to used.
5. As **hr**, open Payroll, pick month 2026-09 (it defaults to 2026-08), and confirm the approved leave is counted.

This flow is **manual** end to end; its individual steps are covered by the tests above.

---

### Phase 9: Grounded content, walkthroughs and user guide

- [ ] Payroll (薪資試算), 出勤管理 and 報表匯出 open on the month of the demo date (2026-10 by default; 2026-09 with `?demoDate=2026-09-08`) — *Grounded content › payroll, attendance and reports open on the month of the demo date*
- [ ] Opening the page without `demoDate` shows 2026-10-07; 9/25 中秋節 and 9/28 孔子誕辰紀念日 are days off with no punches — *Grounded content › without a demoDate the demo date is 2026-09-29…*
- [ ] The company filter lists 誠馨, 誠芯 and 牛津; the 目前公司 chip follows the filter and shows 誠馨 for the manager — *…three companies in greater Hsinchu…*
- [ ] No module or tab, in any role, shows removed unsourced content (竹北／竹東日照中心, 康禾, 營運長, 執行長, 評鑑準備, 流感疫苗, 仁仁, 院長, 住民) — *…no page shows the removed, unsourced content*
- [ ] 文件管理 › 會議紀錄 shows the 9/20 minutes; 系統設定 links to https://pro.104.com.tw/ and lists 居服個案管理系統（仁寶）; choosing 拆帳制 in the calculator shows the rules-pending note — *…meeting minutes, existing-system links and the revenue-share pay system*
- [ ] Mid-year review: as manager, 私人秘書 › 查詢 › 部屬績效考核 shows 期中考核 0 / 6; 填寫期中考核 for A003 opens 績效與文件 with the add form; saving 期中考核（上半年） makes it 1 / 6 and marks A003 已完成 — *…a manager fills in a mid-year review…*
- [ ] `?tour=leave` switches to the employee role and highlights the leave form; 下一步 walks every step and the last one closes the card — *…a walkthrough switches role and page…*
- [ ] Every step of all 9 walkthroughs (clock, leave, slip, approve, perf, ann, pay, hr, admin) highlights exactly one element — *…every walkthrough step finds what it points at*
- [ ] guide.html links only to walkthroughs that exist — *…the user guide links only to walkthroughs that exist*
- [ ] guide.html reads well in light and dark mode and at 390px width — **manual**

---

### Phase 10: Updates from the 9/30 meeting

- [ ] 文件管理 › 會議紀錄 shows the 9/30 notes (statuses, tenure, 104, case system, storage), the next meeting on 10/7 11:30 and the follow-ups; the 9/20 notes are still there; the calendar has a 10/7 event — *…the minutes page holds the 9/30 notes…*
- [ ] 原型說明 › 範圍與進展 lists the 9/30 decisions with their source, where they are in the prototype, and a status — *…decisions page lists the 9/30 decisions…*
- [ ] 文件管理 › 104 功能對照 compares 104 functions item by item (in prototype / partly / not in prototype / not enabled in 104) and lists 104 job types against the prototype's titles, flagging the ones that differ — *…104 comparison tab…*
- [ ] 員工資料 shows 在職狀態: B009 留職停薪 (from 2026-08-01), C003 離職 (from 2026-09-15), everyone else 在職; the tile counts them — *…employment status: three kinds…*
- [ ] 薪資試算 leaves out unpaid-leave and resigned staff from the effective month, and says so (B009 is in 2026-07 but not 2026-08; C003 is in 2026-08 but not 2026-09) — *…drop out of payroll from the effective month*
- [ ] HR changes a status under 概要 › 變更在職狀態; the history gets an entry and the person drops out of payroll from that month — *…HR changes a status…*
- [ ] Personnel file: second emergency contact (optional; A002 has one, A003 does not), first contact required when editing, license upload field, 教育訓練記錄 and an add form — *…two emergency contacts, license upload and training records*; *…the first emergency contact is required…*
- [ ] `?tour=hr` highlights each of its three steps — *…the HR walkthrough finds its targets*
- [ ] Banned-word scan: 院長 appears only on the minutes page and the roles page, where the 9/30 notes are quoted — *Grounded content › no page shows the removed, unsourced content*
- [ ] Excel files open in a real spreadsheet program — **manual** (checked with openpyxl only)

### Phase 11: Updates from the 7 Oct meeting (third meeting)

- [ ] 會議紀錄 shows the official minutes of the third meeting first: name, 10/7 10:00–11:40, Teams, 4 attendees with names left out, the five decisions word for word, the five action items with their owners, and the next meeting (10/14 10:00, venue to confirm); the 9/30 and 9/20 notes are still there; no attendee name appears anywhere — *Updates from the 7 Oct meeting › the minutes page holds the official minutes…*
- [ ] The recording summary of the same meeting is kept apart, with the confirmed wording (誠興 → 誠馨, 青玉反映 → 意見反映, 簽合 → 簽核, 一體式系統 → 仁寶) and 製造 read as “create a sub-category” (no wording left to confirm) — *…the recording summary is kept apart…*
- [ ] 範圍與進展 has the 10/7 decisions and action items (source column 10/7); the 9/30 follow-ups that the 10/7 items replace say so — *…decisions and follow-ups carry the 7 Oct items*
- [ ] Wording is the same everywhere: 需求端 (never 客戶), 暫定 (never “placeholder” in Chinese text), 仁寶 for the system and 居服個案管理系統 for the portal's link, 10/7 會議 (never “最新會議”), and no 人保 — *…wording is cohesive…*; *Grounded content › no page shows the removed, unsourced content*
- [ ] 業務資料整合 › 居服個案管理系統: the link's official name, 仁寶 connects to the MOHW system, link button with URL pending, the planned Excel flow (download from 仁寶 → import → summary analysis) tied to 10/7 action 5; no demo data; 系統設定 lists 居服個案管理系統（仁寶） — *…the link to 仁寶 is named 居服個案管理系統…*
- [ ] 權限與範圍 › 職稱對照: item × 12 titles + 3 sub-categories loaded from the requester's Excel (fully filled; payroll rows show 可檢視/可編輯); the admin can cycle cells and create/delete sub-categories; a differences card lists where the Excel differs from the four prototype roles; 組織圖 tab shows the 10/13 組織架構 tree (4 entities, facilities, units, titles, cross-unit supervisors) and notes that the org is still being adjusted
- [ ] 線上申請 › 簽核路徑預覽: A004 → 日照主管 → 管理者 → 老闆; 自訂流程 lets HR or a manager remove nodes, add an approver and go back to the org chart; the system admin cannot change it — *…approval path follows the org chart…*; *…only roles that approve can change a flow*
- [ ] Rejoining after leaving: C003 (離職 from 2026-09-15) set back to 在職 on 2026-10-01 restarts tenure from that date — *…rejoining after leaving restarts tenure…*
- [ ] 新增員工 fills in the number by company (A011, B010, C004, H007; the next A012) and the new person works in payroll, attendance and reports; 系統設定 › 員工編號規則 changes the next number — *…add employee fills in the number…*; *…a new employee works in payroll…*; *…the employee-number rule is editable…*
- [ ] 系統說明: mobile clock-in already works, only cloud storage is missing, API Token noted from the summary — *…system info says mobile clock-in works…*

### Phase 12: Updates from the 11/19 meeting and after

- [ ] 私人秘書 › 請假: the attachment box takes several files (max 5), each can be removed, bad types are refused; start/end times offer 00:00–24:00 for everyone; submitting any form (including 簽核申請單) lands on 表單追蹤, whose type/status filters and date sort work.
- [ ] 薪資計算 › 勞健保試算: leave on 10/20 with a new job on 11/3 → Oct shows period 10/01–10/20, labor 20/30, health 0 with the reason, Nov not insured, and a 13-day gap note (10/21–11/02) with the district-office hint; a same-month new job is flagged as a same-month change; leaving on 10/31 charges the whole month and shows no gap.
- [ ] 薪資計算 › 月薪制: the company dropdown limits the allowance-roster template to that company (with a 職稱 column and the company in the file name); importing a person from another company or an hourly person is refused with the reason. 勞健保 › 每季建議: review months are 2, 5, 8, 11 and each uses the previous three months.
- [ ] 104 待確認事項頁 12/8 second batch: A-03 (AA bonus pools and days-present formula) is 已確認 with the 53%/47% example and A-13 keeps the open details 待確認; X-07 / X-08 / D-06 hold formats only (no account or ID numbers); design case C10 (pool 6,000, 20 vs 18 days → 3,158 / 2,842) passes.
- [ ] 人資計薪小幫手 12/8 files: the 104 paste sheet is sorted by employee number A–Z across all unit sheets; when the two unit-Excel rounding methods of the leave deduction differ the row is flagged with the difference; the review sheet reminds that the professional allowance sits in 職務津貼 and that A-11 is open. 待確認事項頁: A-11 and L-09 are 有衝突, X-06 is 已確認, A-06 stays 待確認 (one example only).
- [ ] 104 待確認事項頁 12/8 answers: X-05 (.xlsx uploadable) is 已確認 but says the format is still unverified; X-02 stays 待確認; A-07 lists 2.11%, 29,500, 20,000, that the two thresholds are not interchangeable and that the sources were not read in full; A-03 says shares are 70/50, the 20% is not a confirmed second grant and nothing is paid automatically.
- [ ] 104 待確認事項頁 (payroll-open-items.html): rules are split into 已確認 / 待確認 / 有衝突 with owner, evidence, source and date; only confirmed rules have a date; the rest-day rule shows versions A (1,800) and B (3,000) side by side with no default; the 12 open items point at existing rules; every id appears in docs/PAYROLL_104_DESIGN.md. Fictional cases C1–C7 and C9 in payroll-104-cases pass against the helper.
- [ ] 人資計薪小幫手 12/8: the page compares the insurance bill month with the pay month and warns when it is not one month earlier; it lists the 104 pay items that have amounts this month; the 104 paste sheet has a 勞退自提 column and does not change net pay.
- [ ] 人資計薪小幫手（hr-payroll-tool.html，只用虛構資料測）: opens from a local file; the Run button needs all three file kinds; leave deduction, overtime, taxable total and net pay match HR's sheet formulas; unreadable characters in names still match; same names, missing people, retroactive health premium and holiday overtime are flagged; the downloaded workbook has the place sheets, 104 paste and review sheets; the page makes no network request and Clear empties everything.
- [ ] 手機版離線（真機，自動測試只能用 Chromium）: add the phone app to the home screen on iPhone Safari and Android Chrome, turn on airplane mode and open it, punch once (shows 待上傳), turn airplane mode off and it uploads; after a new release the app picks up the new version on the next online open.
- [ ] 手機版: double-tapping 打卡 records only one punch (no instant 上班+下班 in the same minute); when the phone cannot store data the toast warns that the punch was not saved instead of 打卡完成.
- [ ] 手機打卡: the clock reads HH:MM (no seconds) and the confirmation shows HH:MM; backend punches are stored to the minute. 薪資發放 › 銀行轉帳出帳資料: the Excel has one worksheet per bank (兆豐銀行, 土地銀行 …) with a subtotal row; the CSV is one file sorted by bank.
- [ ] 薪資計算 › 薪資試算: the checkbox column and 匯出已選試算 CSV export only the ticked people (total row too), only within the chosen company; select-all affects visible (filtered) rows; clicking a checkbox does not open the payslip.
- [ ] 薪資計算 › 薪資發放: 銀行轉帳出帳資料 lists bank-paid staff with positive net (account shown as last 4 digits); select-all / single pick changes the exported count; negative-net staff appear only in 代扣單名單; cash receipts and deduction notices follow the same selection.
- [ ] 公告欄 › 組織架構設定: no English-name column; the title table’s second column reads 身份; table filters are dropdowns of the values present.
- [ ] 私人秘書: leave and attendance hours read “1天2小時” (1 day = 8 h), half hours keep one decimal (“1天2.5小時”); every form (leave, overtime, missed punch, others) jumps to 表單追蹤 after submitting; 補忘刷 lists the days with a missing punch in a dropdown and has “其他日期” for the rest.
- [ ] 私人秘書 › 表單 › 表單簽核: a filter on every data column; “全選” ticks only the rows the filter shows; 核准勾選的 N 筆 asks once, then approves; single approve / reject still works.
- [ ] 薪資計算 has 薪資試算, 薪資計算機, 月薪制, 時薪制, 拆帳制, 勞健退 and 版本與覆核; the three pay tabs follow the 薪資試算 permission (HR edits, manager and owner view).
- [ ] 薪資計算 › 勞健退: each person shows the labor / health / pension grade and the employee and employer amounts, the click-through calculation names the table version; the table in force changes with the pay month; the unit totals add up; Excel export has three sheets.
- [ ] 勞健退 › 上傳政府公告: a real government PDF is recognised, checked (consecutive levels, no gaps, increasing amounts), compared with the current version and only takes effect after the preview is confirmed; a bad or unrecognised file cannot be activated; a version can be voided with a reason of at least 5 characters.
- [ ] 勞健退 › 每季建議: suggestions use the average of the previous three months; HR ticks and approves once; the effective date and the insurance-change record are right; running it twice does not apply twice; manager and owner cannot approve.
- [ ] 薪資試算 › 薪資發放簽收清冊: Excel with one A4 sheet per person; a negative net pay gets no receipt but a 薪資代扣繳款單.
- [ ] 公告欄 › 組織架構設定 (HR and system admin only): renaming a title, department or unit changes every dropdown, the org chart and the people list; a retired item leaves the dropdowns but stays on people who have it; blank and duplicate names are refused.
- [ ] 組織架構設定 › 機構／地點與旗下部門: five facilities with place and departments; a department in use cannot be removed; a facility can be added; the company’s departments roll up from its facilities; the title table has the four flags (時薪／拆帳, 司機計薪, 需繼續教育積分, 單位主管) and the pay, CE and lead logic follows them.
- [ ] 新增員工 cascades company → facility / place → department → title; the new person carries the facility and it shows in the employee drawer and the contact card.
- [ ] 私人秘書 › 簽核申請單: 報價單, 出差申請, 零佣金申請; the path follows org chart V3 for the applicant’s position (照服員 → 日照社工 → 日照主管 → 管理者 → 老闆), vacant positions show “空缺（略過）” and are skipped, titles not on V3 fall back to the reporting line and say so; only the person whose turn it is can approve; a rejection needs a reason; withdraw while open; nobody approves their own request; the owner’s own request is approved on submit.
- [ ] 簽核申請單: the amount rule cuts the levels (only real approvers count); only the manager and system admin edit the rules and the due period; a request past its due date shows 逾期 and appears in 今日待辦; an approved request is closed by the applicant or HR and then reads 已結案.
- [ ] 簽核申請單 filters: every field filters (no., form, applicant, dept, details, amount ≥, status, due, approver); “全選” approves only what is shown; the filter survives approving one request.
- [ ] Employee forms (私人秘書 › 表單) refuse bad input: a leave that overlaps an open one (names the other request), an overtime or pre-approval that overlaps (also across midnight), an overtime on a future date (points to the pre-approval form), a required field with only spaces (names the field). An adjacent time is fine; withdrawing frees the slot; a pre-approval and the later overtime for the same time are both fine.
- [ ] Clicking a form label focuses its field; switching 中文／English keeps a half-filled form and recalculates the hours; opening a form fresh is empty.
- [ ] Every role on every page, in both languages, at desktop and phone width: no error, no “undefined/NaN”, no sideways scroll, every field has a name (automated: “every role, every page…”).
- [ ] Column filters on 人事 › 請假審核 (four tables), 薪資試算表, 個人出勤明細, 打卡位置, 勞健退 (per employee, quarterly) and 權限對照表 (both tables, also while editing): text or dropdown per column, 顯示 x / y 筆, 清除篩選; the filter row sits right under the header; totals and exports still cover all rows.
- [ ] Column sorting (11/23): click a header → ▲ ascending, again → ▼ descending, third click restores the original order; NT$9,000 sorts before NT$10,000, A9 before A10, "1天2.5小時" by hours (1 day = 8 h); blank / — / 待設定 always last in both directions; group headings stay put and rows sort inside each group; the 簽核 button columns are not sortable; sort + filter work together and survive a language switch; keyboard Enter/Space works; at 390px headers are ≥ 40px tall; employee table rows still open the drawer after sorting.
- [ ] Back-office reads the 仁寶 workbook extras (2 Dec): AA (ROC and ISO dates, names with spaces, other months ignored), transport 10/20 km vs rural/other (to other additions with a warning), additions and deductions classified by item name, insurance rows; only the sheets that exist replace anything; unmatched names listed; missing columns reported; preview then commit through POST /rows; verified with a hand-built .xlsx in the browser (net = pay + additions − deductions; ledger default, auto total beside it). Covered by 4 unit tests and 1 back-office Playwright test (mutation-checked).
- [ ] Backend revenue-share lead and insurance (2 Dec): lead = 組長津貼 column × items (BA07 × 2 = 26), manual lead skipped when ticked, unknown codes give none; auto withholding 378 / 940 / 455 at 15 days and 758 / 940 / 909 for a whole month, days clamped, null without data; ledger is the default, auto replaces it only when chosen and data exist, both returned with a diff flag; API stores and returns isLead / insurance / insMode and refuses bad values with the person named. Covered by 5 new unit tests (9 mutations all caught).
- [ ] Backend insurance engine (2 Dec): day counts equal the BLI worked examples; labor parts rounded separately (11,100 → 277); NHI rule and the other methods; pension by days; occupational salary limits; config equals the website's INS_TABLES/INS_RATES; API permissions (HR, manager yes; employee, admin 403; 401 without login), validation codes, audit keeps no amounts; website and engine agree on 200+ cases. Covered by 18 unit tests and 1 Playwright comparison (mutation-checked).
- [ ] Action items refreshed (3 Dec): 原型說明 › 範圍與進展 shows 12 rows, each with a status chip; types are 4 decide / 5 material / 2 IT / 1 later; no due date is an old date (all 待訂 or 之後); the rows mention the mobile app and the UAT plan; the guide's 「最影響進度的三件事」 box has three items and points to docs/UAT_PRECHECK.md. Covered by the extended scope-page test (mutation-checked). Still stale: the guide's older priority table, colleague message and agenda (kept as a record).
- [ ] Permission matrix ↔ titles (3 Dec): every title sits on a matrix column and the 15 roles get the same column as before; changing a title's column changes what its role can open; unlinked or deleted column falls back to the prototype rules; org settings has a column picker per title, a new title starts unlinked and is flagged on the matrix page until linked; the matrix page lists titles and head-count per column; the employee record shows the permission column (HR, admin); revenue-share follows the hourly flag and the company. Covered by 4 new Playwright tests (10 mutations caught).
- [ ] UAT (2 Dec): the automated tests above are not UAT. Real-user acceptance follows `docs/UAT_PLAN.md`; read `docs/UAT_PRECHECK.md` first. Not started: it waits for the structure to be settled (7 Oct decision) and for real data.
- [ ] Backend other allowance (2 Dec): entry/correction/import accept otherAllowance (default 0, validated), list/history/segments show it, total adds it, deductionBase leaves it out, a change of it alone splits the month, an import row differing only in it is not skipped, migration 012 adds the column; back-office page and template have the new column. Covered by 3 new unit tests and an updated Playwright back-office test (mutation-checked).
- [ ] Mobile missed-punch and batch approval (1 Dec): dropdown lists past weekdays with a missing punch (not leave days, full days, weekends, today), time follows the choice, filed ones disappear, future date and duplicate are refused, other kind on the same day is allowed; manager filter by type, tick/pick-all/approve-selected, selection cleared when the type changes, typed reasons survive ticking and pick-all, multi-step requests advance one step. Covered by 2 new Playwright tests (mutation-checked; two guards are redundant and cannot be tested separately).
- [ ] Payslip PDF draft (1 Dec): HR drawer and employee 薪資袋 both have 「列印／存成 PDF（草稿）」; print media shows only the slip (app hidden), file name 薪資單_員編_月份, restores after printing; no employer cost lines; account masked, cash staff marked. Also checked by rendering a real PDF (one A4 page, Chinese text correct). Covered by 2 new Playwright tests (mutation-checked). Open: real payslip formats from colleagues.
- [ ] Health NHI rule and occupational salary (1 Dec): default method follows the NHI rule (whole month on enrolment, 0 on mid-month withdrawal, whole month when withdrawn on the last day incl. Feb 28, old options kept); occupational base 11,100→29,500, 30,300→30,300, 45,800→45,800, entered salary capped at 72,800 and floored at 29,500, rate unset stays 「待設定」. Phone-width overflow unchanged. Covered by 2 new Playwright tests (mutation-checked).
- [ ] Mobile manager mode (1 Dec): role button switches tabs and header; queue shows 4 of the 5 seeded requests (one is already past this step); reject needs a reason; approving a multi-step request moves it to 已處理 with 「目前在管理者」; rejection marks the step ✗; choice survives reload and switching back restores the five staff tabs; no sideways scroll and 44px targets at 320 and 390. Covered by 3 new Playwright tests (mutation-checked).
- [ ] BLI labor-insurance rules (30 Nov): `insToolDays` matches every worked example on the BLI sheet (join, withdraw, same month, Feb, 30/31); `insLab` rounds each item separately (11,100 → 277, not 278; 6 days → 55 / 195); payslip, tool and revenue-share check use it. Health and pension proration remain unverified.
- [ ] Mobile completion (30 Nov): `mobile.html` shows 5 tabs; leave balance and list in days+hours, live preview while typing; leave refused on weekend-only range, hours above working hours, or >8 h on one day; overtime refused for future date, overlap (incl. 22:00–02:00) and >46 h/month; 申請單 tab validates each form, lists with due date and overdue chip, withdraw/close, survives reload. Covered by 4 new Playwright tests (mutation-checked).
- [ ] Allowance roster and insurance check (29 Nov): 薪資計算 › 月薪制 › 津貼清冊: the template lists only active monthly-pay 居家服務督導 and A個管 staff; HR adds anyone else from the dropdown (chips, ✕ to remove; people who left or are hourly are not offered; view-only roles cannot add); template file is 月薪制津貼清冊範本; import accepts 訪案津貼, 超案獎金, 獎勵獎金 (old name 激勵獎金 too) and 其他 with a note, bad rows are reported, the payslip shows 獎勵獎金 and 其他津貼 lines. 拆帳制 › 勞健退核對: wording says the real deduction follows the bill (deferred one month), the automatic figures are for checking, and the header counts people who differ from the list.
- [ ] Insurance estimate tool (25 Nov): 薪資計算 › 勞健退 › 勞健保試算: choose grades (or type a monthly pay to auto-pick), dependants, voluntary %, enrolment/withdrawal dates, month range → one row per month plus totals; a whole month is 30 days; mid-month enrolment/withdrawal uses actual days (both dates inclusive) for labor insurance and pension, health charged for the whole month by default (or by days / not at all); months after withdrawal are 0; invalid input (no grade, dates reversed, more than 24 months) shows a reason instead of numbers; Excel export; compare 3 cases with the Bureau of Labor Insurance calculator (whole month, left mid-month, joined mid-month).
- [ ] Revenue-share amounts (25 Nov): 薪資計算 › 拆帳制 › 拆帳金額設定 (HR edits; Manager view-only): change one item's pay → draft banner, calculation unchanged until 另存為新版本 with an effective month; from that month on the new amounts apply, earlier months keep the old; same month again replaces; bonus brackets and the remote allowance are editable; add a row for a code missing from the table and it is paid; invalid input (negative, duplicate code+name, gap/overlap in brackets, no month) lists reasons and cannot be saved; the default version equals the 28 Oct table.
- [ ] Monthly-pay parts (25 Nov): 員工資料 › open a monthly-pay employee › 薪資設定 form (HR and Manager only; not shown for hourly staff or other roles): enter base / professional / other allowance → monthly pay is their sum, the summary lists all three, a history entry records them; 新增員工 takes the three amounts; payslip shows a 其他加給 line when > 0; leave deductions and overtime ignore the other allowance, annual-leave settlement includes it; 薪資計算 › 月薪制 table and the calculator show the new column/field; people never set keep the same pay (professional allowance = 12%).
- [ ] Pay systems by company (25 Nov): in 薪資計算, 全部公司 shows 月薪制, 時薪制 and 拆帳制; 誠馨協會 and 誠芯 show 月薪制 and 拆帳制; 牛津 shows 月薪制 and 時薪制; 誠馨健康 and 共用行政 show only 月薪制; switching company while on a hidden tab lands on a visible one; a driver's 月薪＋拆帳 option appears only in a company with 拆帳制; a role without payroll permission sees none. Performance bonus: bracket follows the 拆帳薪資 column (a worker with billed ≥ 40,000 but item pay 20,000–29,999 gets 1,000, not 4,000) in both the demo site and the backend.
- [ ] Revenue-share insurance and team lead (25 Nov): in 薪資計算 › 拆帳制 open 勞健退代扣, fill a worker's insured data (or import an 投保資料 sheet): the default still follows the deductions list; choosing automatic uses the calculation only for workers with data and drops their listed 勞保/健保/勞退 rows (never both); days prorate labor insurance and pension (÷ 30) but not health; ticking 組長 adds the pay table's 4% column for that worker's own items and drops the hand-keyed 組長津貼; clearing the import clears the insured data and ticks. Compare the automatic figures with one real month's payslips.
- [ ] Revenue-share extras (25 Nov): import the payroll workbook on 業務資料 › 居服個案 → 薪資計算 › 拆帳制 shows four new columns and 實發; the import message lists the extra sheets read; names that are not in the month's worker list, AA rows from another month, the transport sheet's missing month and hand-keyed insurance withholding are each called out; no ID numbers, client names or remarks remain in the page state; a workbook without those sheets (or a CSV) works as before and says how to add them; the Excel export has the new columns; 司機「月薪＋拆帳」 still uses the service subtotal. Do not use real data in automated tests.

---

## Known Gaps & Open Questions

- [ ] **Open question (Q1):** should managers see other companies? (the assumption toggle)
- [ ] **Open:** the decisions listed on deck p.15 (權限與範圍 › 待決議題)
- [ ] **Open:** the 拆帳制 (revenue-share) pay rules; the calculator shows a note and does not calculate
- [ ] **Open:** links for 居服個案管理系統 (仁寶), 衛福部長照系統 and 誠馨雲端（NAS） (shown as URL pending in 系統設定)
- [ ] **Open:** permissions for 老闆, 教育訓練專員 and 會計
- [ ] **Open question:** must payroll calculation and review be done by different people?
- [ ] **Open:** employee-number prefix (9/30 proposal: A/B/C letters); the prototype now demos the proposal (誠馨 A, 誠芯 B, 牛津 C, shared admin H)
- [x] **Decided:** the system is always called 仁寶; the portal links to it as 居服個案管理系統, and 仁寶 Excel reports will be imported later (7 Oct meeting).
- [ ] **Open:** target size, 2,000 (9/30 minutes) vs 300+ (CLAUDE.md)
- [ ] **Open:** the title × item permission matrix (需求端／人事, due before the 14 Oct meeting) and the four provisional roles
- [ ] **Open:** re-issuing the employee number on rehire (員編重編): tenure restarts, but the numbering principle is for HR and IT to set
- [ ] **Open:** mobile clock-in needs cloud storage (spec, capacity, budget); the 仁寶 Excel import layout is being tested by IT; the org chart, approval rules and form fields are due from the requester side
- [x] **Decided:** employees see only the names of colleagues who are out (同事今天請假或公出嗎？).
- [x] **Decided:** 預先加班單 is approval only and does not pay; overtime is paid from the 加班單.
- [x] **Decided:** there is no overnight shift at present (`NIGHT_SHIFT = false`).
- [x] **Decided:** staff without a bank account can be paid in cash and sign a receipt list.
- [ ] **Open (approval forms):** form fields, the amount thresholds per level, the due period, who closes a request, vacant positions (skip or name a stand-in), who may file, whether 出差申請 and 公出差旅單 merge, notifications and stand-ins.
- [ ] **Open (org single source):** the role text on the org chart is not linked to the titles; the places of 二館 and 三館 are empty; the backend still derives permissions from the employee role, not the title. (3 Dec: matrix columns are now linked to titles; the revenue-share rule is driven by the title flag and the company.)
- [ ] **Open (insurance):** reconciliation against the labor and health insurance bills (needs a bill sample); the 2027 labor rate split (13%) is unverified; the occupational-accident rate per unit is for HR to enter; whether overtime pay counts as regular pay.
- [ ] No persistence, login, notifications or audit trail: prototype only.

---

- [ ] 後端模組開關（12/8，`__tests__/server-modules.test.js`、`__tests__/backend-modules.e2e.test.js`、`deploy.test.js`、`gcp-scripts.test.js`）: with `ENABLED_MODULES=core` every `/api/pay/*`, `/api/payslips` and `/api/svc` path (reads and writes, logged in or not) answers 404 `module_disabled`, while punch, leave, requests, employees and audit keep working; `/api/me` lists the modules and turns the pay and 仁寶 flags off; the menu has no 時薪制 / 拆帳制 / 月薪資料 / 我的薪資單 / 仁寶 for HR or a manager; production with no setting opens only `core`; an unknown name refuses to start; the deploy script passes `ENABLED_MODULES` (default `core`). **Manual, after the first real deploy:** with the variable unset, open the deployed site as HR and confirm the menu has no pay items.

- [ ] 登入失敗限流（12/9，`__tests__/server-login-limit.test.js`）: failures are counted in the database and shared by two app instances; only failures count (40 successful logins from one IP are all accepted); each source IP has its own count and a spoofed X-Forwarded-For entry does not dodge it; at the limit the answer is 429 with Retry-After and exactly one `login_rate_limited` audit entry; a blocked IP is refused even with a correct login; if the limiter cannot reach the database the login is refused (503); on real PostgreSQL with a connection pool 60 simultaneous failures are all counted. **Manual, after the first real deploy:** with the office network, sign in five staff at the same time and confirm none is refused.

- [ ] 告警腳本（12/9，`__tests__/gcp-monitoring.test.js`）: three policies with the right filters, thresholds and channels; the uptime policy watches the check id that was just created; DRY_RUN never calls gcloud or curl; fewer than two recipients, a bad email or a non-https URL is refused; a second run creates nothing twice (channels and check reused, policies updated); if the check id can never be found the script stops without creating a policy; a failing API call stops the script. **Manual, in the test project:** make each alert fire once on purpose and confirm both recipients get the email and the recovery notice (`GCP_CHECKLIST.md` G).

- [ ] 手機版工時顯示（12/9，`__tests__/mobile-hours.e2e.test.js`）: with a fake clock, punch in at 08:00 and look at 10:32 → the button says "已上班 2 小時 32 分", the finished day "工時 2 小時 32 分", the hours tab and the calendar day detail the same; 45 minutes reads "45 分", 60 reads "1 小時 0 分"; bad input is "0 分"; no worked-time figure uses a decimal hour. Overtime is kept to the minute (17:00–19:32 → 2 小時 32 分; across midnight 23:30–00:15 → 45 分; the month total adds minutes), the 46-hour limit is counted in minutes (45:30 + 0:31 refused, + 0:30 accepted), old decimal-hour records still read correctly, and leave reads days + hours + minutes (2.5 h → 2小時30分). **Manual on a real phone:** punch in, wait a few minutes, check the "已上班" text and that it looks right on a small screen.
- [ ] 簽核申請單後端（12/9，`__tests__/server-biz.test.js`、`server-employees-title.test.js`、`backend-biz.e2e.test.js`）: the path follows the V3 chart by title (data file checked against the demo), vacant positions are skipped and are not a level, a title off the chart or no title follows direct managers (departed ones are passed over, loops stop), the amount rule truncates by real levels; only the person whose turn it is can sign, never the applicant; a rejection needs a reason; only the applicant can withdraw; close only after approval by the applicant or HR; the path is saved at filing and later title changes do not alter it; nobody on the path → refused, not auto-approved; the owner's own request is approved at once; only people who manage permissions change the rules; strangers get 403 with an audit entry; the database refuses edits to the log, illegal status jumps and bad rows; employees: title by code or Chinese name, manager cannot be self or a loop, CSV 職稱 column (blank keeps the old one). In the browser: preview with vacancies, file → approve → close, rejection needs a reason, badge on the nav, settings read-only for others, title picker on the staff page. **Manual, with real people:** one real chain end to end on a phone and on a PC; confirm the amount thresholds, the form fields and who closes with the requester.

- [ ] 病假收據（12/9，`__tests__/server-receipt.test.js`、`backend-receipt.e2e.test.js`）: only 病假 requires a receipt (data flag); it can be filed without one and the answer says a receipt is still missing; other leave types and forms have none; a PDF or a photo makes it "provided", Word/Excel/text or a fake PDF is refused with a clear message (other leave types keep the old wider list); it can be sent after approval by the applicant only, never deleted after approval; a rejected, withdrawn or cancelled leave takes none; approvers are not blocked by a missing receipt and can see it is missing; the missing list is for HR and management only (staff 403, audited), oldest first, shows days waiting, and drops a request once a file is attached. In the browser: reminder on the form (only for 病假), filing leads to the upload page, banner and list update after upload, HR's page shows then drops the request, no delete button after approval. **Manual, on a phone and a PC:** take a photo of a receipt with the phone camera and upload it (HEIC from an iPhone included); confirm what the colleagues say about the late-receipt deadline.

- [ ] 登入頁與各角色畫面（12/9，`__tests__/role-views.test.js`）: the role table in `docs/LOGIN_AND_VIEWS.md` is exactly what the permission code produces; for all 15 roles the flags `/api/me` returns (staff list, edit staff, role changes and audit, 仁寶 view or import, pay view or edit, missing receipts, punch location) match the document; the login page has no password field and the three failure messages in the document exist in the page. **Manual, per role:** log in as one person of each of the 15 roles in a test project and compare the menu with the table; confirm with the colleagues that the visible/hidden cells are what they expect (會計 and 系統管理員 without a pay page in particular).

- [ ] 職務代理人（12/9，`__tests__/server-delegate.test.js`、`backend-delegate.e2e.test.js`，以及改過的 `backend-ui`、`backend-receipt` 瀏覽器測試）: a delegate is required by default and must be an active colleague other than yourself; filing with a delegate starts at 待代理人確認 and only that person sees and can act on it (manager, HR, applicant, strangers cannot); agreeing moves it to the manager, who then sees it; the full chain delegate → manager → HR is in the log; declining needs a reason and ends the request; the applicant can swap the delegate only while waiting and only they can; the old delegate loses access; withdrawing and adding files work while waiting; the time and the leave hours are held while waiting; HR can switch the requirement off (then no delegate goes straight to the manager, a chosen one still goes first); overtime and punch-fix are unaffected; the database refuses jumps; the colleague list has only ids and names. **Manual with real people:** one real leave through all four people on a phone and a PC; ask the colleagues the rules in item 1 of the email.

## Test Results Template

**Tester Name:** _______________
**Test Date:** _______________
**Browser:** _______________

### Summary
- Total Tests:
- Passed:
- Failed:
- Known Issues:

### Issues Found
| Role | Module | Feature | Expected | Actual | Severity |
|------|--------|---------|----------|--------|----------|
|      |        |         |          |        |          |
- [ ] 文件管理 › 104 功能對照: a 104 員工資料匯出欄位 card lists the export categories and fields (no personal data); 線上申請 › 簽核路徑預覽 shows the 10/13 note that some approval flows differ from the org chart
- [ ] 人事系統 › 員工資料: a 離職 person cannot be set back to 在職 (the status form hides it and points to 新增員工); adding an employee accepts an optional 前員工編號 and shows 前員編 … （不沿用）
- [ ] 文件管理 › 系統說明: 雲端儲存空間估算 recalculates from its inputs and presets; 業務資料整合 › 居服個案管理系統 has the 仁寶 Excel import: choosing a .xlsx shows cases served, item usage shares and per-worker day / week / cumulative hours; nothing is stored, 清除彙總 resets it
- [ ] 使用指南 › 雲端儲存空間怎麼估: the formula, four scenarios (7.5 GB / 687 GB / 50 GB / 4.5 TB) match 文件管理 › 系統說明 › 雲端儲存空間估算; the guide link walks through the estimator
- [ ] 10/14: 身分選單沒有「管理者（日照主管）」與單獨的「一般員工」; 公告欄 › 組織圖 is the formal full-name tree, 權限與範圍 › 組織圖（功能版） is the staff chart with 編輯職位文字; 權限與範圍 › 內部通訊錄 has a department filter and accepts 注音 input; tables keep the first row and column frozen
- [ ] 10/14: leave form accepts an attachment (file name shown to the approver); 勞健保證明 period is a custom month range (min one month); 私人秘書 › 查詢 has no 個人工作日誌
- [ ] 文件管理 › 會議紀錄: the fourth meeting's official minutes (V2.0) come first with 9 items, 6 actions and the next meeting (10/21); no attendee names; 原型說明 › 範圍與進展 lists the 9 decisions from 14 Oct
- [ ] 私人秘書 › 課程: an employee (照服員) sees the four summary tables with standards, clicking a number opens the course list; the admin sees 全員進度 (filters, drill into a person, Excel export, import template) and 缺口分析; a 日照主管 sees only their own unit; a role without the requirement sees a notice

- [ ] Trimmed menus: 文件管理 shows only 會議紀錄 and 使用指南 until 更多頁面 is clicked; the toggle collapses it again; an action-item link to 系統說明 opens the extras automatically; in Chinese mode no English subtitles show, and EN switches the whole UI to English.
- [ ] Phone width (390px): no page scrolls sideways; buttons, selects and inputs are at least 40px tall.
- [ ] Day/night: the 自動／日間／夜間 switch in the top bar changes the whole page, is remembered after reload, 自動 follows the device setting, and native controls (file picker, selects) match the theme.
- [ ] To-do: the 待辦 button in the top bar shows a count for management roles (none for 一般員工); it opens 人事系統 › 今日待辦 with approvals, HR countersign, missing punches, licenses expiring and CE behind; each section has a button to the page that fixes it; the permission matrix does not list the to-do page.
- [ ] Phone menu: at 390px the main menu is collapsed behind a 選單 button that names the current module; it opens, and closes after picking a module. On a desktop the menu is always open.
- [ ] Phone filter bar: at 390px the role/company/assumption/theme/language controls are collapsed behind 篩選與設定 (showing the current role and company); 待辦 stays visible; it stays open while switching roles and closes when you change page. On a desktop everything is always visible.
- [ ] Dark mode: the squares in 人事系統 › 出勤管理 › 當月出勤圖 and their legend are clearly visible (on-time vs rest day distinguishable); light mode looks the same as before.

- [ ] Mobile app (`mobile.html`) on a phone: punch in/out works and survives a reload; overtime, missed-punch and leave forms validate and list their requests; the calendar shows text for each status; Zhuyin typing in a reason box is not interrupted; no sideways scroll from 320px to 430px; add to home screen on iPhone (Safari) and Android (Chrome) and open it like an app. Real location, photo, login and storage are not built (agenda item 3).
- [ ] 公告欄 › 組織圖: a top-down chart (owner → manager → shared admin + 4 entities, facilities and units) that fits one screen at 1440×900; stacks on a phone. Every upload box lists accepted formats (HEIC, PNG, PDF, …) and refuses others; 仁寶 import says .xlsx only. Footer and 系統設定 show v3.2 and 修訂日期 (not 展示日期).
- [ ] 仁寶匯入: both a .xlsx and a .csv (UTF-8 with BOM, and Big5 saved by Excel on Traditional Chinese Windows) give the same summary; a field with a comma inside quotes stays one field; .xls is refused with a pointer to .xlsx / csv.

- [ ] 今日待辦: tables sit side by side (several per row) and the page fits one screen at 1440×900. 員工資料: one line per row, a filter on every column (text and dropdown, combinable, 清除篩選), Zhuyin typing not interrupted, the pay filter only for roles that see pay. 組織圖與通訊錄: no separate 通訊錄 tab; click a person → contact card with extension, phone, mobile (only with the right) and email; out-of-scope people show position only; search and department filter highlight matches and dim the rest.

- [ ] v3.3: 線上申請 › 簽核路徑預覽 starts with 組織圖 V3 的簽核層級 — five block-and-arrow chains that all end at 管理者 → 老闆, a five-row table of supervisor positions, positions only (no names from the chart). 文件管理 › 系統說明 has 雲端方案比較: host table (AWS / Google Cloud / Azure), office-suite table (Google Workspace / Microsoft 365), a head-count calculator (300 → US$2,100 / US$4,200 a month; 2,000 → US$28,000), and the reminders. Version shows v3.3 and the revision date 2026-10-20.

- [ ] Backend (connected): if the database connection is lost while the site is running, requests return an error (500) and the site keeps serving once the database is back; the server process does not exit — *covered by `server-async-safe.test.js`*
- [ ] Backend (connected) leave and overtime forms take 小時＋分鐘: 2 小時 32 分 is saved and shown as 2 小時 32 分; quota/balance show minutes; 13 hours of overtime is refused (`overtime_over_12_hours`); minutes above 59 or zero duration are refused (`bad_duration`) — *covered by `server-minutes.test.js` and `backend-minutes.e2e.test.js`*

- [ ] Phone demo (`mobile.html`) 請假: two boxes 小時 and 分鐘; 2 小時 32 分 shows as “2小時32分” and is listed that way; minutes 60 or a decimal, or 0 小時 0 分, are refused; two requests on one day that add up to more than 8 小時 are refused to the minute (152 + 329 = 481 分 refused, 152 + 328 allowed) — *covered by `mobile-hours.e2e.test.js`*

- [ ] Desktop demo (`ltc-portal.html`) 請假: start/end times are typed as HH:MM; 09:15–11:47 reads “2小時32分”, 09:00–09:01 reads “1分”, 13:00–17:00 reads “4小時”; `9:15`, `25:00`, `09:60`, `abc` and empty show “請確認起訖時間”; the quick picks (全天／上午／下午) still fill the times; column sort reads 分 (“2小時30分” sorts as 2.5 h) — *covered by the new portal.e2e test*

- [ ] Desktop demo reports: the 差勤申請報表 (CSV and Excel) has a 分鐘 column right after 時數 (a leave of 2小時32分 shows 2.5 and 152; an overtime of 1小時7分 shows 1.1 and 67; punch corrections leave both blank); the 出勤統計報表 has 請假分鐘 and 加班分鐘 beside the hour columns — *the report builders are covered by a new portal.e2e test; the browser download itself is not run in the cloud environment (file name comes back as “download”)*

- [ ] On a real iPhone (Safari) and a real Android phone (Chrome), open the deployed phone app: punch in, close the browser fully, reopen — the punch is still there and the button says 下班打卡; punch out; the day shows 今日已完成 — *the automated version of this runs over local http only; real devices are not covered by any test*

- [ ] Desktop demo overtime: in 我的工時 › 加班 the time boxes take single minutes; 18:00–20:32 reads “2小時32分”, 17:00–17:45 reads “45分”, 17:00–20:00 reads “3小時”; after submitting, the toast, 表單追蹤 list and the month counter show the same wording (never 2.5) — *covered by the new portal.e2e test*

- [ ] Desktop demo worked hours: punch in 08:07 and out 17:30 → the day row, the clock face and the month card read “8小時23分” (never 8.4); 個人出勤 shows the same wording and its leave card shows days/hours/minutes — *covered by the new portal.e2e test*. Check by eye that the demo pay run's regular hours still look sensible after the exact-minute change

- [ ] 仁寶 service hours (desktop demo and connected site): two services of 52 and 100 minutes in one month read “2小時32分” (demo) / “2 小時 32 分” (connected) in the month tile, the units table, the worker table and the chart tooltips — never 2.5; the demo's summary Excel still shows hours with one decimal — *covered by new tests in portal.e2e and backend-ui.e2e*

- [ ] Attachments (needs a real test project, LAUNCH_PLAN B3): with only `objectCreator` + `objectViewer` on the files bucket, upload a sick-leave receipt, download it, delete it in the app (the file must stay), and confirm the app cannot delete or overwrite the object from its own account; delete an object by hand and restore it from soft delete within 30 days; then run `scripts/verify-attachments.js` — it must report the deleted object as missing before the restore and all good after — *the script's logic is covered by `server-attachment-reconcile.test.js`; the bucket behaviour is not covered by any automated test*

- [ ] Real hourly rules (connected site, HR only): open 時薪制 › 規則 and type the real tiers, thresholds, transfer rate, AA add-ons, overtime multipliers and rounding for the first month that uses them; before that, the results page says “sample rules” and 發布 is refused; after, the payslip uses the typed numbers; the real numbers appear nowhere in the repository, the demo site or a screenshot you share — *the publish guard and the sample-rule labelling are covered by `server-hourly-placeholder.test.js`; the repository scan by `no-real-pay-rules.test.js`*
