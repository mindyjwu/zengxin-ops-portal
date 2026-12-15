# 後端架構與部署（第一版切片）

## 現在有什麼（已用測試驗證，在本機執行）
```
手機／瀏覽器 ──HTTPS──▶ Cloud Run（server/，Node + Express）──▶ Cloud SQL（PostgreSQL）
                              │
                              └─▶ Google：驗證 ID token（google-auth-library）
```
- `server/app.js`：API（登入、`/api/me`、`/api/punch`、`/api/punches`、`/api/audit`）
- `server/auth.js`：Google ID token 驗證、簽章 cookie 工作階段、登入限流
- `server/permissions.js` + `server/roles.json`：**伺服器端**權限（規則取自網站的 ROLES，測試檢查兩邊一致）
- `server/db.js` + `server/migrations/`：資料庫連線與建表（正式用 PostgreSQL；本機與測試用 PGlite，同一套 SQL）
- `backend/punch-ip.js`：伺服器自己讀 IP、辦公室網段比對、五年保存日
- `server/employees.js`：員工與角色管理 API（新增、修改、停用、改角色、CSV 批次匯入）
- `web/`：**連後端版網站**。登入頁（`index.html`）→ 應用程式（`app.html`＋`main.js`：首頁、申請、我的申請、待我簽核、稽核紀錄）；員工管理頁（`admin.html`）。沒有行內腳本與樣式，內容安全政策才能收緊。和展示版（`ltc-portal.html`，放在 GitHub Pages）完全分開
- `server/requests.js`、`server/leave-rules.js`：請假、加班、補打卡與簽核 API（`/api/leave`、`/api/overtime`、`/api/punch-fix`、`/api/requests`、`/api/requests/inbox`、`/api/requests/:id/approve|reject|withdraw|cancel`、`/api/leave/balance`）；設計說明見 `docs/learn/03-requests-design.md`
- `server/storage.js`、`server/attachments.js`：**檔案儲存層與附件**（見下面「檔案儲存」）
- `Dockerfile`：打包成容器

## 本機執行
```bash
npm install
npm run test:unit        # 後端測試（含資料庫，用 PGlite，不用另外裝資料庫）
npm run server:dev       # 開 http://localhost:8080 ：假登入（manager@example.test、hr@example.test、a@example.test＝員工、admin@example.test）
                         # 登入後是 /app.html；員工管理頁 /admin.html
                         # 會自動寫入虛構示範員工；資料只在記憶體，重啟就清空
```

## 環境變數
| 名稱 | 說明 | 正式環境 |
|---|---|---|
| `DATABASE_URL` | PostgreSQL 連線字串（Cloud SQL） | 必填 |
| `SESSION_SECRET` | 簽 cookie 用的密鑰，至少 32 字元，**不能放進程式庫** | 必填（放 Secret Manager） |
| `GOOGLE_CLIENT_ID` | Google OAuth 用戶端 ID | 必填 |
| `ALLOWED_DOMAIN` | 只允許這個 Google Workspace 網域登入（例如公司網域） | 建議必填 |
| `ALLOWED_ORIGINS` | 網頁網址（逗號分隔），擋跨站請求 | 必填 |
| `TRUSTED_HOPS` | 伺服器前面有幾層可信任的代理（決定怎麼讀真實 IP，要實測） | 必填 |
| `BOOTSTRAP_ADMIN_EMAIL` | 第一位系統管理員（員工名冊是空的時才建立一次） | 只有第一次部署 |
| `STORAGE_DRIVER` | 檔案放哪裡：`memory`（只在記憶體，測試）、`local`（本機資料夾）、`gcs`（Google Cloud Storage） | 必填，只能是 `gcs` |
| `STORAGE_BUCKET` | Cloud Storage 儲存桶名稱（`STORAGE_DRIVER=gcs` 時） | 必填（`setup.sh` 會建，預設「專案ID-zengxin-files」） |
| `STORAGE_DIR` | 本機資料夾（`STORAGE_DRIVER=local`；沒指定驅動但有設這個，就用 local） | 不能用（Cloud Run 的磁碟重啟就消失） |
| `MAX_UPLOAD_MB` | 附件大小上限，1 到 25，預設 10 | 選填 |
| `ENABLED_MODULES` | 開哪些模組（逗號分隔）：`core`（永遠開：登入、打卡、請假／加班／補打卡簽核、附件、員工、稽核）、`svc`（仁寶）、`pay`（時薪、拆帳、月薪資料、勞健退、薪資單）。**沒開的模組路由不存在（404）、選單不顯示、`/api/me` 的相關旗標為 false。** 沒設定時：正式環境只開 `core`，本機與測試全開；不認識的名稱會拒絕啟動 | 選填（GitHub 變數 `PORTAL_ENABLED_MODULES`，預設 `core`；分批上線見 `LAUNCH_PLAN.md`） |
| `LOGIN_FAIL_MAX`、`LOGIN_WINDOW_MIN` | 登入失敗限流：同一個來源 IP 在 `LOGIN_WINDOW_MIN` 分鐘內最多失敗 `LOGIN_FAIL_MAX` 次，超過回 429（含 `Retry-After`）。計數存在資料庫（`login_failures`，幾個實例共用），**只算失敗**（Google 驗證失敗、網域不對、不在員工名單），成功登入不算；被擋的 IP 連正確的登入也先擋到窗結束。預設 20 次／10 分鐘 | 選填（1–1000 次、1–120 分鐘） |
| `DEV_LOGIN` | 假登入，只在非正式環境有效 | 不要設（設了會拒絕啟動） |

## 上線
要你操作的部分、一鍵建置腳本、部署流程、費用與資安設計，都在 `docs/DEPLOY.md`；勾選清單在 `docs/GCP_CHECKLIST.md`；備份還原與維運在 `docs/RUNBOOK.md`。

## 下一步（我來寫）
員工資料與請假、加班、簽核的 API；網頁前端改成呼叫 API（目前網站的資料還在瀏覽器）；匯入 104 與仁寶的正式流程；備份腳本與監控；更多伺服器端權限規則。

## 用真實 Google 登入測試（本機，用個人測試專案、虛構資料）
1. 在 Google Cloud 測試專案建立 OAuth 用戶端 ID（網頁應用程式），「已授權的 JavaScript 來源」加入 `http://localhost:8080`；同意畫面保持「測試中」，把你的 Gmail 加進測試使用者。
2. 在 repo 資料夾執行：`GOOGLE_CLIENT_ID=你的用戶端ID SEED=1 DEV_LOGIN=1 node server/index.js`
3. 因為登入用 email 對到員工，先把你的測試 Gmail 加成員工：用假登入以 `manager@example.test` 進 `/admin.html` 新增，或改 `server/seed.js` 的示範 email。
4. 開 http://localhost:8080 ，按「用 Google 登入」。
**正式環境不要設 `DEV_LOGIN`，也不要用個人專案放真實員工資料。**

## 檔案儲存與附件（/api/requests/:id/attachments）
**為什麼先做這一層：** 之後拿到 Cloud Storage，只要設兩個環境變數（`STORAGE_DRIVER=gcs`、`STORAGE_BUCKET`），其他程式不用改；在那之前用記憶體或本機資料夾照樣開發與測試。
- 介面（`server/storage.js`）：`put`、`get`、`exists`、`delete`、`list`，三種實作（記憶體、本機、GCS）通過同一組測試。鍵由系統產生（`attachments/類別/擁有者/年/隨機碼.副檔名`），不含使用者輸入的檔名；已存在的鍵不能被覆蓋；本機實作先寫暫存檔再改名。
- 資料表 `attachments`（`011_attachments.sql`）：誰、何時、檔名、類型、大小、SHA-256、儲存位置、保存期限（預設五年，申請單的附件跟申請單一致）。**不能改、不能刪列**，「刪除」只是標記 `deleted_at`，檔案先保留：個資保存與刪除政策還待確認，所以不立刻抹掉，之後再做到期清除。`owner_kind` 已預留 `biz_request`（簽核申請單）與 `insurance_notice`（勞健退公告 PDF 原始檔）。
- API（請假、加班、補打卡申請單）：`POST`（檔案內容放在請求本文，檔名放標頭 `X-Filename`，要先用 `encodeURIComponent`）、`GET`（列表，只有中繼資料）、`GET /:aid`（下載）、`DELETE /:aid`。上傳與刪除只有**申請人本人、而且單還在簽核中**；看與下載是申請人、直屬主管、有管理權限者。
- 檢查：白名單（pdf、png、jpg、jpeg、heic、heif、doc、docx、xls、xlsx）；副檔名要和檔案開頭的位元組一致；每張單最多 5 個；大小上限由 `MAX_UPLOAD_MB` 決定。下載一律當附件下載並加沙盒標頭；每次上傳、下載、刪除都寫稽核紀錄；下載時重算雜湊值，不一致就拒絕（500 `integrity_check_failed`）並寫稽核。
- 沒設定儲存（正式環境沒傳 storage）時回 503 `storage_not_configured`，不會偷偷存在會消失的地方。
- **還沒做：** 網頁畫面（請假單附件上傳按鈕）、簽核申請單與勞健退公告接上這一層、保存期限到期的清除排程、病毒掃描、GCS 驅動對真實 Cloud Storage 的驗證（目前只用假的 client 測過，拿到儲存桶後要實測一次）。

## 職務代理人（12/9 會議）
- **流程：**請假單 申請人 → **職務代理人** → 直屬主管 → 人資 → 核准（加班與補打卡沒有這一關）。新增狀態 `delegate`（待代理人確認），migration 017：`requests.delegate_id`、狀態與關卡的檢查、狀態守衛觸發器、請假時間重疊檢查（等代理人的單也算占用時間）、設定表 `leave_settings`。
- **API：**`POST /api/leave` 多一個 `delegateId`；`GET /api/leave/delegates`（挑代理人用，只給在職同事的編號與姓名，不含 email 與角色）；`GET /api/leave/settings`、`PUT /api/leave/settings`（人資，`delegateRequired`）；`PATCH /api/requests/:id/delegate`（申請人在等代理人時改選另一位）；單據詳情多 `delegateId`、`delegateName`；簽核歷程的關卡多「delegate」。
- **權限：**只有被指定的代理人看得到待辦並能處理（主管與人資這時還不能動）；代理人同意後主管才看得到；同意後代理人仍看得到那張單但不能再動；換人後舊代理人立刻失去權限；每個動作寫稽核紀錄。
- **暫定規則（同事還沒回覆，請確認）：**① 預設**一定要選代理人**（104 的流程如此，`delegateRequired` 預設 true，人資可關成選填；選了就照樣走這一關）；② 代理人只能是在職的別人（不限同單位、也沒有檢查他那天是否請假）；③ 代理人可以**同意或婉拒**，婉拒要寫理由，**單就結束**（已駁回），請申請人重送；④ 代理人沒回應就**一直等**，申請人可以改選另一位或抽單（沒有自動逾時、沒有提醒信）；⑤ 等代理人的單也占用請假額度與時間。
- 網頁：請假表單多「職務代理人」下拉（必填時有標示）；單據頁顯示代理人，申請人在等代理人時有「改選」；代理人看到「同意代理（送主管簽核）」與「婉拒代理（要寫理由）」。**人資改設定目前只能用 API，沒有畫面。**展示站與手機示範版沒有改。

## 病假收據（12/9 會議）
- **規則（來自 104 企業大師演練）：**病假要附診所收據，只收 **PDF 或照片**（pdf、jpg、jpeg、png、heic、heif、webp），可以**事後補送**（就醫當天常常還拿不到）。哪些假別要收據放在資料裡（`leave_types.receipt_required`，migration 016），只有「病假」（12/10 確認：其他假別都不需要收據，包含公傷病假與生理假）。
- **送出時不擋、之後追蹤：**病假可以先送出；回應與單據詳情多一個 `receipt`：`{required, status: pending|provided, count, pendingDays}`。沒附檔＝待補；附了任何一個檔案＝已提供。其他假別與其他單是 `null`。
- **簽核的人不被擋住：**主管與人資看得到「收據還沒補」，但不會因為沒有收據而不能核准（因為本來就可以事後補）。
- **補送與刪除：**申請人在簽核中、**核准後**都能補送收據（被駁回、抽單、銷假的單不行）；刪除只能在簽核中（核准後只能多傳一份，已核准的假單收據不能被抽掉；舊檔只是標記刪除，稽核紀錄都在）。上傳與下載都寫稽核紀錄。
- **待補收據清單：**`GET /api/requests/receipts-pending`（人資與管理階層；一般員工 403 並寫稽核）：還有效（簽核中或已核准）、要收據、沒有附檔的病假，等最久的排前面，附 `pendingDays`。`/api/me` 的 `canSeeReceipts` 決定要不要顯示導覽列「待補收據」。
- **沒有判斷逾期：**補送期限是幾天、從哪天算起、逾期怎麼處理（改事假？人資另外處理？）同事還沒回覆，所以現在只列出「已經等了幾天」，沒有逾期判斷、也不自動改假別。
- 網頁：請假單選病假時有提醒；送出後直接帶到單據頁，上面有收據區（警示、上傳、已附檔案清單）；人資有「待補收據」頁。展示站（`ltc-portal.html`）與手機示範版沒有改，仍然是附件選填。

## 簽核申請單：報價單、出差申請、零佣金申請（/api/biz，屬 core 模組；12/9）
- **路徑**（`server/biz-chain.js`，資料 `server/approval-v3.json`，取自組織圖 V3，測試比對展示站）：依申請人**職稱**在圖上的位置往上排；圖上有、現在沒有人的職位＝空缺，自動略過（仍顯示）；職稱不在圖上（護理師、系統管理員）或沒設職稱，改依**直屬主管**一路往上（離職的主管不簽，但穿過他繼續往上）。金額規則決定簽到第幾層，只算有人的層。
- **送出時把路徑存起來**（`biz_steps`）：之後職稱或主管改了，已送出的單不變。簽核紀錄 `biz_log` 只能新增（資料庫觸發器擋改與刪）；狀態只能走 簽核中 → 已核准／已駁回／已抽單、已核准 → 已結案（資料庫擋跳躍）。
- API：`GET /config`（表單欄位、辦理期限、金額規則、V3 層級、暫定項目清單）、`PUT /settings`（辦理期限 1–60 天、金額規則；**要能管權限的人**，稽核紀錄留前後值）、`GET /path?amount=`（送出前預覽誰會簽）、`POST /requests`、`GET /requests`（我的）、`GET /requests/inbox`（輪到我簽的）、`GET /requests/:id`（申請人、路徑上的人、管理階層才看得到；其他人 403 並寫稽核）、`POST /requests/:id/approve|reject|withdraw|close`。
- 規則：只有「輪到的人」能簽、申請人不能簽自己的單、駁回要寫理由、只有申請人能抽單、核准後由申請人或人資結案、金額是 0 以上的整數元、出差返回日不能早於出發日。辦理期限＝送出日加天數（預設 3 天，送出時存起來），逾期＝簽核中且今天（台北）已超過期限。
- **和展示站不同的地方（我自己決定的，請確認）：** ① 路徑上完全沒有人可以簽時，**不自動核准**，回 422 `no_approver`（請人資補職稱或直屬主管）；只有申請人本身就在圖上最上層（老闆）才直接核准。展示站是自動核准。② 同一職位有好幾個人時：先選申請人的直屬主管（如果他就是這個職位），否則員編最小的。③ 保存五年（5 或 7 年待確認）。
- 員工資料多了兩個欄位：**職稱**（代號或中文名稱，`GET /api/employees/titles`）與**直屬主管**（員編，不能是自己、不能繞圈）；人資（能編輯員工）可以改，每次改職稱都在稽核紀錄留前後值；批次匯入 CSV 多一欄「職稱」（空白不會清掉原本的）。**誰能改職稱還沒決定**（職稱決定誰簽什麼，暫由人資改）。
- 網頁：`#/biz`（新增、待我簽核、我的申請單、V3 層級、金額與辦理期限設定）、`#/biz/new-quote|new-trip|new-zero`（含路徑預覽）、`#/biz/編號`（詳情與簽核動作）；導覽列「簽核申請單」有自己的待簽徽章。員工管理頁多了職稱與直屬主管欄。
- **還沒做：** 附件、email 通知、逾期提醒、多人共同簽核（會簽）、代理人、簽核層級的自訂流程、金額門檻（需求端還沒給）。

## 仁寶匯入與儀表板（/api/svc）
- `POST /api/svc/imports`：瀏覽器解析後只送彙總（需「居服個案」可編輯）；取代同月份舊資料；稽核 `svc_import`。
- `GET /api/svc/imports`、`/months`、`/dashboard?month=`、`/workers?month=&day=`（需可檢視）。
- `GET /api/svc/pay?month=&plan=A|B`：拆帳制計薪草稿（需薪資權限；稽核 `svc_pay_view`）；給付表在 `server/svc-config.json`。
- 網頁：`#/svc`（儀表板）、`#/svc/workers`、`#/svc/import`、`#/svc/pay`；解析程式 `web/svc-parse.js` 與展示版同源。

## 牛津居家時薪制（/api/pay/hourly）
- 權限：看＝薪資權限＋頁面 `pay.run` 不是「不可」；改規則、匯入、代扣、刪除＝薪資權限＋`pay.run` 為「可編輯」（目前只有人資）；較早到職勾選＝`editEmp`＋薪資權限。
- `GET /rules?month=` 取得該月適用的規則與版本列表；`PUT /rules` 新增版本 `{effectiveFrom, config}`（檢查：級距由小到大、倍率與金額範圍、進位方式；日別與時段固定）。
- **真實規則不在程式裡**：`server/hourly-rules.default.json` 只有範例規則（假數字）。人資用「規則」頁（`PUT /rules`）輸入真實規則，存成有「生效月份」的版本；沒有版本的月份用範例規則，**不能發布**（`POST /publish` 回 409 `rules_not_set`），結果頁會標示。`__tests__/no-real-pay-rules.test.js` 擋下公開倉庫裡出現規則形狀的真實數字。
- `POST /rows` `{month, mode: upsert|replace, rows}` 匯入每月輸入（最多 600 人；工號、分鐘、金額逐項檢查）；`PUT /deductions` 更新代扣（回報名單裡沒有的工號）；`DELETE /rows/:month/:empNo`；`PUT /early/:id` 勾選較早到職。
- `GET /results?month=` 依該月適用的規則計算；名冊裡有這個工號就用員工資料的勾選。每次變更與查看都寫稽核紀錄（`pay_rules_change`、`pay_rows_import`、`pay_deductions_import`、`pay_row_delete`、`pay_early_tier`、`pay_hourly_view`）。
- 資料表在 `server/migrations/006_hourly_pay.sql`。網頁：`#/pay`、`#/pay/import`、`#/pay/rules`；解析程式在 `web/svc-parse.js`。

### 用仁寶服務紀錄算分鐘數（/api/pay/hourly）
- `GET /from-svc?month=&withAA=1` 預覽；`POST /from-svc {month, withAA}` 寫入（只更新服務分鐘、加班分鐘與選擇帶入的 AA 次數）；`PUT /daytype-map {label, type}` 歸類加班類型標籤；`PUT /name-map {worker, empNo}` 指定仁寶姓名的員編。全部需要能改薪資的權限，並寫稽核紀錄。
- 切小時的規則在 `server/hourly-split.js`（純函式）；資料表 `007_hourly_from_svc.sql`。仁寶匯入的彙總多了 `who[姓名].byLabel[日期][標籤]`（分鐘）。

### 薪資單（/api/pay/hourly 與 /api/payslips）
- 人資（可編輯薪資試算）：`POST /publish {month, acknowledgeWarnings}` 發布並鎖定（存快照）；`POST /reopen {month, reason}` 退回（原因至少 5 字）；`GET /payslips?month=` 全部、`GET /payslip?month=&empNo=` 單張（可檢視者也能看）；`GET /events` 發布與退回紀錄。已發布的月份，`/rows`、`/deductions`、刪除、`/from-svc` 都回 409 `month_published`。
- 員工：`GET /api/payslips/mine`、`GET /api/payslips/mine/:month`（只有自己、已發布）。
- 網頁：`/payslip.html?month=&emp=`（單張）、`&all=1`（全部）、`&mine=1`（員工自己的）；資料表 `008_payslips.sql`。

## 拆帳制（/api/pay/split）
- 權限同時薪制。`GET /rules?month=`、`PUT /rules`（給付表、業績獎金區間、偏鄉津貼、加項或扣項，有生效月份）；`POST /rows`（方案與加扣項）、`PUT /deductions`、`DELETE /rows/:month/:empNo`；`GET /results?month=`（對不到員編的列在 `unmatched`）；`/payslips`、`/payslip`、`/publish`、`/reopen`、`/events` 與時薪制相同（`server/pay-months.js`）。
- **組長與勞健退自動計算（12/2，migration 013）**：`POST /rows` 每列可再帶 `isLead`（勾組長：組長津貼＝給付表「組長津貼」欄 × 自己做的每一項；同時不算手動輸入的「組長津貼」，免得重複）、`insurance`（`labor`、`health`、`pension` 級距金額、`dep` 眷屬 0–9、`selfPct` 自提 0–6、`days` 投保日數 0–30 或空白＝整月；不存身分證字號）、`insMode`（`ledger` 預設＝扣項清冊，依帳單金額；`auto`＝用投保資料自動計算，勞保依日數 ÷ 30 分項進位、健保整月、勞退自提依日數）。結果每人多 `lead`、`leadAvail`、`leadManualSkipped` 與 `ins`（`mode`、`auto`、`ledger`、`diff`、`differs`：兩邊同時回傳供核對帳單）。自動與清冊二擇一、不會重複扣；選了自動但沒有投保資料就照清冊。計算在 `server/split-engine.js`，勞保部分用 `server/insurance-engine.js`。

- 引擎在 `server/split-engine.js`（純函式）；預設規則取自 `server/svc-config.json`；員工自己的薪資單用 `GET /api/payslips/mine/:month?kind=split`。網頁：`#/split`、`#/split/import`、`#/split/rules`；薪資單 `/payslip.html?kind=split&...`。

## 勞保、健保、勞退（/api/pay/insurance）
- 權限同其他薪資功能（看＝薪資權限＋`pay.run` 不是「不可」）；沒有登入 401、沒有權限 403 並寫稽核。試算不存任何資料，稽核只記月份範圍與天數、不記金額。
- `GET /rates?month=YYYY-MM` 該月適用的費率版本（含 `verified`）、分級表各級金額與職災薪資上下限；`POST /estimate {from, to, start?, end?, labor, health, pension, dep?, selfPct?, hmode?}` 離職預扣等試算（`hmode`：`rule` 預設＝依健保署規定｜`full`｜`prorate`｜`none`），錯誤回 400 與代碼（`bad_months`、`months_order`、`months_too_many`、`end_before_start`、`no_grade`、`bad_date`、`bad_amount`、`bad_hmode`）。
- 引擎在 `server/insurance-engine.js`（純函式，規則寫在檔頭）；分級表與費率在 `server/insurance-config.json`，**必須和網站的 `INS_TABLES`、`INS_RATES` 一致**（`__tests__/server-insurance.test.js` 比對；`__tests__/portal.e2e.test.js` 另用 200 多組案例比對網站與引擎的每一個數字）。人資在網站上傳的新分級表目前只存在網站，還沒存進後端——要上線前要補「版本存資料庫」。
- 還沒做：每位員工的月保費（要等後端算薪接上員工資料與投保資料）、薪資單的勞健保代扣。

## 拆帳制：讀仁寶活頁簿的其他資料（後台網頁「拆帳制 › 匯入」）
- 在瀏覽器讀同一份仁寶薪資活頁簿的「員工AA碼拆帳明細」「交通津貼」「其他加項」「其他扣項」「投保資料」（`web/svc-parse.js` 的 `extrasFromSheets`，讀法和營運入口一致），只留姓名、月份、項目、金額，不送身分證字號、個案姓名、備註；對到這個月有薪資的人（姓名去空白對仁寶居服員姓名）後，用既有的 `POST /rows`（upsert）寫入，**後端 API 沒有新增**。
- 對應：AA 碼分配金額→`aaReward`；交通津貼「10 公里」「20 公里以上」→`transport10`、`transport20`，「偏鄉」與其他類別→`otherAdd`（並提醒可能和偏鄉津貼重複）；其他加項依項目名稱→`intro`、`open`、`trainee`、`newhire`、`lead`、其餘`otherAdd`；其他扣項→`labor`、`health`、`pension`、`enforce`、`liability`、其餘`otherDed`；投保資料→每人的 `insurance`。
- 有讀到的工作表會**取代**那幾項（這個月沒出現的人歸零），沒讀到的項目與方案、組長、扣款方式照原樣；交通津貼表沒有月份，套用畫面上選的月份；已發布鎖定的月份不能寫；對不到的姓名只列出、不寫入。

## 月薪制薪資資料（/api/pay/salary）
- 權限同其他薪資功能（看＝薪資權限＋`pay.run` 不是「不可」；改＝該頁可編輯，目前只有人資）。
- `GET /?asOf=` 某天適用的底薪、專業加給與其他加給（含未登錄的人與提醒；合計＝三欄相加）；`GET /history/:empNo`；`GET /segments/:empNo?month=` 月內分段（按天數）；`POST /entries {empNo, kind: hire|raise|correction, effectiveFrom, baseSalary, professionalAllowance, otherAllowance（不填＝0）, reason, correctsId?}`；`POST /import {rows, reason}` 整份一起成功（每列可帶 `otherAllowance`）。其他加給不計入扣薪與加班的基準（基準＝底薪＋專業加給，見 `salary-engine` 的 `deductionBase`）。資料表欄位 `other_allowance` 由 migration 012 新增，既有紀錄補 0。
- 引擎在 `server/salary-engine.js`（純函式）；資料表 `010_salary.sql`，觸發器擋修改與刪除。網頁：`#/salary`、`#/salary/import`。
