# Decision log and open questions

Format: `YYYY-MM-DD — decision — why / who decided`. Keep one line each.

## Action items — 12 things to close (the same list is on 原型說明 › 範圍與進展; updated 3 Dec 2026 to the current progress)
Type: **Decide** = can be decided now (recommendation given, not yet a decision) · **Material** = waiting for material · **IT** = IT study · **Later**. Status says how far each item is. The full, current list of provisional rules and reconciliation data is `docs/UAT_PRECHECK.md`.

| # | Type | Item | Status and what is still needed | Owner | Due |
|---|---|---|---|---|---|
| 1 | Decide | Mobile clock-in: what a punch stores, cloud capacity, platform | Decided 20 Oct (IP location, no mandatory photo, location backend-only, offline then upload, 5 years). Mobile app built as a demo (punch, hours, leave, forms, manager approval; no location or camera); backend has the punch-location spec and a storage layer, not deployed. Needed: Google Cloud owner and billing, punch consent form and retention policy, a way around floating IPs, punch flows for office and field staff | IT / requester | TBD |
| 2 | Material | Employee-number format and prefixes | Format decided 28 Oct (3-character company code such as J02 + 4-digit serial; shared admin J02). Needed: old-to-new number table, full 104 export, the unification and rehire rules | HR / IT | TBD |
| 3 | Decide | Roles and permissions | 20 Oct decision stands. Built since: 15 roles from the Excel, fine-grained table in the Excel's can / cannot format, titles linked to matrix columns and roles following their title (3 Dec), pay systems by company. Needed: the provisional cells (scopes for owner, training officer, accountant), who may open the pay-system settings page (two meeting notes disagree), backend permissions by title | requester / HR | TBD |
| 4 | Material | Two org-chart versions | Built: formal chart (V3) and the simple version; Organisation settings is the single source for company → facility → department → title. Needed: facility head full names and places (二館 and 三館 empty), 誠芯 三館 home-care lead, directory data; the role text on the chart is not yet linked to titles | admin / HR | TBD |
| 5 | Decide | 104: replace, connect or run in parallel | Recommendation unchanged: run in parallel first. Attendance, approvals, pay, insurance and mobile punch are in the prototype, so a feature-by-feature comparison can start. Needed: the parallel period and the conditions for replacing, a 104 demo, the full export, headcount / budget / timeline | requester / IT | TBD |
| 6 | Material | Approval flows (block and arrow) | Built: quote, trip and zero-commission requests approved level by level along org chart V3 (vacant positions skipped, due period 3 days provisional, overdue, close), also on mobile. Needed: amount thresholds per level, which forms need a custom flow, who may close, skip vs stand-in for vacancies, whether approvals move to the backend with email replies | admin / requester | TBD |
| 7 | Material | 仁寶 service-record Excel | Built: import, hours dashboard, revenue-share pay; the AA / transport / additions / deductions / insurance sheets are read in the browser in both the portal and the back-office page. Real October file checked (4,161 rows, 52 home-care workers). Needed: the 24 signed-out rows with no service time and 2 rows with only a sign-in; whether "service count" means people or times; 誠芯 and 牛津 monthly files; an employee-number column in the export | IT / requester | TBD |
| 8 | Material | Continuing-education import | Built; only the training officer may add, edit and import (decided 20 Oct). Needed: a trial import from the template and the points rules confirmed | training | TBD |
| 9 | Decide | Pay rules (monthly, revenue-share, insurance) | Built per the 25 Nov meeting: editable revenue-share table by effective month, bonus on revenue-share pay, transport, AA, other additions and deductions, team-lead allowance, monthly pay in three parts and the allowance roster, pay systems by company, labor / health / pension per the BLI and NHIA notes (portal and backend agree), payslip PDF draft. Needed: transport 30 or 60 per trip, remote allowance per person or per case, team-lead holiday rule, whether table changes need review, whether the other allowance counts in the deduction / overtime base, official answers on health and pension part-months (question list drafted), real 9–10 月 payslips and insurance bills, final payslip formats, hourly-pay source files, year-end bonus rules | HR / requester | TBD |
| 10 | IT | MOHW points-system connection | Confirm it is allowed and the limits; use the Excel format meanwhile; no passwords in the site or repo | IT | TBD |
| 11 | IT | Mobile clock-in go-live and input-method test | Mobile app built with automated tests (Zhuyin composition, 320 and 390 widths, 44px targets). Needed: tests on real iPhone and Android (typing, search, saving, offline punch); API token, location or device limits | IT | TBD |
| 12 | Later | Q&A feature and UAT | UAT plan, pre-check list and Excel tick-sheet are ready (`docs/UAT_PLAN.md`). Start needs the provisional rules owned and answered, real data for reconciliation, real people on real devices; a separate acceptance with real login and data is needed before the backend goes live; Q&A after cloud and portal are live | project lead | later |

## Decision log (reference — what has already been decided or built)
- 2026-12-10 — **Owner's answers:** (1) **Only 病假 needs a receipt; every other leave type does not** — this is exactly how it is built (`leave_types.receipt_required` is true for `sick` only), so no change. (2) On the minute question (email item 4) the owner said all times are captured to the minute and that it does not matter that it is overtime. **Read as: leave and overtime are captured to the minute, not in half-hour steps — the owner then confirmed this ("請假與加班都改成分鐘"), and the backend was changed (see the next entry).**
- 2026-12-09 — **職務代理人 step built** (leave only; `BACKEND.md`): applicant → delegate → direct manager → HR. New status `delegate`; only the named delegate can act at that step; the manager sees the request only after the delegate agrees. **Rules are provisional because the colleagues have not answered (email item 1); please confirm:** (1) **a delegate is required by default** (the 104 flow), HR can switch it to optional with `PUT /api/leave/settings` (API only, no screen yet); (2) any active colleague can be a delegate (not limited to the same unit; nothing checks whether he is on leave that day); (3) the delegate may **agree or decline**; declining needs a reason and **ends the request** (applicant files again); (4) **no response = wait forever**: no timeout and no reminder email, but the applicant can swap the delegate or withdraw; (5) while waiting, the leave still holds its time and quota. Every employee can read the id-and-name list of colleagues to pick a delegate (no email or role). Not built: overtime and punch-fix delegates, delegate on leave, reminders, the demo and phone demo.
- 2026-12-09 — **Login page and per-role views written down** (`docs/LOGIN_AND_VIEWS.md`): Google sign-in only (company domain + staff roster, active only), 8-hour session; everyone gets home, apply, my requests, to-sign, approval forms; 15 roles see more or less (table generated from the permission code, a test checks it against `/api/me`). **Found, not decided:** permissions are by role only — nothing limits a role to its own company or unit (HR and the manager see every unit); 會計 and 系統管理員 have no pay page (provisional cells); the 104 企業大師 identities are not mapped to our 15 roles yet (screenshots pending); one role per person (no dual roles); who may edit job titles and direct managers is still HR by default.
- 2026-12-09 — **Cloud meeting sheet** (`docs/CLOUD_MEETING.md`, draft): cloud itself ≈ US$ 35–50 / month, but **Google Workspace for 300 staff is about NT$ 66,000–80,000 / month** (from public pages, Taiwan priced in USD) — far larger. New open question for the meeting: does every employee need a Workspace licence just to sign in, or would a cheaper Google identity product work (Cloud Identity — **not verified** for plans, user limits, price, or whether sign-in carries the company-domain claim our check uses; needs the reseller's written answer and a test). Also noted: Google's docs say shared-core Cloud SQL (db-g1-small) is outside the Cloud SQL SLA, so re-evaluate before payroll (batch 3). All prices are rough, from web search, not quotes.
- 2026-12-09 — **Sick leave needs a clinic receipt** (from the 104 walkthrough; backend + web, `BACKEND.md`). Built: only 病假 requires it (a data flag, `leave_types.receipt_required`); PDF or photo only; the leave **can be filed first and the receipt sent later**, even after approval; the request shows `receipt: pending|provided`; HR and management get a "待補收據" list (oldest first, with days waiting). **My choices, please confirm:** (1) approvers are **not blocked** by a missing receipt (the walkthrough said it can be sent later); (2) after approval the receipt can be **added but not deleted**; (3) the list is visible to HR and management, not to ordinary staff. **Not decided, so not built:** the deadline for the late receipt, when it starts counting, and what happens when it never comes (turn into personal leave? HR handles it?) — the system only shows how many days a receipt has been missing and never changes a leave type by itself. Also open: whether 公傷病假 or 生理假 need receipts. The demo site and the phone demo are unchanged (attachments stay optional there).
- 2026-12-10 — **A failing async route no longer takes the whole server down** (found while reviewing launch risks; verified by experiment: Express 4 + Node 22 exit the process on an unhandled rejection, e.g. database connection lost). `server/async-safe.js` makes every route pass such errors to the final handler (HTTP 500 `server_error`). Test: database breaks after login, two calls both get 500 and no unhandled rejection; mutation (patch off) fails both tests.
- 2026-12-10 — **Leave and overtime are accurate to the minute in the backend** (owner: all hours are captured accurately; overtime too). Forms take 小時＋分鐘 (e.g. 2 小時 32 分); the database stores integer `minutes` (migration 018; `hours` kept in step); quotas, per-event limits and the 46 h monthly overtime cap are counted in minutes; one overtime request is at most 12 h. Old callers sending `hours` still work if it is a whole number of minutes. The phone demo (`mobile.html`) leave form was converted too (小時 + 分鐘, 12/11); the desktop demo `ltc-portal.html` leave form was converted too (12/11): start/end times are typed as HH:MM (suggestions every 30 min, 24:00 allowed), the hours are counted to the minute and shown as 小時＋分鐘 (e.g. 2小時32分), no round-up to half hours. Exports (12/11, owner's choice "CSV 多一欄分鐘"): the demo's attendance and leave reports (CSV and the Excel made from them) keep the hours column rounded to 0.1 and add an exact 分鐘 column (total minutes: 2小時32分 = 2.5 and 152); attendance report gets 請假分鐘 and 加班分鐘. A few on-screen summary tiles still show hours rounded to 0.1. Only 病假 needs a receipt (confirmed same day).
- 2026-12-09 — **Sick leave needs a clinic receipt** (from the 104 walkthrough; backend + web, `BACKEND.md`). Built: only 病假 requires it (a data flag, `leave_types.receipt_required`); PDF or photo only; the leave **can be filed first and the receipt sent later**, even after approval; the request shows `receipt: pending|provided`; HR and management get a "待補收據" list (oldest first, with days waiting). **My choices, please confirm:** (1) approvers are **not blocked** by a missing receipt (the walkthrough said it can be sent later); (2) after approval the receipt can be **added but not deleted**; (3) the list is visible to HR and management, not to ordinary staff. **Not decided, so not built:** the deadline for the late receipt, when it starts counting, and what happens when it never comes (turn into personal leave? HR handles it?) — the system only shows how many days a receipt has been missing and never changes a leave type by itself. **Confirmed 10 Dec: only sick leave (病假) needs a receipt; no other leave type does** (so 公傷病假 and 生理假 stay without). The demo site and the phone demo are unchanged (attachments stay optional there).
- 2026-12-11 — **Cloud Identity looked up (search snippets of Google pages, not opened one by one):** the free edition starts at 50 user licences and the cap can be raised at no cost; Premium is priced separately (no fixed number found); Google documents `hd` as the claim that marks a Workspace or Cloud Identity organisation account. **Not verified:** that a free Cloud Identity account really returns `hd` at sign-in (one forum report of null), and whether 300–2,000 users are granted. Added to `docs/CLOUD_MEETING.md` and the shared meeting page; the reseller inquiry email now lives in `docs/RESELLER_EMAIL.md` (draft, not sent).
- 2026-12-11 — **Traceability review** (`docs/TRACEABILITY.md`): owner asked to confirm the work is done correctly. Result: of the 12/9 meeting asks, built and tested = minutes (partly: the desktop demo overtime form and some tiles are still decimal), sick-leave receipt (backend only; not a hard lock), delegate step (backend; rules provisional), module switch, login rate limit, alerts, async-crash fix; **not built:** A1 加急獎金, the quick-update mapping screen, government insurance-bill upload, five-field revenue-share upload; **waiting on colleagues:** 104 identity list, pay formats, 牛津 method, employee-number rule, delegate and receipt-deadline rules. **Never verified:** real Google sign-in, any cloud deployment, real devices, UAT reconciliation, the intermittent punch-reload failure.
- 2026-12-11 — **Intermittent test failure explained** ("punch in, punch out, survives reload"): reproduced outside the test suite (5–8% of runs on `file://`, even after waiting 300 ms before reload; 0 of 400 over local http). The phone-app tests now open `mobile.html` through a small local http server; the same test passed 80 of 80 and still fails when saving is disabled. Cause is Chromium's `file://` storage behaviour in headless tests, not the app logic; production is https. Not verified on a real iPhone or Android.
- 2026-12-11 — **Desktop demo overtime is hours + minutes too** (owner asked): the overtime and pre-approval forms (time boxes now accept single minutes, step 60 s instead of 30 min), the month counter and tile, the request list, the approval screens and the overtime report show 2小時32分 / 45分 / 3小時 (`fmtHM`), not 2.5. Hours were already minute-exact in the maths. **Still decimal** (not asked): worked-hours tiles and day rows, the 仁寶 service-hours tables, and the explanations inside the pay calculation ("× 時薪").
- 2026-12-12 — **Desktop demo worked hours are hours + minutes too** (owner asked): the 出勤工時 cards (我的工時 month card, 個人出勤 card), the daily rows, the clock face and the day panel show 8小時23分, not 8.4; the leave card shows days + hours + minutes. **Maths changed:** `workedHours` used to round to 0.1 h (6 minutes); it is now exact to the minute. It also feeds the demo pay run's regular hours (`regH`), so demo pay figures can differ slightly from before (no existing test expectation moved). Still decimal: 仁寶 service-hours tables, pay-calculation explanations ("× 時薪").
- 2026-12-13 — **仁寶 service-hours tables are hours + minutes too** (owner asked), in both places: the desktop demo (dashboard tiles, daily chart tooltips, top items, units table, worker day / week / total table, monthly list) and the connected site (`web/svc-views.js`: dashboard tiles, units table, worker table, chart tooltips). 52 + 100 minutes read 2小時32分 (demo) / 2 小時 32 分 (connected site), not 2.5. The server already stored exact minutes, so only the display changed. **Still decimal on purpose:** the demo's summary Excel export (hours with one decimal), the chart scale titles and worker-bucket ranges ("20–40 小時"), and pay-calculation explanations.
- 2026-12-14 — **Cloud Run concurrency lowered from 80 to 10** (owner chose "10–20"; I picked the safer end): uploads are held in memory (up to 10 MB each, memory 512Mi). Rough estimate: 150 MB base + 10 × 10 MB × ~2 ≈ 350 MB fits; 20 would be ≈ 550 MB and does not. Now `CONCURRENCY` (default 10, accepted 1–80, others refused) in `scripts/gcp/lib.sh` / `deploy.sh`; memory stays 512Mi. **Estimate, not measured** with real traffic; with up to 4 instances that is 40 requests at once, which should be enough for a 300-person morning punch peak but is also unmeasured. Raise memory to 1Gi before raising concurrency or the upload size limit.
- 2026-12-14 — **Attachment bucket versioning and backup designed** (`docs/ATTACHMENT_BACKUP.md`, draft, nothing built): today the files bucket has one copy, no explicit soft-delete setting and the runtime account can delete and overwrite. Proposed layers: (1) soft delete 30 days set explicitly; take away delete/overwrite rights from the runtime account (create + read only); weekly reconcile script comparing the `attachments` table (size, SHA-256) with the bucket; (2) retention policy = attachment retention years, **unlocked first** (Bucket Lock cannot be undone and conflicts with deletion requests and the app's orphan clean-up); (3) a second copy in another project, in Taiwan unless the personal-data owner approves leaving Taiwan; (4) object versioning not now. **Open:** retention 5 vs 7 years, second copy yes/no and region, soft-delete days, who checks reconcile results, deletion-request process. Google facts marked verified there come from search summaries of Google's pages (soft delete default 7 days, 7–90 days settable, billed while retained; retention policy lock is irreversible); the rest is my reasoning and untested.
- 2026-12-14 — **Owner's answers on the attachment bucket** (`docs/ATTACHMENT_BACKUP.md` section 7): attachment retention **7 years**; **yes** to a second copy; its **region is not decided yet** (design assumes Taiwan, another project, until decided — leaving Taiwan needs the personal-data owner first); soft delete **30 days**; **HR** reads the weekly reconcile results. Consequences recorded: retention policy of 7 years, set unlocked first; the reconcile report must be readable by HR (which request, which person, which file) and technical faults also go to the system administrator (my assumption, to confirm). Still open: punch-record retention (not covered by this answer), acceptable recovery time and loss, deletion-request process, how the report reaches HR. Nothing is built yet.
- 2026-12-15 — **Attachment protection layer 1 built** (`docs/ATTACHMENT_BACKUP.md`): `setup.sh` sets soft delete to 30 days and gives the runtime account create + read only (no delete or overwrite); new attachments get `keep_until` = upload date + **7 years** (was 5; requests and punches stay 5); `scripts/verify-attachments.js` reconciles the `attachments` table (size, SHA-256, marked-deleted rows included) against the bucket, prints an HR part and an administrator part, exit code 0/1/2; extra files are a notice only. **Not done:** scheduling and alerts (run by hand for now), retention policy, second copy, restore drill. **Not verified:** that the app works with the smaller roles and that soft delete takes effect on a real bucket (needs a test project, LAUNCH_PLAN B3).
- 2026-12-15 — **Real hourly pay rules removed from the public repository and demo** (owner asked after seeing that `server/ox-config.json` and the demo page held the real Oxford hourly rules; the repo and Pages site are public). Now: `server/hourly-rules.default.json` and the demo's `OX_DEFAULT` hold **made-up sample numbers** (distinct per band so the tests can tell bands apart); the real rules are typed in by HR on the connected site (時薪制 › 規則, stored per effective month in `pay_rule_versions`, with audit). **A month that has no stored rule version cannot be published** (`409 rules_not_set`); the results page says it is using sample rules. New test `no-real-pay-rules.test.js` scans every tracked text file for rule-looking settings (tiers, transfer rate, AA add-ons, overtime multipliers, prose lists of rates) whose numbers are not the sample ones; a second test covers the publish guard; the hourly tests now use the sample numbers with independently computed expectations. **Not done / limits:** the old numbers are still in git history (the repo was public; copies may exist) — history rewrite and making the repo private need the owner (repository settings are not reachable from here); other real rule tables are still public (revenue-share payment table and bonus bands, monthly-pay allowances and the AA-reward share, insurance tables are public law) — listed for the owner to decide.
- 2026-12-09 — **Mobile worked time is shown as hours and minutes** (owner's request): "2 小時 32 分", not 2.5 hours. Applies to the punch button ("已上班 …"), the finished-day button, the daily rows and the monthly total on the hours tab, and the calendar day detail. Under an hour shows just minutes ("45 分"). Worked time was already computed in whole minutes (12/3 decision); only the display rounded it to 0.1 hour, which dropped minutes. **Extended the same day (owner: overtime and leave too):** on the phone, overtime is now kept **to the minute** (stored as minutes; before, start and end were rounded to 0.1 hour, so 2 h 32 min became 2.5 h) and shown as hours and minutes; the 46-hour monthly limit is counted in minutes; saved decimal-hour records are converted when read. Leave is shown as days + hours + minutes without decimals (2.5 h → 2小時30分; 1 day = 8 hours) but is still **entered in 0.5-hour steps**. **Open, not changed: the backend** still accepts overtime and leave only in half-hour steps, so the phone demo and the backend now disagree on overtime granularity; the owner is asking the colleagues whether overtime and leave should really go to the minute.
- 2026-12-09 — **Approval forms (quote, business trip, zero-commission) moved into the backend** (`/api/biz`, `BACKEND.md`, `LAUNCH_PLAN.md` B5). Path rules copied from the demo and tested against it (V3 chart data file is checked against the demo's source). New employee fields: **job title** and **direct manager**. Provisional, as in the demo: amount thresholds (default: every level signs), due period (3 days), form fields. **Three things I decided that differ from, or go beyond, the demo — please confirm:** (1) if nobody on the path can sign, the request is **refused (422), not auto-approved** (the demo auto-approves); only the owner, who is at the top of the chart, is approved at once; (2) when several people hold one position, the applicant's own manager is chosen if he holds it, otherwise the lowest employee number; (3) HR may edit job titles (it decides who signs what; every change is audited with the old value) — who should be allowed is open. Also: retention 5 years (5 vs 7 open); whole-dollar amounts. Not built: attachments, email notice, delegation, joint sign-off, custom flows.
- 2026-12-09 — **仁寶 has no open API** (owner's statement). The integration is therefore settled: **Excel / CSV import stays** (browser-side parse, client names and ID numbers removed before upload, only per-worker summaries reach the server). No API or webhook work is planned; the earlier "API / webhook / CSV undecided" note is closed. Consequence: freshness depends on how often staff upload (monthly is enough for pay; a more current hours dashboard would need more frequent uploads — not decided). Still open: the 仁寶 file questions (what 「服務數」 counts, the 誠芯 and 牛津 monthly files, an employee-number column in the export).
- 2026-12-09 — Alerts B2 written as a script, not clicked in the console (`scripts/gcp/monitoring.sh`, `monitoring.js`; `LAUNCH_PLAN.md`): email notification channels (**at least two people**, one alone only with an explicit override), an uptime check on `/readyz` every minute (needs 200 and `"ok":true`, checks the certificate), and three alert policies: unreachable (2+ locations failing for 2 minutes), Cloud Run 5xx share above 1% for 5 minutes (`ERROR_RATIO`), Cloud SQL disk above 80% for 5 minutes (`DISK_THRESHOLD`). Every alert carries a short "what to do first" pointing to the runbook. Re-running updates policies and skips what exists. **Not verified against real Google Cloud** (no account): the formats follow the documented APIs and are tested with fake tools; the first real run must be in `zengxin-test` and the alerts must be made to fire once on purpose (checklist section G). The 1% rule can false-alarm at night when traffic is near zero; thresholds are my defaults, please confirm. Not covered yet: failed weekly export, stale backups, billing anomalies (monthly check in the runbook).
- 2026-12-09 — Login rate limit B1 built (`LAUNCH_PLAN.md`): failures are counted in the database (`login_failures`, migration 014) so every Cloud Run instance shares one count; the old in-memory limiter (10 attempts per minute **per instance**, so up to 4× with four instances) is removed. My choices, please confirm: **only failures count** (an office of 300 sharing one public IP must be able to sign in together in the morning), **20 failures per 10 minutes per source IP** (tunable with `LOGIN_FAIL_MAX` / `LOGIN_WINDOW_MIN`), a blocked IP is refused even with a correct login until the window ends, and **if the limiter cannot reach the database the login is refused (503)**. Trade-off: if one office IP reaches the limit, nobody new can sign in from it until the window ends (already signed-in people keep their 8-hour session); the runbook has the one-line unblock. Not a hard cap: a burst of simultaneous requests all pass the check before the count catches up (count stays exact, the next attempt is blocked). Tested on PGlite and on real PostgreSQL 16 with a connection pool.
- 2026-12-08 — 模組開關 B0 built (`LAUNCH_PLAN.md`): env `ENABLED_MODULES` (`core` always on; optional `svc` = 仁寶, `pay` = hourly / split / salary / insurance / payslips). A module that is off has **no routes at all** (404 `module_disabled`, logged in or not), no menu items, and false flags in `/api/me`. **Production default with nothing set = `core` only** (safe by default; dev and tests keep everything on). Unknown names refuse to start. Deploy wiring: script variable and GitHub variable `PORTAL_ENABLED_MODULES` (default `core`). Tested by unit, real-server browser and deploy-script tests; breaking tests confirmed they catch removal. Not done: nothing is deployed yet; the web pages for pay and 仁寶 are still served as static files (they hold no data and their API calls get 404).
- 2026-12-08 — 後端上線規劃（`docs/LAUNCH_PLAN.md`，草案，尚未執行）：owner chose **phased launch** (all modules eventually, not one big launch), **300 people first with the architecture ready for 2,000**, **managed cloud (Cloud Run + Cloud SQL, region asia-east1 as already set in GCP_CHECKLIST)**, run by the **in-house system administrator** (not yet confirmed to have the time or cloud experience). Batches: ① login, punch, leave / overtime / punch-fix approvals (no pay); ② business and admin modules (仁寶, approval forms, org settings, training; personal data, no pay amounts); ③ payroll, only after two full months of parallel reconciliation, resolved rule conflicts (A-11, L-09, OT-06), and written 個資 sign-off. Found a code gap: `server/app.js` mounts every route including `/api/pay/*`; pay is guarded only by permission, so a **module switch (`ENABLED_MODULES`)** must be built before batch 1 (not built yet). Not decided: pilot unit, administrator and backup, who confirms 個資 compliance, punch retention 5 vs 7 years. Legal and compliance points are not verified by Claude.
- 2026-12-03 — Leave form takes up to 5 removable attachments and 00:00–24:00 times for everyone; approval forms (quote, trip, zero-commission) also jump to 表單追蹤 and are listed there; 表單追蹤 has form-type/status filters and date sort; org settings drop the English-name column, title table column 2 is 身份, filters are dropdowns (data-filterdd) — requested by owner.
- 2026-12-03 — Pay run gets a bank transfer file (bank staff with positive net, Excel/CSV, full account number only for roles with salary access) and one shared select-all/individual selection for bank, cash receipt and deduction-notice exports; negative net never goes to the bank file. Bank-specific upload format still pending from accounting — owner asked.
- 2026-12-03 — Pay run draft CSV exports only the selected people, limited to the chosen company scope (previously every person in every company); totals cover the selection; saved-version CSVs stay whole-roster on purpose — owner asked.
- 2026-12-03 — Leaver insurance tool shows the insured period and a per-month reason for the health premium, takes an optional new-job enrolment date, and warns about a gap after leaving. Rules per NHI/BLI notices: labor and pension by day (days/30); NHI by month, charged for the enrolment month, not charged in a mid-month withdrawal month, whole month if withdrawn on the last day, and for a same-month job change the unit insured on the last day pays (NHI premium collection rule since 2017-12). Enrol-and-withdraw within one month before month-end is treated as not charged — unconfirmed, added to the BLI/NHI question list — owner asked.
- 2026-12-03 — Meeting answers: punches count by the minute (seconds dropped on the phone clock and in stored punch times); main banks are 兆豐 and 土地銀行 (bank-out Excel now one worksheet per bank with subtotals; official transfer-file format still pending); negative net pay → a bill asking the employee to pay for the month, with an Excel of the calculation; quarterly insurance-grade changes are done by HR alone with no reviewer; title list stays as is for now; attachment retention 5–7 years (undecided between 5 and 7; code keeps 5); colleagues see no need for a company process on post-leaving health cover (the gap note in the leaver tool stays as a reminder only, owner to say whether to remove it).
- 2026-12-03 — Still open after that meeting: driver / dual-pay method and totals (the answer was cut off), year-end bonus and leave-settlement pay items, real hourly and revenue-share source files, payslip format, withholding premiums in the leaving month, permission sign-off per title, old employee numbers, approval path and amount thresholds, attachment size limit, UAT owner and plan, backend/GCP owner.
- 2026-12-03 — Second meeting: allowance roster (monthly pay) is per company (template lists one company's supervisors and A case managers, import rejects other companies and non-monthly staff); quarterly insurance review months are Feb/May/Aug/Nov using the previous three months' average (was Jan/Apr/Jul/Oct); labor by day, NHI by month (employed on the last day → this company pays; left before month-end → next company) as already built.
- 2026-12-03 — Decided, not built yet: (1) government insurance bill upload (PDF first, Excel too; monthly; deducted in payroll; stored in each employee's private-secretary payslip; no history inside payroll, history on the personal insurance-fee page) — needs the downloaded originals from colleagues; (2) revenue-share upload split into five independent fields (five names to confirm; also test multi-file upload); (3) driver pay: revenue-share calculation with driver income as an add-on item (to reconcile with the current monthly + revenue-share plan B); (4) negative net pay → Excel bill, accounting uploads it to the bank system to produce the PDF payment slip; (5) retention: punches 5–7 years, other uploads follow 104's current periods (team to confirm).
- 2026-12-03 — Waiting on colleagues: insurance originals, monthly-pay Excel, 104 blank payroll format, 兆豐 / 土銀 transfer formats, deduction-notice Excel format, year-end bonus format, 104 企業大師 access (12/20 maintenance), org structure and permission sign-off before go-live. 思慧's last day is 12/9; 千羽 leads the payroll hand-over.
- 2026-12-06 — Confidentiality: payroll is confidential and the demo site is a public URL with no per-person permissions, so no real salaries, names or ID numbers go into the Portal or this repo; real files stay on HR's own computer. HR's formulas and the 104 import format are summarised in docs/HR_PAYROLL_FORMULAS.md (no real numbers). Portal's insurance figures match HR's files exactly for labor and health; differences in overtime multiples/rounding, leave deduction, tax treatment, pension, part-time supplementary premium, attendance period (26th–25th) and premium month (previous month) are listed there and wait for HR to confirm before the algorithm changes — owner shared the files.
- 2026-12-06 — HR chose "process real payroll only on the HR computer": hr-payroll-tool.html is a single self-contained page with a CSP that forbids all network access (no upload, no storage, no cookies); it reads the 104 download, the insurance files and the original payroll workbook, applies HR's own sheet formulas (leave deduction by day, overtime 1.34/1.67/2.67 with per-rate rounding, tax-free overtime, net pay) and writes a results workbook with a 104 paste sheet and a review sheet. Open: part-time supplementary premium rule, holiday overtime rule, direct .xls output.
- 2026-12-08 — In the 104 paste sheet the professional allowance goes into 104's 職務津貼 column — HR decided.
- 2026-12-08 — Pages deploy workflow retries the deploy step once after a 60 s wait (first attempt continue-on-error, second attempt must succeed) and queues overlapping deploys (concurrency group "pages", no cancel) — owner approved after six transient "no artifact" failures; the retry itself can only be verified on GitHub.
- 2026-12-08 — Mobile: stabilise the web (PWA) version first, no native app for now — owner decided. Fixed a double-tap on the punch button that recorded an instant punch-in + punch-out, and a silent failure when the phone cannot store the punch. Service-worker offline path is now tested over a local http server (cache on first visit, opens offline, offline punch, network-first update, scope limited to the phone app's own files). Next: real-device checks on iPhone Safari and Android, replace the demo "upload pending punches" with the real backend call.
- 2026-12-08 — HR session answers (confirmed only): attendance export window is the 26th to the 25th but salary is still computed for the calendar month; insurance bills arrive about the 18th so the deduction runs one month behind the salary month (a leaver may be charged two periods at once); overtime multiples 1.34 / 1.67 / 2.67 as listed in docs/HR_PAYROLL_FORMULAS.md; overtime needs an approved request (punch-only extension does not count); sick leave is half pay by the hour, menstrual leave 1 day a month; 勞健保補扣 is a flexible catch-up column and voluntary pension may be put there (cap 6%); fixed professional allowances need the matching 104 pay items ticked. Not confirmed / still open: holiday overtime, personal and family-care leave deduction, late/early/missed-punch deductions, supplementary premium rule (2.11%), AA bonus pools (ask 啟勝), employee-number rule, 104 upload format (.xls vs .xlsx), negative net pay, year-end bonus / deduction notice / bank formats.
- 2026-12-08 — Design draft for "104 attendance import and payroll trial" (docs/PAYROLL_104_DESIGN.md) and the open-items page (payroll-open-items.html): attendance window and salary period stored separately, bill month vs deduction month stored separately, rules carry confirmed / pending / conflicting status and only confirmed rules are calculated, rest-day (例假日) rule kept as two pending versions (verbal: +8 h wage for the first 8 h; image example: 2x day wage), national-holiday rule not inferred, exports labelled "not verified as 104-uploadable" until the template and rules are verified, export needs a human review by a second person — owner asked; no real data used.
- 2026-12-08 — 104 accepts .xlsx uploads (reported "yes"); our export stays labelled "not verified as 104-uploadable" until a real upload check. Supplementary premium (2.11%): the other AI's statement checked against NHI / MOL summaries (rate 2.11% since 2021; part-time salary income from a non-insuring unit counts from a single payment of the minimum wage, NT$29,500 in 2026; professional-service income from NT$20,000; the two thresholds are not interchangeable; the course-vs-lecture classification for lecturers was NOT verified) — rule stays pending, no automatic deduction, data model records income category / insuring unit / single payment / exemption. AA bonus: only the approved total and the day-care/home-care share ratios are recorded (day care 70/30, home care 50/50 as discussed); the "20%" is read as the day-care share increase, which is plausible but unconfirmed because the HR workbook has separate 50% and 20% pool amounts; no individual allocation formula, no automatic pay.
- 2026-12-08 — HR shared the pre-upload workbook, the unit payroll workbooks, the 104 original template (.xls), the accountant insurance workbook and the 104 manual. Recorded (structure only, no real data): HR's 9-step pre-upload process with a three-way check (unit sheet net pay = pre-upload total = net pay after pasting into 104) before upload (X-06, confirmed); conflicts left open: professional allowance split into 10 role-specific 104 columns vs the earlier "all into 職務津貼" answer (A-11), leave-deduction rounding differs between units (L-09); pension self-contribution and "other" deductions are carried in 勞健保補扣 in one example (A-06 stays pending). The helper now sorts its 104 paste sheet by employee number and flags a rounding difference of the leave deduction; the allowance column is unchanged and carries a reminder. Occupational-injury rate varies by unit (about 0.12–0.14%), per the accountant workbook.
- 2026-12-08 — Second batch of HR files: AA bonus rule confirmed (the month's AA11 settlement total is split into a 50% pool and a 20% pool for day-care care attendants; each pool is shared by days present: person = pool x own days / all days; company/employee split 30/70 for day care, 50/50 for home care; about 5,000-8,000 a person a month as a sanity range) — this replaces my earlier guess that the 20% was only a share increase; open details kept as A-13. Bank transfer files (土銀 EB payment .xls, 兆豐 .xlsx with HEADER/PAYMENT/TRAILER) and the 土銀 collection bill (勞保, 健保, voluntary pension, 長照責任險, 法扣, 其他, notes) are recorded as formats only (X-07, X-08); they hold account and ID numbers so they are produced only on HR's computer or a permissioned backend. 104 employee export format and its vocabulary (11 department names, 10 job categories) recorded (D-06); the employee-number rule is still not stated and is not inferred from the patterns. A first unmasked data row was printed by mistake while reading one bank file; nothing from it was kept.
- 2026-09-30 — This repo is the single canonical repo; `ltc-ops-portal` is archived as a predecessor.
- 2026-09 — Scope is three companies, 誠馨、誠芯、牛津, all in greater Hsinchu, same functions; plus shared admin (共用行政). 彰化 and 台中 are only a future expansion idea — owner.
- 2026-09 — Brand is 誠馨日照; use day care (日照) wording — owner.
- 2026-09 — There is no overnight shift — owner.
- 2026-09 — Employees see only the names of colleagues who are out, never the leave type — owner.
- 2026-09 — 預先加班單 is approval only and does not pay — owner.
- 2026-09 — Cash pay (no bank account) must be an option alongside bank transfer — owner.
- 2026-09-30 — Staff at all three sites use one centralized system — 9/30 meeting.
- 2026-09-30 — Add an individual-employee role (own punch records, leave requests and status, leave balance); management and employees see completely different interfaces; nurse-type roles still to define — 9/30 meeting.
- 2026-09-30 — Employee number is the primary identifier for people with the same name; every report shows employee number and Chinese name — 9/30 meeting.
- 2026-09-30 — Employment statuses are 在職、留職停薪、離職 — 9/30 meeting.
- 2026-09-30 — Tenure carries over on cross-unit transfers (employee number unchanged); it restarts only on rehire after leaving — 9/30 meeting.
- 2026-09-30 — Employee fields: two emergency contacts (one required), insurance enrolment date, voluntary pension, bank account (incl. cash), job history, training records, license upload — 9/30 meeting.
- 2026-09-30 — Time records in half-hour units; reports export as CSV or Excel — 9/30 meeting.
- 2026-09-30 — Storage: cloud service for now, own hardware once the company grows, always double backup — 9/30 meeting.
- 2026-09-30 — Owner: cost is not the main concern for replacing 104 (NT$1,500/month); the goal is a long-term system for a future 2,000 employees — 9/30 meeting.
- 2026-10-07 — Third meeting (10:00–11:40, Teams; official minutes V2.0 plus a recording summary). Next meeting: Wed 14 Oct, 10:00, venue to confirm.
- 2026-10-07 — The portal gets an external link to 仁寶 officially named 「居服個案管理系統」. 仁寶 connects to the MOHW system directly; because of current integration limits the plan is to download Excel reports from 仁寶 and import them into the portal for summary analysis. The recording summary adds that 仁寶 does not allow outside connections, so there is no live integration for now.
- 2026-10-07 — The system is always written 仁寶 (the 9/20 spelling is right; the 9/30 notes misspelt it).
- 2026-10-07 — Employee numbers: the requester side compiles the 104 conversion, rehire tenure restart and re-numbering principles; the HR database is redesigned on that logic. The portal fills numbers in automatically from a configured rule; A/B/C prefixes are provisional and the requester side can supply a custom format.
- 2026-10-07 — Mobile clock-in already works in the portal; only cloud storage is missing, and its purchase spec, capacity and budget need assessing (the recording summary also mentions an API token).
- 2026-10-07 — Form approval follows the company org chart automatically; a new 「自訂流程」 lets managers adjust approval nodes by hand. Levels follow the administrative org chart and the amount can change the number of levels. Leave, trip and comp-time forms look alike and deduct from leave balances automatically.
- 2026-10-07 — Permissions are simplified to “confirm the title and the items follow” (title × item matrix), with no per-employee setup. The four current roles are provisional.
- 2026-10 — Wording confirmed by the owner for the recording summary: 誠興 / 第二誠心 → 誠馨 / 誠芯, 青玉反映 → 意見反映, 簽合 → 簽核, 一體式系統 → 仁寶, 製造 → “create a sub-category” (the system admin creates sub-categories under a role category such as Employee; not a job title).
- 2026-10-07 — Settle the overall structure (org chart, permissions, flows) to 80–90% before UAT (recording summary).
- 2026-09-20 — Meeting decisions (one account per person by employee number; managers and shared admin can switch company; HR maintains data, employees only view; monthly / hourly / revenue-share pay; link out to existing systems) are listed on 原型說明 › 範圍與進展 — 9/20 meeting minutes.

## Parked (not for now)
- **Hosting and data residency / 個資法** — decide with the cloud platform (Google leaning); region, access logs and a personal-data safeguard plan come after the capacity and punch decisions.
- **Production path** — the prototype is static HTML; the stack, login and database for the real build wait for the cloud platform and the permission matrix.
- **ROI framing** — retiring 104 saves little; the business case rests on other value (hidden HR labour, reporting, integration).
- **Revenue-share (拆帳制) pay rules** — see action item 9.
- **Portal demo: add the 20% AA-bonus pool** — owner said not now (12/8); the demo keeps only the 50% pool.
- **Helper: produce the 土銀 / 兆豐 transfer files** — owner said not now, for data-privacy reasons (12/8): it would need every employee's bank and account number; formats stay recorded (X-07, X-08) but no generator and no account list.
- **Helper: read the pre-upload workbook's orange area (104 allowance split)** — waits for HR to settle A-11; owner will follow up (12/8).

## Repo hygiene tasks
- [ ] Set this repo to **private** (or stop publishing the real operator name via Pages) — owner action in GitHub settings.
- [ ] Port the fictional-operator public build (`make-public.py`) from the archived predecessor, then publish only that build.
- [ ] Fix/confirm the GitHub Pages deploy workflow (failures were reported around Sept 22).
- [ ] Export existing Word deliverables from past chats into `docs/deliverables/`.

## 權限連動（使用者指定以 Excel 為準）
- 四個身分各對應 Excel 的一欄：系統管理員→系統管理員、人資→人資主管、管理者→管理者、一般員工→一般員工：照服員。看得到哪些頁面由該欄決定（可／可檢視／可編輯 = 看得到；不可／空白 = 看不到）。
- 系統管理員永遠保有「權限與範圍」，避免鎖死自己。
- 資料範圍（本公司／全部）、薪資欄位、簽核仍照原「權限對照表」；Excel 沒有規定這些。
- 原型的「管理者」身分原本標示為「管理者（日照主管）」，Excel 把「管理者」和「日照主管」分成兩欄；目前「管理者」身分對應「管理者」欄；「日照主管」另有自己的身分（誠芯的日照主管示範人員）。待確認原本的「管理者（日照主管）」該拆成兩個，或保留合併。
- 其餘 11 個欄位也各有可切換的身分（共 15 個）：老闆、教育訓練專員、會計、日照主管、日照社工/護理師、居服主管、居家服務督導、A個管主管、A個管、一般員工：司機、一般員工：居服員。頁面權限由 Excel 決定；資料範圍與細項權限是依職稱推定的暫定值（老闆、教育訓練專員、會計跨三家公司依簡報第 6 頁；其餘限本公司；司機、居服員只看本人），待確認。
- 薪資計算寫「可檢視」的身分（老闆、管理者）看得到但不能儲存版本或覆核。
- 居服主管、A個管主管沒有同名的示範人員，借用居家服務督導、個案管理員的示範人員，畫面上標示職稱。
- 細項權限（資料範圍、薪資、簽核等 14 列）也改成 Excel 的可／不可格式，涵蓋 15 個身分，系統管理員可切換並下載 Excel；新增 11 個身分的格子是暫定值。

## 10/13 需求端更新：組織圖與 104 匯出
- 主體單位是 4 個：1 家協會（社團法人中華民國誠馨照顧協會）＋3 家公司（誠馨健康、誠芯樂活、牛津樂活），各有附設機構；組織圖仍因業務需求動態調整，之後會逐步收斂各業務、與部分機構整合，屆時組織圖與職稱可能再統一調整。
- 目前的簽核流程有部分與組織圖不一樣，需求端會再想怎麼呈現。
- 「A個管」是政府的命名（Ａ單位個管師）；「A個管主管」「日照主管」是跨單位的浮動主管（組織圖虛線箭頭）。
- 網站已放入組織架構樹（公告欄 › 組織圖）；示範資料新增第 4 個主體「誠馨健康」（員工編號前綴 D、2 位示範人員）。資料範圍與前綴的對應是暫定：A＝協會、B＝誠芯、C＝牛津、D＝誠馨健康，待確認；系統管理員未出現在圖上，仍放共用行政。
- 組織圖上「管理者」在 4 個主體之上；原型的「管理者」身分目前只看所屬單位（示範人員是日照主管），要不要改成跨單位待確認。
- 104 員工資料匯出範例（1 筆）與畫面截圖已收到：欄位已整理在「文件管理 › 104 功能對照」，不含人員資料；104 員工編號是各單位自己的前綴（例如 CSCT 開頭），全部在職同仁的完整匯出仍待提供。

## 10/13 需求端回覆（對 10/7 待補清單）
- 權限對照表：已提供（職稱權限對照表 Excel），已帶入；細項權限表（暫定）仍待需求端確認。
- 組織圖：已提供（見上）；簽核流程要再討論確認，需求端再想怎麼呈現。
- 員工資料：104 匯出範例已提供；**離職後回任以新進人員重新編號，不沿用舊員編**（已確認）；全公司員編原則預計 10/14 會議前提出。原型：已離職的人不能改回在職，回任要「新增員工」建新編號，前員編只供對照。
- 手機打卡雲端空間：需求端請我們協助估算方法（打卡筆數只是一部分）。網站新增「雲端儲存空間估算」，預設值是假設；關鍵變數是是否存照片或定位、保存年限、300 或 2,000 人、雙備份的定義。
- 仁寶服務紀錄：需求端期待用 Excel 匯入，在 Portal 直接呈現「目前服務個案數」「每個服務項目的使用比例」「每位居服員的日工時、週工時、累積工時」；樣本檔 10/14 收到，匯入頁已做（瀏覽器內讀 .xlsx，只留彙總，原始列丟棄；居服員用姓名對員工）。Portal 只存彙總，個案敏感資訊留在仁寶（v2.0 規格 2.2）。

## 10/14 會議：雲端空間規劃與系統功能修改
- 下次會議：10/21（三）10:00，地點待確認（第四次會議正式紀錄 V2.0）。
- 雲端空間：以 300 人為基準，預估 2–3 TB 應足夠（若沒有大量照片）；每年續約調整、隨時擴充，不需一次買足。平台 AWS／Google Cloud／Azure 三選一，傾向 Google（員工多已有 Gmail 帳號）。下一步：用 GPT／Gemini 帶入四個問題（拍照打卡、定位、保存年限、人數）估算實際容量，再決定。
- 網站目前是 Demo：資料寫在程式裡（連接 GitHub），沒有雲端儲存；任何修改都不會真正保存，要等登入系統與雲端儲存串接。
- 角色：「管理者（日照主管）」改為「管理者」；移除「一般員工」欄位（已細分為一般員工：照服員／司機／居服員，仍是 15 個身分）。
- 組織圖分兩個 Tab：公告欄＝正式全名版（法人名稱）；權限與範圍＝功能版（職位＋地點，找對接窗口）。組織圖可由員工自行編輯（要等雲端串接才能保存，原型是示範）。
- 內部通訊錄移到「權限與範圍」，新增部門篩選；修正中文（注音）輸入被打斷（組字中不重繪，組字結束才更新）。
- 請假申請新增附件上傳（原型只記檔名）；「個人工作日誌」從私人秘書查詢移除；勞健保證明期間改為自訂起訖月份（最短一個月、整月計算）；所有表格凍結首行與首欄。
- 簽核流程：待確認各職務簽核層級（部分流程不依組織圖走）；建議以類似組織圖的 Block＋Arrow 架構呈現，方便未來調整。簽核路徑預覽已改成方塊＋箭頭樣式，實際規則待需求端整理。
- 長照教育訓練時數：政府網站無法匯出全員資料，目前逐人查；需求端會提供網站連結、帳號密碼與現有 Excel 格式，由專案負責人研究串接可行性。**帳號密碼不放進網站、程式庫或公開文件；建議改用專用、唯讀的帳號，並先確認串接政府網站是否被允許。**
- 仁寶服務記錄總表 Excel：下次會議匯入，呈現員工工時與服務數。

## 管理者改為跨單位（10/14 後續）
- 「管理者」身分的示範人員改為共用行政的管理者（H002），資料範圍跨所有單位，對應組織圖上位於 4 個主體之上的管理者。
- 日照主管有自己的身分（示範人員 A001，只看所屬單位）。10/14 後續：日照主管的人事系統頁面（員工資料、我的工時、出勤管理、請假審核）已開放，內容限所屬單位；職稱對照表日照主管那四列由「不可」改為「可」。
- 上方「假設」開關改名為「主管可跨單位查看」，影響日照主管等只看所屬單位的身分。

## 第四次會議正式紀錄（10/14，V2.0）已整合
- 網站「文件管理 › 會議紀錄」最上面一張是第四次會議紀錄（9 項討論事項、6 項待辦、下次會議 10/21（三）10:00，地點待確認）；「原型說明 › 範圍與進展」的決議清單新增 9 項 10/14 決議；後續追蹤事項新增衛福部積分系統串接、通訊錄確認兩項。
- 正式紀錄比會議筆記多出：衛福部積分系統與入口網站串接（IT 研究）、內部通訊錄資料維護（人事）、中文輸入法相容性測試（IT）、Q&A 互動功能（雲端與 Portal 完成後）。
- 待確認：紀錄的組織圖「正式版（管理與行政）」「簡易版（一般員工查閱）」與網站的「公告欄 › 組織圖（正式全名版）」「權限與範圍 › 組織圖（功能版）」如何對應。

## 繼續教育積分（私人秘書 › 課程，10/14 後續）
- 依需求端提供的積分系統畫面與 Excel（總表＋每人一張工作表）建置：我的積分（四張總表、點數字進入課程清單）、全員進度（篩選、點進個人、匯出 Excel）、缺口分析（依未達標人數排序，供教育訓練設計明年度課程）、效期 12 個月內到期。
- 規則（依 Excel 表頭與積分系統畫面整理，以主管機關規定為準）：每 6 年 120 積分；總積分＝專業課程＋min(品質＋倫理＋法規, 36)；品質倫理法規合計至少 24；消防、緊急、感控、性別各至少一堂且合計至少 10；原住民族與多元族群文化依認證效期累計（117 年效期各 6 點）；網路課程至多 80 點。
- 資料是示範資料（12 位長照人員，課程名稱與積分取自 Excel 的常見課程）；沒有把任何真實人員的積分放進網站或程式庫。
- 新權限「查看全員繼續教育積分」：系統管理員、人資、管理者、老闆、教育訓練專員看全部；日照主管、居服主管、居家服務督導、A個管主管只看所屬單位（暫定，待確認）。
- 積分系統無法匯出全員資料：網站提供「匯入範本」（一列一門課，欄位為各類積分）；匯入功能待教育訓練確認格式後再做。串接政府積分系統需要先確認是否被允許，帳號密碼不放進網站或程式庫。
- 待確認：Excel 的 CPR 效期、長照小卡效期欄位來源；非長照職稱（社工、個案管理員、司機等）是否也要追蹤其他證照時數。

## 2026-10-14 精簡畫面
- 範圍（需求者選定）：規劃中的空頁、文件管理的重複內容、原型說明與權限的待決頁、雙語文字。做法：收進「更多頁面」預設隱藏，不刪程式，可還原；長說明文字尚未改寫。

- 2026-10-14 — 下次會議議程（5 件事：簽核與組織圖、仁寶匯入定義、正式版架構、104 取代或並行、權限暫定格子）已寫進使用指南「下次會議議程」，附可傳給同事的訊息。

## 2026-10-15 管理者首頁待辦
- 頂列「待辦」按鈕 + 人事系統 › 今日待辦。待辦頁不在職稱權限 Excel 內（Excel 以項目名稱為準，新增列會被當成未填），改用規則：看得到人事系統任一頁就看得到。預設登入頁沒有改成待辦（待決定）。

## 2026-10-16 手機版（PWA）
- 做法：手機優先的 PWA（可加入主畫面），不是原生 iOS／Android App（原生需另外開發、上架）。第一版：打卡、工時與加班／補刷卡、請假、出勤月曆；示範資料，存在手機瀏覽器。
- 未做、待決議（議程第 3 項）：定位與照片是否記錄、保存年限與個資法／同仁同意（法規未查證，請法遵確認）、登入、資料存放與對接、班別與遲到／午休規則、離線打卡。

- 2026-10-16 — 給同事的議程訊息加入手機版：現況說明、第 3 項改為含手機版打卡示範，並請同事會前用自己的手機試用、記下不順之處。

- 2026-10-16 — 手機版從議程第 3 項獨立成第 6 項「手機版打卡與工時」（現場示範＋決定位置／照片、班別與遲到／午休、離線打卡、網頁版或原生 App）；第 3 項回到登入、資料庫、雲端空間、對接、人數、預算。議程改為 6 件事、約 70 分鐘。

## 2026-10-19 v3.2
- 公告欄組織圖改為由上往下的傘狀圖，一頁看完（需求端要求）。
- 上傳欄位統一列出接受格式；檔案大小上限待決定（雲端空間規劃，議程第 3 項）；仁寶匯入只讀 .xlsx。
- 版本 v3.2；左下角與系統設定改顯示「修訂日期」，部署時以最後一次提交的日期（台北時間）自動更新；原「展示日期」只保留在系統設定的「示範資料的今天」。

- 2026-10-19 — 仁寶匯入支援 .csv：UTF-8（含 BOM）與 Big5 自動判斷；用 10/14 的真實樣本轉成兩種 CSV，結果與 .xlsx 完全一致（290 案、4,161 筆、52 位居服員、2,484.8 小時）。仍不支援 .xls、PDF、圖片。

- 2026-10-19 — 使用指南新增「v3.2 更新（10/19）」：仁寶匯入支援 .csv、傘狀組織圖、上傳格式、版本與修訂日期，以及「匯入仁寶服務記錄怎麼用」與支援格式表。

- 2026-10-19 — 內部通訊錄併入「權限與範圍 › 組織圖與通訊錄」（點人員看聯絡卡）：原 Excel 的「組織圖（功能版）」與「內部通訊錄」兩列對 15 個身分都是「可」，合併成一列，所以不影響任何身分的頁面權限；範圍外同仁沿用原通訊錄規則（只看職位）；「通訊錄是否全公司開放」仍是待決議題。今日待辦改並排表格、員工資料加欄位篩選。

## 2026-10-21 v3.4（10/20 會議紀錄）
- 權限編輯者＝管理者與系統管理員；組織圖增刪員工對系統管理員是例外（管理者也可）。
- 三種簽核表單（報價單、出差申請、零佣金申請）流程相同，照組織圖 V3 逐層往上簽。
- 課程資料一次匯入整份檔案，只有教育訓練專員可新增、修改、匯入。
- 仁寶：服務人數＝當月實際使用人數；忘簽退與服務未遇先計入；同名同姓在姓名後加「2」。
- 薪資三類；拆帳制僅說明。手機打卡記錄 IP 位置僅後台可見、照片選填、離線暫存、保存五年；班別含一般班、特殊班、司機班，人資可自訂。
- 雲端暫定 Google Cloud 按用量計費；104 先並行。
- 版本 v3.4，修訂日期 2026-10-21。

## 2026-10-20 v3.3（需求端提供兩份資料）
- 組織圖 V3（115 年 10 月版 Portal 簽核流程）：簽核層級放進「線上申請 › 簽核路徑預覽」（居服員、照服員／司機、A個管、教育訓練專員、會計各一條，最後都到管理者再到老闆）；只放職位，不放圖上的人名（圖上有主管姓名，要放需求端同意）。圖上看不出各表單簽到哪一層與金額門檻，仍待確認；三處「日照主管」同名（應是同一位跨單位兼任）；誠芯三館居服主管欄位未填（圖上是「ＯＯＯ」）。
- 雲端方案比較（2026 年 10 月）：放進「文件管理 › 系統說明」，價格照同事的表轉錄、未查證；加「依人數試算」。提醒：Google 空間應是每人配額加總共用，非全公司只有 2TB（待向 Google 確認）；是否每位居服員都需授權帳號會決定費用。10/14 傾向 Google、300 人、2–3 TB 的方向與這份表一致（建議，未決定）。
- 更正：先前「手機版獨立成第 6 項議程」時，誤把「MVP 定案前待同事補齊」表格的第 3 列覆蓋成議程文字，已還原；並修正該清單過時的「仁寶檔案還沒收到」。
- 版本 v3.3，修訂日期 2026-10-20。

- 2026-10-20 — 給同事的議程訊息加入 v3.3 更新：感謝提供兩份資料、放在哪、「會前請準備」改成各表單簽到哪一層與金額門檻（組織圖 V3 已收到）、第 1、3 項議程內容更新。
- 2026-10-21 — 給同事的議程訊息與短版訊息加入 v3.4 更新（10/20 會議決定與還缺的資料）。
- 2026-10-21 — 系統管理員可以看薪資計算（可檢視、不可修改；Excel 原本是不可）。權限對照表差異清單更新為 62 格。
- 2026-10-21 — 給同事的訊息加入權限差異清單（62 格）與我們自己先做好的項目。

## 2026-10-21 對照同事會議紀錄（10/21 版，與先前的 10/20 紀錄是同一場會議）
- 打卡位置＝IP（已確認）；照片保留功能、未來可啟用。
- 權限最終決定權＝老闆與管理者：老闆也可以編輯權限對照表（原本只有管理者與系統管理員）。
- 人事僅針對員工勾選職務，各職務的權限固定、人事不能改權限範圍。
- 仁寶：同名同姓在姓名後加「2」；公版欄位無法加入員編；後續階段導入日照與 A 個管（第一階段只做居家服務）。
- 雲端上線前要確認四件事：預估用量、費用控管、備份、權限設定（粗估見使用指南）。
- 2026-10-21 — 雲端估算基準確認：先以 300 人、公司使用 Google（Google 帳號登入）。長期 2,000 人另算。
- 2026-10-21 — 給同事的訊息加入對照 10/21 會議紀錄後的更新與雲端粗估（300 人、Google），並請同事回覆居服員是否都需要帳號。
- 2026-10-22 — 仁寶十月真實檔匯入測試通過（4,161 列、服務人數 290、工時 2,484.8 小時、居服員 52 人，與原始檔重算一致）。待確認：24 列已簽退無服務時間、2 列只簽到、「服務數」定義、誠芯與牛津的十月檔。檔案含個資，未提交。
- 2026-10-22 — 仁寶儀表板第一版（匯入後最上面：指標卡、每日工時、服務項目前 8、居服員工時分布、異常筆數）；只顯示彙總。十月檔只到 10/13，非整月。同名同姓判斷改為姓名結尾數字（「2」）。
- 2026-10-22 — 給同事的訊息加入仁寶儀表板第一版、請仁寶提供整月檔案、24 列無服務時間待確認。
- 2026-10-22 — 薪資：居服員（時薪）與司機居服部分可用仁寶匯入的工時（名字對到才帶入）；拆帳制草稿（政府單價 × 次數 × 分帳比例，預設比例 60% 為假設）放在薪資計算機頁底。待確認：正式分帳比例、拆帳基準（單價×次數 vs 申報費用欄）、自費項目是否計入。順手修正：仁寶明細的員工對照原本用不存在的欄位，一律「未對到」。
- 2026-10-25 — 給同事的訊息加入拆帳制草稿，並把請千玉、思慧提供的項目改為分帳比例、拆帳基準、自費項目（項目與單價已從仁寶檔取得）。
- 2026-10-26 — 拆帳制草稿可匯出 Excel（薪資計算機頁底）；檔案含居服員姓名。
- 2026-10-26 — 給同事的訊息：請千玉、思慧用拆帳制草稿的 Excel 匯出對照。
- 2026-10-27 — 假別依 104 假勤設定更新為 19 種（原型不放指定員工名單）；病假類 264 小時、事假類 112 小時合併上限；給薪方式暫設待人資確認。

## 2026-10-28 薪資制度與員工編號（需求端提供）
- 薪資制度：拆帳制＝誠馨綜合式、誠芯居家、誠芯三館的居服員；時薪制＝牛津居家的居服員；其他月薪；日照司機月薪＋拆帳（方案 B）；各單位拆帳金額目前一樣。月薪與時薪規則 HR 整理中。
- 拆帳制是「每項目固定計薪金額」（給付表 36 碼別，方案 A／B，平日與假日不同），不是分帳比例；先前的 60% 假設作廢。業績獎金依月服務金額區間（11/25 改：依拆帳薪資累積金額）；偏鄉津貼每案每月 600（五峰、尖石、關西、峨眉）。
- 員工編號＝公司代號（3 碼）＋流水號 4 碼；9 個公司／機構代號已放進系統設定。
- 假別依 104 更新（10/27）；仁寶匯入可讀整本活頁簿的「服務紀錄」頁。
- 個資：需求端的薪資活頁簿含真實員工資料，只在本機讀取，未提交；程式只放給付表（金額，不含個資）。
- 2026-10-28 — 版本 v3.5（修訂 2026-10-28）：使用指南新增「v3.5 更新」；給同事的訊息加入假別給薪方式與員編代號待確認。

## 2026-10-28 會議紀錄（第二份）
- 業績獎金：平日／假日依加班類型；自費項目同樣計入；次數為 0 不計（網站原把 0 當 1，已修正）；申報費用可忽略。區間金額基準待確認（紀錄寫「項目 × 次數 × 拆帳金額」，網站目前用服務金額）。
- 員編：依勞保投保單位決定代號；共用行政統一 J02；新舊員編對照表整理中。
- 第一版範疇：一個月內上線（登入與權限、手機打卡、請假加班簽核、仁寶匯入與儀表板、公告欄、員工資料、組織圖）；薪資與取代 104 放第二版。
- 打卡：公司為浮動 IP；鎖 192.168 網段與網頁讀 WiFi 名稱都做不到（技術限制），改用固定 IP、DDNS 或掃碼；需各類員工打卡流程與告知同意書。
- 下次會議 11/4（週三）11:00，向老闆呈現進度。
- 2026-10-30 — 使用指南新增「第一版一個月上線計畫」草案（給 11/4 會議）：範圍、四週安排、本週要決定的事、試用條件、風險、老闆要求含薪資時的答覆（並行試算、不發薪）。

## 2026-11-04 月薪制新算法（需求端提供）
- 月薪＝底薪＋專業加給；訪案津貼每案 50、超案津貼每案 100、激勵獎金一筆金額（Excel 匯入，範本帶入員工）；日照 A 碼獎勵＝A 碼清冊 AA11 小計 × 50%，依出工天數比例分配；病假半薪、事假全薪扣；遲到按分鐘不支薪；加班、補休、特休結算、勞健保代扣依 Portal。
- 原型實作：薪資試算頁匯入卡片、薪資計算機新欄位、底薪與專業加給分列（專業加給以 12% 示範）；A 碼清冊真實檔 AA11 小計 8,450，與獨立加總一致。
- 待確認：全勤獎金與夜班津貼是否保留、生理假與家庭照顧假是否扣薪、補休特休結算時間點、每人底薪與專業加給、業績獎金金額基準（11/25 已確認：拆帳薪資累積金額）。
- 2026-11-04 — 使用指南新增「完成度報告」：整體約 40%（功能與規則約 71%、正式上線所需約 10%），我的估算。

## 2026-11-04 後端第一版切片（開始建正式版）
- 技術選擇：Node.js + Express、PostgreSQL（正式用 Cloud SQL；本機與測試用 PGlite）、Google ID token 登入、簽章 cookie 工作階段、Cloud Run 容器。
- 已完成並測試：資料表、Google 登入驗證、伺服器端權限（與網站 ROLES 一致）、打卡 API（伺服器讀 IP、位置只給後台）、稽核紀錄。尚未部署。
- 分工：程式、測試、文件由 Claude 寫；Google Cloud 帳號、付款、OAuth 與雲端設定由專案負責人操作。完成度報告更新為整體約 44%（正式上線所需約 16%）。
- 2026-11-04 — 學習計畫：專案負責人先做第 1 課練習，並自己設計請假、加班、簽核的資料庫（第 2 課作業），Claude 以問題引導與審查，不直接給答案；每週約 3–4 小時。
- 2026-11-05 — 使用指南新增給老闆與同事的上線前確認訊息：雲端專案與帳單（公司擁有）、全職維護者、第一版是否含薪資、104 匯出與員編對照、Google Workspace 網域、辦公室判斷、告知同意書。
- 2026-11-05 — 後端新增：登入頁、員工與角色管理（員編自動、停用、改角色需權限且不能改自己的、CSV 匯入預覽與交易）、9 個單位代號與舊員編欄位、嚴格內容安全政策。決定：先在個人測試專案用虛構資料測 Google 登入；正式環境必須是公司擁有的專案。完成度整體約 46%（正式上線所需約 21%）。
- 2026-11-05 — 後端新增請假、加班、補打卡與簽核（直屬主管 → 人資複核；額度、重疊、加班月上限在伺服器；簽核紀錄只能新增；狀態路徑由資料庫觸發器守住）。我自行決定資料庫設計並附白話說明（第 3 課）。完成度整體約 48%（正式上線所需約 25%）。
- 2026-11-05 — 連後端版網站（web/）完成第一版：登入、首頁打卡與假別餘額、請假、加班、補打卡、我的申請、待我簽核、稽核紀錄；與展示版分開（選項 A）。端到端測試用真的伺服器與瀏覽器走完整簽核流程。完成度整體約 49%（正式上線所需約 27%）。

- 2026-11-05 — 連後端版新增「仁寶」：在瀏覽器解析 xlsx/csv，只送彙總（居服員姓名、每日分鐘、服務項目合計）到伺服器，個案姓名、身分證字號、案號不送出；匯入會取代同月份資料；儀表板（服務人數、工時、每日圖、前 8 項目、工時分布、異常、非整月警示）、居服員當日／當週工時與員工對照、拆帳制計薪（方案 A/B，需薪資權限）。權限沿用「居服個案」頁碼（可編輯＝可匯入）。稽核紀錄記匯入與看薪資。完成度整體約 51%（正式上線所需約 31%）。

## 2026-11-17 牛津居家時薪制（需求端確認版）
- 規則：實發＝應發＋加班費－代扣；本薪與轉場費無條件進位；加班 14 段倍率；AA05／AA06／AA11 每次加給；時薪分三個級距（較早到職與其他人員各有時薪），以「正常＋加班」分鐘判斷。**具體數字（時薪、倍率、加給金額、門檻）2026-12-15 起不放在公開倉庫與公開網頁**：程式裡只有範例規則（假數字），真實規則由人資在連後端版輸入、存在資料庫。
- 專案負責人的決定：工時分鐘數兩種來源都做（先匯入現有檔、之後 Portal 自己算並對帳）；較早到職在員工資料勾選；代扣每月上傳一張表；缺工獎勵先人工輸入。
- 做法：計算引擎與規則設定分開（級距、倍率、AA、進位都在設定，只有人資能改）；匯入範本、現有薪資條活頁簿、代扣表；逐人明細與提醒。原型實作，後端尚未搬。
- 待同事確認 8 件事：缺工獎勵、勞退自提欄位、國定假日前 13 小時、其他公司是否同規則、誰能改規則與生效日、自己算工時的切法與行事曆、轉場分鐘來源、早到職名單負責人。

- 2026-11-17 — 牛津時薪制搬到連後端版：計算引擎與預設規則在伺服器（`server/hourly-engine.js`，範例規則在 `server/hourly-rules.default.json`；原名 `ox-config.json`，12/15 起內容改成假數字），規則改成有「生效月份」的版本（不覆蓋歷史），每月輸入存在資料庫（只放分鐘、次數、金額與工號），員工名冊的「較早到職」勾選優先於匯入檔；權限＝薪資權限＋「薪資試算」頁（人資可編輯、管理者與老闆可檢視）。展示版與伺服器用同一組輸入比對結果（60 組）。完成度整體約 53%（正式上線所需約 33%）。

## 2026-11-17 時薪制工時由 Portal 自己算
- 專案負責人的決定：日別以仁寶「加班類型」欄為準（行事曆只比對）；一天的小時＝當天所有服務分鐘加總依序切；轉場分鐘繼續從薪資報表匯入；國定假日照倍率表全部算加班（「前 13 小時」待確認）。
- 我的設計選擇（請覆核）：看不懂的標籤不猜、由人資歸類；同一天多種標籤以國定假日＞例假日＞休息日＞平日為準並提醒；超過 12 小時的分鐘不計並提醒；月底才取整數分鐘；AA 次數是選項、預設不帶；只有能改薪資的人可用。
- 新資料表：每天每種加班類型的分鐘、標籤歸類、仁寶姓名與員編對應（007）。

## 2026-11-17 薪資單
- 專案負責人的決定：人資產生並列印，員工發布後看自己的；發布後鎖定、要改先「退回」並留紀錄；格式照現有居服員薪資條、網頁列印或存成 PDF。
- 我的設計選擇（請覆核）：發布時存快照（之後改規則或勾選不影響已發布的）；退回要原因至少 5 個字、重新發布是新版本；嚴重提醒要明確確認才能發布；員工用員工編號對應工號；先只做牛津時薪制。
- 新資料表：每月狀態、薪資單快照、發布與退回事件（008）。

## 2026-11-17 拆帳制搬到後端、月薪制資料來源
- 專案負責人的決定：先搬拆帳制，月薪制等同事確認後再做；月薪制每人的底薪與專業加給由人資用範本匯入並留調薪歷史；拆帳制薪資單沿用時薪制版型、「加班」換成「服務項目明細」。
- 我的設計選擇（請覆核）：方案預設依身分（司機＝B）、匯入可覆蓋；見習與新進先當加項（規則頁可改）；組長津貼與 AA 碼獎勵金先當每月輸入；碼別不在給付表與對不到員編都擋發布；機構名稱用員工所屬單位；發布與鎖定的程式抽成共用（`server/pay-months.js`），表改名為 `pay_months`、`pay_slips` 並加 `kind`（009）。
- 新資料表：`pay_split_rows`（拆帳制每月輸入）。

## 2026-11-17 月薪制的薪資資料
- 專案負責人的決定：人資用範本匯入並留調薪歷史；生效日精確到日；只能新增，更正時新增一筆並寫原因。
- 我的設計選擇（請覆核）：專業加給存金額（不是月薪的百分比）；同一生效日以最新一筆為準；低於基本工資 29,500 與生效日早於到職日只提醒不擋；匯入和該日已適用金額相同的列略過；稽核不記金額；資料庫用觸發器擋修改與刪除；員編必須在名冊裡。
- 新資料表：`pay_salary_entries`（010）。尚未做：月薪制計算本身（等同事確認全勤獎金、夜班津貼、生理假與家庭照顧假、補休特休結算）。

## 2026-11-18 上線準備
- 專案負責人的要求：Dockerfile、CI/CD、備份、Google Cloud 設定清單，讓拿到帳號後能一次上線。
- 我的設計選擇（請覆核）：Cloud Run＋Cloud SQL（PostgreSQL 16，台灣）；Cloud SQL 用連接器、Cloud Run 允許公開呼叫（登入由應用程式的 Google 登入與員工名冊負責）；GitHub 部署用 Workload Identity Federation、限定本程式庫的 main 分支；新版本先不接流量、煙霧測試通過才切；常駐 1 個實例、最多 4 個；備份兩層（自動備份保留 14 份＋時間點還原 7 天、每週匯出保留 90 天）；Cloud SQL 與備份用刪除保護與私有儲存空間；正式環境缺設定拒絕啟動；第一位管理員用 BOOTSTRAP_ADMIN_EMAIL（員工名冊是空的時建立一次）；`pglite` 移到開發套件。
- 還沒做：真的在 Google Cloud 執行（沒有帳號）、監控告警（主控台建）、私有 IP、WAF、滲透測試、登入限流改成跨實例共用。

## 2026-11-19 會議與後續（展示站；資料重新整理會還原，後端尚未接）
會議重點（依需求端會議紀錄）：
- 出勤與請假改「天＋小時」顯示（1 天 = 8 小時，例「1天2小時」，不寫「1.25天」）；請假表單同步；計算仍以小時為準。我的選擇：半小時保留一位小數（「1天2.5小時」），已由你確認。
- 所有表單送出後一律跳到「表單追蹤」；補忘刷由系統列出有異常的日期，員工用下拉選取。
- 表單簽核頁每個欄位都能篩選；主管可全選一鍵核准，也保留逐筆核准／駁回。
- 薪資計算拆成月薪制、時薪制、拆帳制三個頁籤；司機暫定在月薪制內加「月薪＋拆帳」選項；拆帳制從業務資料整合拉出；薪資試算（全員）與薪資計算機（個別）保留。人事資料新增底薪、專業加給（欄位清單由人資提供；年薪不顯示）。
- 勞保、健保、勞退各有獨立分級表；政府約每年公告一次，公司每三個月依分級表調整一次投保等級。
- 組織架構連動所有下拉選單；薪資發放簽收清冊每人一頁、負數代扣單；課程積分暫緩，等政府系統確認。

我做的設計選擇（請需求端與人資覆核）：
- 勞健退：依薪資月份自動選用有效的分級表；上傳政府公告 PDF 只在瀏覽器讀取，人資看過預覽、確認後才依生效日啟用，不自動生效；每版留 SHA-256 與上傳紀錄，可作廢（寫原因）。每季（1、4、7、10 月）用「前三個月平均經常性薪資」建議新級距，人資核可後才生效（你選的做法）；加班費是否算進經常性薪資預設不算，請人資確認。
- 更正：會議筆記寫勞保最低投保薪資 11,100，實際最低是 29,500（116 年 30,900），11,100 只適用「部分工時且薪資低於最低工資」。116 年勞保合計費率 13% 的拆分與尾數處理尚未查證，畫面標「尚未查證」；職災費率每單位不同，要人資填。
- 組織架構單一來源：「公司 → 機構／地點 → 部門 → 職稱」只在「組織架構設定」維護，正式組織圖、新增員工、員工資料都由它長出來；職稱屬性（時薪／拆帳、司機、需繼續教育積分、單位主管）取代寫死的職稱判斷。尚未統一：權限對照表的職稱欄位仍是需求端 Excel 的身分欄位；組織圖上各單位的職稱文字仍是文字；「居服員且不在牛津」的拆帳判斷仍寫死；二館、三館地點待補。
- 簽核申請單（報價單、出差申請、零佣金申請）：路徑依申請人在組織圖 V3 上的位置往上排；V3 有、示範人員沒有的職位（居服主管、A個管主管）標空缺並略過，V3 沒有的職稱（護理師、系統管理員）暫依直屬主管。辦理期限預設 3 天、逾期提醒、核准後由申請人或人資結案，這三項是我先訂的。
- 欄位篩選：請假審核、簽核申請單、薪資試算表、出勤明細、勞健退、權限對照表都有；篩選只改變畫面，合計與匯出仍是全部資料。
- 欄位排序（11/23）：點表頭排序，由小到大 → 由大到小 → 回原順序；數字照數值、時數照小時（1 天 = 8 小時，與出勤顯示一致）、編號自然排序、空白與「待設定」永遠排最後；分組標題不動、只在組內排；只改顯示順序，合計與匯出不變。限制：一次只能依一欄。我的設計選擇（請覆核）：1 天 = 8 小時、空白排最後。
- 11/25 第六次會議之後的兩項修正：①業績獎金區間改依「拆帳薪資累積金額」（會議確認；原先用服務金額是我的推測）；前端與後端（拆帳引擎、拆帳制檢視、薪資單文字）一致，九月真實檔的獎金合計約降為原來的一半。②計薪制度依公司別顯示：誠馨協會、誠芯＝月薪＋拆帳；牛津＝月薪＋時薪；誠馨健康＝月薪；選「全部公司」三種都顯示；權限仍先套用；司機的「月薪＋拆帳」只在有拆帳制的公司出現。我的設計選擇（請覆核）：共用行政（HQ）先當月薪（會議沒提）；不在表內的單位三種都顯示。待確認：誠芯是否確實有拆帳（摘要漏列、清單有列）；薪資制度頁的權限（第六次紀錄寫僅系統管理員與人資，另一份寫含管理者）。另：會議決定勞健保「遞延一個月、依帳單扣款」，不預扣；前面做的自動代扣因此只當試算與核對工具，預設仍照清冊。
- 月薪制三欄（11/25 薪資制度設定紀錄）：人事資料設定「本薪、專業加給、其他加給」，月薪＝三項加總（程式裡所有讀 `salary` 的地方照舊）；特休、年終以三項加總計算；請假、遲到扣薪與加班費仍以本薪＋專業加給計（11/4 規則）。我的設計選擇（請覆核）：其他加給不納入扣薪與加班費基準（會議沒明講）；勞健保投保薪資與基本工資檢查用三項加總；專業加給超過（月薪－其他加給）時封頂。未設定明細的示範資料：專業加給＝月薪 12%、其他加給 0。待做：連後端版的薪資紀錄加「其他加給」欄位與遷移；年終獎金計算；員工名冊匯出的欄位。
- 拆帳金額設定頁（11/25 會議：金額參數由人資自行調整）：給付表、業績獎金區間、偏鄉津貼金額依「生效月份」分版本，改動另存新版本、不覆蓋舊月份（已算過的月份不變）；同月份再存＝取代該版本；有驗證（整數、不重複、獎金區間相接）；只有人資可改。預設版＝10/28 給付表。我的設計選擇（請覆核）：偏遠區名單固定；假日總薪由「計薪＋假日津貼」算出，不單獨輸入；展示站只存瀏覽器，連後端版之後接既有的給付表版本接口。待確認：誰可以改（目前＝薪資試算的編輯權限，即人資）、改動要不要另一人覆核。
- 勞健保試算工具（11/25 會議：HR 輸入投保級距、加退保日期，帶出勞保、健保、勞退預扣金額，用於員工離職預扣）：放在薪資計算 › 勞健退頁，估算用，不是扣款來源（會議決定勞健保遞延一個月、依帳單扣）。我的設計選擇（請覆核）：整月＝30 天、部分月份用實際日數（含加退保當天）；勞保與勞退依日數 ÷ 30；健保預設有投保的月份整月計（可改按日數或不計）；金額四捨五入到元；不含職災。待確認：健保月中加退保的實際規則、勞保局試算表的進位方式（建議拿幾組勞保局試算結果對照）。
- 2026-12-03 — The 12 action items were rewritten to the current progress (status chip per item, built vs still needed, dues replaced by TBD because every old date had passed; counts 4 decide / 5 material / 2 IT / 1 later). The guide's older priority table, colleague message and agenda (11/4 meeting) are kept as a record and marked as such.
- 2026-12-03 — Permission matrix and titles linked: each title carries a permCol (matrix column) edited only in Organisation settings; a role's column is now its persona's title's column (homelead/cmlead fixed to hsv/cml because no title exists for them); new titles start unlinked and are flagged; deleting a sub-category column unlinks its titles; the matrix page lists titles per column; the employee record shows the column; the hard-coded home-care-worker-outside-Oxford revenue-share rule became title flag hourly + company pay systems. The 15 roles map to the same columns as before. Not yet: backend (still the employee role field), org chart role text, the fine-grained permission table by title.
- 2026-12-02 — Back-office page reads the extra sheets of the 仁寶 workbook in the browser (AA / transport / additions / deductions / insurance; only names, months, items, amounts leave the browser) and writes them through the existing POST /rows. Sheets that were read replace those items (people absent that month go to 0); the rest, plan, lead and withholding mode stay; transport sheet has no month so it takes the chosen month; transport 'rural' and other types go to other-additions with a warning (possible double count with the 600 remote allowance — to confirm); unmatched names are listed and skipped; published months are refused.
- 2026-12-02 — Backend revenue-share: team-lead allowance (isLead: 組長津貼 column × items served; hand-keyed lead skipped to avoid double counting) and automatic labor/health/pension withholding (row-level insurance data and insMode; default stays the ledger per the 25 Nov meeting; auto = labor by days/30 with separate rounding, health whole month, pension by days; both figures returned for the bill check; migration 013). Same numbers as the portal (30,300 / 1 dependant / 3% / 15 days → 378 + 940 + 455 = 1,773). Not yet: reading the AA / transport / additions / deductions / insurance sheets from the 仁寶 workbook in the back-office web page (still browser-side in the portal).
- 2026-12-02 — Insurance engine ported to the backend (`server/insurance-engine.js`, `insurance-config.json`, `/api/pay/insurance` rates + estimate; same rules as the portal: separate-rounded labor parts, 30-day basis, NHI whole month on enrolment / nothing on mid-month withdrawal, pension by days/30, occupational salary 29,500–72,800). The config must equal the portal's INS_TABLES/INS_RATES (tested) and a 200+ case grid compares portal and backend figures. Not yet: per-employee monthly premiums, payslip withholding, uploaded grade tables stored in the database. Provisional parts are listed in docs/UAT_PRECHECK.md.
- 2026-12-02 — UAT prepared (not started): `docs/UAT_PLAN.md` (scope, roles, devices, severity, exit criteria, 45 scenarios), `docs/UAT_PRECHECK.md` (17 rules still provisional, 8 real-data reconciliation items, known limits) and an Excel tick-sheet. UAT itself needs real users on real devices and real payslips/bills; engineering tests do not replace it. Exit criteria are a proposal for the project lead to confirm.
- 2026-12-02 — Backend parity: salary entries gain other_allowance (migration 012, existing rows 0; API, import template, web pages, history, month segments). total = base + professional + other; deductionBase (leave/lateness/overtime) = base + professional only, matching the portal's provisional rule. Backend not deployed yet; the demo site is unaffected.
- 2026-12-01 — Mobile app parity and batch approval: missed-punch form lists this month's past weekdays with a missing punch in a dropdown (as the portal does), refuses future dates and a duplicate date+kind (withdrawn/rejected ones don't count); the manager queue gets a type filter and tick-several "approve selected" (approve only: rejection still needs a reason per request; multi-step requests advance one step). Ticking does not re-render so typed rejection reasons survive. Demo data on the device only.
- 2026-12-01 — Payslip PDF draft: a print-styled A4 slip (browser Print › Save as PDF, no PDF library, so no bulk generation) from the HR payslip drawer and the employee's own 薪資袋. Employee-facing only (no employer cost); account number masked to the last four digits; cash staff marked; red "draft" banner. Covers monthly and hourly pay; revenue-share (仁寶) slips are not covered. Layout and fields are provisional until the colleagues supply the real monthly-pay and revenue-share payslip formats.
- 2026-12-01 — Health insurance in the estimate tool now follows the NHI rule by default (Act art. 30): whole month in the enrolment month, nothing in the withdrawal month, but withdrawal on the last day of the month still pays the whole month; the old whole-month, by-days and none options stay. Not done: same-month enrol+withdraw (treated as 0, to confirm), the two exceptions (unpaid partial month, compulsory withdrawal), dependants (follow the insured). Occupational-injury premium now uses its own insured salary (floor 29,500, cap 72,800; equals labor between 29,500 and 45,800; labor 11,100–28,590 → 29,500; higher pay must be entered separately). Pension unchanged (matches the MOL description).
- 2026-12-01 — Mobile app: manager mode (demo). Role button staff/manager; manager tabs 待簽核/已處理 for colleagues' requests (leave, overtime, missed punch, 申請單) whose current step is 日照主管（業務負責人）; approve, or reject with a mandatory reason; multi-step requests leave the manager's queue after their step; own requests never appear (no self-approval, same as the portal). Fictional data on the device only; not connected to the backend.
- 2026-11-30 — Labor-insurance maths aligned to the BLI worked examples (bli.gov.tw 0014162 and its 115/116 calculation sheets): ordinary-accident and employment-insurance parts are rounded separately (4 decimals truncated, then to the yuan, min 1) and added; days use the 30-day basis (enrol: day..month end, 31st = 30th, Feb 28 = 3 days; withdraw: 1st..day, 31st = 30, Feb 28 = 28; same month: day..day). Rates confirmed: 115 = 11.5% + 1%, 116 = 12% + 1%. Not covered by that page and still assumptions: health insurance for part months, pension proration.
- 2026-11-30 — Mobile app completed: leave hours shown as days+hours (1 day = 8 h); 5th tab 申請單 (quote / trip / zero-commission forms, my list with provisional 3-day due date, overdue, withdraw, close; V3 day-care path preview, no amount thresholds yet); same guards as the portal for leave (weekend, hours vs working days, 8 h per-day cap) and overtime (no future dates, overlap incl. past midnight, 46 h/month). Not done: approver side on phone, backend sync — demo only.
- 津貼清冊與勞健退核對的整理（11/29，依 11/25 會議）：月薪制津貼清冊範本預設只帶職稱為居家服務督導與 A 個管（對應職稱「個案管理員」，待確認）的在職月薪制員工，其他人用 Portal 選單加入（Excel 內下拉選單我們的產生器不支援）；項目為訪案津貼、超案獎金、獎勵獎金（舊稱激勵獎金仍接受）、其他（一筆金額加說明），薪資單新增「其他津貼」行。拆帳制的自動代扣改名「勞健退核對」：會議決定勞保與健保依帳單、遞延一個月扣、不預扣，所以預設與正式扣款＝扣項清冊，自動計算只供核對帳單或帳單未到時的預扣參考，並顯示與清冊有差異的人數。
- 拆帳制補齊四項（11/25，需求端規則）：服務獎勵金＝「員工AA碼拆帳明細」分配金額加總（多人分配已在分配比例中算好）；交通津貼＝「交通津貼」表金額加總；其他加項、其他扣項＝清冊該月該人金額加總；實發＝服務計薪小計＋四項。檔案只在瀏覽器讀，只留彙總，不留身分證字號、個案姓名、備註。欄位用表頭文字找（規則文件的欄位字母與實際檔案對不上）。我的設計選擇（請覆核）：①交通津貼表沒有月份，當成與 AA 明細（沒有 AA 則是服務紀錄）同月；②AA 明細裡混入的其他月份資料不算進本月並提醒；③司機「月薪＋拆帳」仍只用服務計薪小計。（11/25 後續）勞健退自動代扣與組長津貼已加入：投保資料（勞保投保薪資、健保投保金額、眷屬、勞退提繳工資、自提%、投保日數）由頁面填寫或同一本活頁簿的「投保資料」工作表匯入；預設照扣項清冊，選自動計算後只有填了投保資料的人改用，清冊上同人的勞保、健保、勞退列不再扣；勞保、勞退依日數 ÷ 30、健保整月（我的設計選擇，待確認）。組長津貼：勾選組長者自己服務的每項加「拆帳金額」表「組長津貼 4%」欄金額（專案負責人 11/25 決定）；勾選後不再算清冊的「組長津貼」。待需求端確認：業績獎金區間基準是「服務金額」還是「拆帳薪資（所得）」（九月真實檔試算：前者的獎金合計約是後者的兩倍；畫面會同時列出兩個金額）；10 公里每趟 30、20 公里每趟 60、偏鄉區每趟 60 是從檔案反推（驗算吻合），請確認；偏鄉區每趟 60 與「偏遠區每案每月 600」是否各自成立、會不會重複；扣項清冊手動登錄的勞保、健保、勞退代扣與日後自動代扣如何避免重複；加項清冊的「病假」「喪假」類項目是什麼性質（歸在加項是否正確）；服務獎勵金明細有一列日期為 2026-08，是否打錯。

待需求端確認：簽核表單欄位、各層金額門檻（三種表單是否相同）、辦理期限天數、誰可以結案、空缺職位略過或指定代簽、誰可以送單、出差申請與公出差旅單是否合併、通知與代理人、二館與三館地點、勞健退與帳單對帳的範本、116 年勞保費率拆分。

- 2026-11-19 — 簽核申請單（報價單、出差申請、零佣金申請）上線展示站：私人秘書 › 簽核申請單；依申請人直屬主管逐層往上簽到管理者、老闆；駁回必填理由、可抽單、不能簽自己的單；金額規則可由管理者／系統管理員暫設（預設每層都簽）。欄位與正式金額門檻仍待需求端提供；「出差申請」與既有「公出差旅單」是否合併待確認。
- 2026-11-19 — 簽核申請單改依組織圖 V3 職位順序（不再沿示範人員的直屬主管推）：找不到人的職位標「空缺」並略過；V3 沒有的職稱暫依直屬主管；補上部門、辦理期限（預設 3 天，暫定）與逾期提醒、已結案（申請人或人資結案，暫定）。待需求端確認：欄位、金額門檻、期限天數、誰結案、空缺職位略過或指定代簽。

## 2026-11-23 後端：先備好檔案儲存層（不等 GCP 帳號）
- 目的：拿到 Cloud Storage 時，只要設環境變數就能接上。做了：`server/storage.js`（介面＋記憶體、本機、GCS 三種實作）、`attachments` 資料表（不可改、不可刪列）、請假／加班／補打卡申請單的附件 API、設定檢查、`setup.sh` 建私有儲存桶並只給執行用服務帳號、`deploy.sh` 傳 `STORAGE_DRIVER=gcs`。
- 我的設計選擇（請覆核）：①「刪除」只標記，檔案保留到保存期限（預設五年，同申請單），因為個資保存與刪除政策還待確認；②只收 pdf、圖片（含 HEIC）、Word、Excel，每張單最多 5 個、單檔預設 10 MB；③只有申請人本人、單還在簽核中才能上傳或刪除；④正式環境一定要用 `gcs`（Cloud Run 的磁碟重啟就消失）；⑤下載每次都寫稽核紀錄，診斷證明是敏感資料。
- 還沒驗證：GCS 驅動只用假的 client 測過，真實 Cloud Storage 要拿到儲存桶後實測一次。網頁畫面、簽核申請單與勞健退公告接上這一層、到期清除排程都還沒做。

## 2026-11-23 員工操作全面檢查
- 做法：腳本掃過所有身分 × 所有頁面 × 中英文 × 電腦與手機寬度（頁面出錯、undefined／NaN、橫向超出、欄位沒有名稱），再用不正常輸入實際操作員工的各張表單。
- 修正：重複請假與重複加班（含跨夜）擋下；加班單不能選未來日期（改用預先加班單）；必填欄位只有空白擋下；標籤連到欄位（524 個無名稱欄位 → 0）；語言切換保留填到一半的內容；後端附件格式與網站上傳欄位一致，兩邊清單有測試比對。
- 我的設計選擇（請覆核）：①預先加班單與事後加班單同一時段不算重疊（是正常流程）；②已駁回、抽單、銷假的單不擋重疊；③加班單不能選未來日期。
- 待需求端確認：補請假可追溯多久、請假最遠可排多久、單日加班上限、附件大小上限。
