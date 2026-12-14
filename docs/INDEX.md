# Project index — start here

One folder, one source of truth. Point any Claude surface (chat, Cowork, Code) at this file first.

| Where | What goes here |
|---|---|
| `/CLAUDE.md` | Project context + conventions (auto-read by Claude Code) |
| `/docs/INDEX.md` | This map |
| `/docs/DECISIONS.md` | Decision log + open questions (dated, one line each) |
| `/docs/TRACEABILITY.md` | Meeting asks (12/3, 12/9) and owner instructions → what was built → which tests → what is missing, plus what the tests do not prove |
| `/docs/ATTACHMENT_BACKUP.md` | Attachment bucket versioning and backup design: current state, risks vs protection layers, plan, restore steps, decisions needed (draft, nothing built) |
| `/docs/links.md` | Every useful link: Drive docs, vendor pages, subsidy programs, meeting invites |
| `/docs/deliverables/` | Exported Word/PDF files (cost analysis, meeting prep, estimation prompts) — name as `YYYY-MM-DD_topic_lang.docx` |
| `/guide.html` | User guide (Traditional Chinese) with walkthrough links |
| `/docs/ltc-portal-walkthrough.md` | Stakeholder walkthrough (about 17 minutes) |
| `/TEST_PLAN.md` | Test plan |
| `/docs/UAT_PLAN.md` | 使用者驗收（UAT）計畫：範圍、人員、通過標準、45 個劇本 |
| `/docs/UAT_PRECHECK.md` | 驗收前檢查清單：待確認的規則、需要真實資料對帳的項目、已知限制 |
| `/docs/deliverables/UAT驗收劇本與檢查清單.xlsx` | 驗收用 Excel：劇本（可勾結果）、待確認規則、對帳資料、問題單 |
| `/docs/BACKEND.md` | Backend architecture, local run, API notes |
| `/docs/DEPLOY.md` | Go-live: architecture, steps, cost, security design (Google Cloud) |
| `/docs/GCP_CHECKLIST.md` | Tick-box checklist: what to decide, who does what, go-live checks |
| `/docs/RUNBOOK.md` | Operations: rollback, backup and restore drill, secret rotation, monthly checks |
| `/docs/LOGIN_AND_VIEWS.md` | How sign-in works and what each of the 15 roles sees (table generated from the permission code and tested against /api/me) |
| `/docs/CLOUD_MEETING.md` | One page for the cloud meeting: cost estimate, 13 decisions, numbers to fill in (draft, 9 Dec 2026; prices unverified) |
| `/docs/LAUNCH_PLAN.md` | Backend launch plan in three batches: scope, gates, code gaps, risks, open decisions (draft, 8 Dec 2026) |

## Rules of thumb
1. If it was decided, it is in `DECISIONS.md` with a date. If it is not there, it is not decided.
2. Chat output worth keeping gets exported into `docs/deliverables/` the same day.
3. Anything containing real client financials or personal data belongs only in a **private** repo/folder — see the visibility note in `DECISIONS.md`.
