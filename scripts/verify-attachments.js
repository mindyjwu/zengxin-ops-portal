#!/usr/bin/env node
/**
 * 附件對帳：資料庫的 attachments 表是「哪些檔案應該存在、內容應該是什麼」的清單；這支把它和檔案儲存層（正式環境是 Cloud Storage）逐筆比對。
 * 設計：docs/ATTACHMENT_BACKUP.md（第 1 層）。用法：
 *   DATABASE_URL=postgres://… STORAGE_DRIVER=gcs STORAGE_BUCKET=… node scripts/verify-attachments.js [--json]
 * 檢查：
 *   缺檔        資料庫有紀錄、儲存層找不到檔案（含已標記刪除的：標記刪除不代表檔案可以不見，要保存到期限）
 *   大小不符    檔案大小和紀錄不同
 *   內容被改    檔案的 SHA-256 和紀錄不同
 *   多出的檔案  儲存層有、資料庫沒有（只提醒，不算失敗：多半是上傳到一半或資料庫還原到比較早的時間；程式沒有刪除權限，不會自己清）
 * 結束碼：0 沒問題　1 有缺檔／大小不符／內容被改　2 無法執行（連不上資料庫或儲存層等）
 * 報告分兩段：給人資看的（哪一張申請單、哪位員工、哪個檔名要補件）與給系統管理員看的（儲存位置、雜湊值）。
 * 不會把檔案內容、案號或身分證字號印出來；報告只含單號、員編、姓名、檔名。
 */
const { sha256 } = require('../server/storage');

const OWNER_LABEL = { request: '請假／加班／補打卡', biz_request: '簽核申請單', insurance_notice: '勞健保公告' };
const PROBLEM_LABEL = { missing: '檔案不見了', size: '檔案大小不對', hash: '檔案內容和上傳時不一樣' };

/** db 只要有 query(sql, params)；storage 是 server/storage.js 的介面（需要 get、list）。回傳 { ok, checked, problems, orphans } */
async function reconcile({ db, storage, prefix = 'attachments/' }) {
  const rows = (await db.query(`SELECT a.id, a.owner_kind, a.owner_id, a.storage_key, a.filename, a.size_bytes, a.sha256, a.uploaded_by, a.uploaded_at, a.deleted_at,
      e.name AS uploader_name, r.kind AS request_kind, r.emp_id AS applicant_id, ae.name AS applicant_name
    FROM attachments a
    LEFT JOIN employees e ON e.id = a.uploaded_by
    LEFT JOIN requests r ON a.owner_kind = 'request' AND r.id::text = a.owner_id
    LEFT JOIN employees ae ON ae.id = r.emp_id
    ORDER BY a.id`)).rows;
  const known = new Set(rows.map(r => r.storage_key));
  const problems = [];
  for (const r of rows) {
    let f = null, why = null;
    try { f = await storage.get(r.storage_key); } catch (e) { throw new Error(`讀不到儲存層（${e.message}）`); }
    if (!f) why = 'missing';
    else if (f.size !== Number(r.size_bytes)) why = 'size';
    else if (sha256(f.buffer) !== r.sha256) why = 'hash';
    if (why) problems.push({ why, id: Number(r.id), ownerKind: r.owner_kind, ownerId: r.owner_id, requestKind: r.request_kind || null,
      applicantId: r.applicant_id || r.uploaded_by, applicantName: r.applicant_name || r.uploader_name || '', filename: r.filename,
      uploadedAt: r.uploaded_at, markedDeleted: !!r.deleted_at, storageKey: r.storage_key, expectedSize: Number(r.size_bytes), actualSize: f ? f.size : null, sha256: r.sha256 });
  }
  // 多出的檔案：先列出儲存層，再回資料庫確認一次（避免把「檔案已存好、資料庫紀錄剛寫入」的上傳當成多出的檔案）
  const listed = (await storage.list(prefix)).filter(k => !known.has(k));
  let orphans = listed;
  if (listed.length) {
    const now = new Set((await db.query('SELECT storage_key FROM attachments WHERE storage_key = ANY($1::text[])', [listed])).rows.map(r => r.storage_key));
    orphans = listed.filter(k => !now.has(k));
  }
  return { ok: problems.length === 0, checked: rows.length, problems, orphans };
}

const KIND_ZH = { leave: '請假', overtime: '加班', punch_fix: '補打卡' };
const day = v => (v instanceof Date ? v.toISOString() : String(v || '')).slice(0, 10);

/** 文字報告。第一段人資看；第二段系統管理員看 */
function formatReport(r, { now = new Date() } = {}) {
  const L = [];
  L.push(`附件對帳報告（${now.toISOString().slice(0, 16).replace('T', ' ')} UTC）：檢查了 ${r.checked} 個附件，${r.ok ? '全部正常' : `有 ${r.problems.length} 個有問題`}${r.orphans.length ? `；另有 ${r.orphans.length} 個多出的檔案（提醒，不算失敗）` : ''}。`);
  if (r.problems.length) {
    L.push('', '【給人資】以下附件有問題，請聯絡該員工補件，並通知系統管理員：');
    for (const p of r.problems) {
      const what = p.ownerKind === 'request' ? `${KIND_ZH[p.requestKind] || OWNER_LABEL.request}單 #${p.ownerId}` : `${OWNER_LABEL[p.ownerKind] || p.ownerKind} ${p.ownerId}`;
      L.push(`- ${what}｜${p.applicantId} ${p.applicantName}｜檔名：${p.filename}｜上傳：${day(p.uploadedAt)}｜問題：${PROBLEM_LABEL[p.why]}${p.markedDeleted ? '（這個附件已被標記刪除，但檔案仍要保存到期限）' : ''}`);
    }
    L.push('', '【給系統管理員】');
    for (const p of r.problems) L.push(`- 附件 #${p.id}｜${p.storageKey}｜${p.why}｜預期 ${p.expectedSize} 位元組、SHA-256 ${p.sha256}${p.actualSize == null ? '' : `｜實際 ${p.actualSize} 位元組`}`);
    L.push('', '處理順序：先到儲存桶找軟刪除的版本（30 天內）或第二份副本還原；還原後重跑這支確認。見 docs/ATTACHMENT_BACKUP.md 第六節。');
  }
  if (r.orphans.length) { L.push('', '【給系統管理員】多出的檔案（資料庫沒有紀錄）：'); for (const k of r.orphans.slice(0, 50)) L.push(`- ${k}`); if (r.orphans.length > 50) L.push(`…還有 ${r.orphans.length - 50} 個`); }
  return L.join('\n');
}

/** 命令列主程式：回傳結束碼；db、storage 可以注入（測試用） */
async function main({ argv = process.argv.slice(2), env = process.env, db, storage, out = console.log, err = console.error } = {}) {
  let pool;
  try {
    if (!db) {
      if (!env.DATABASE_URL) { err('請設定 DATABASE_URL（要對帳的資料庫）'); return 2; }
      const { Pool } = require('pg'); pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 }); db = pool;
    }
    if (!storage) {                                                          // 只需要儲存層的三個設定，不用整套網站設定
      const { createStorage } = require('../server/storage');
      storage = createStorage({ storageDriver: env.STORAGE_DRIVER || (env.STORAGE_DIR ? 'local' : ''), storageDir: env.STORAGE_DIR, storageBucket: env.STORAGE_BUCKET });
      if (storage.name === 'memory') { err('請設定 STORAGE_DRIVER=gcs 與 STORAGE_BUCKET（或 local 與 STORAGE_DIR）；記憶體儲存層是空的，對帳沒有意義'); return 2; }
    }
    const r = await reconcile({ db, storage });
    out(argv.includes('--json') ? JSON.stringify(r, null, 2) : formatReport(r));
    return r.ok ? 0 : 1;
  } catch (e) { err(`無法對帳：${e.message}`); return 2; }
  finally { if (pool) await pool.end().catch(() => {}); }
}

module.exports = { reconcile, formatReport, main };

if (require.main === module) main().then(code => { process.exitCode = code; });
