/** 附件對帳（scripts/verify-attachments.js）：缺檔、大小不符、內容被改都要抓到；多出的檔案只提醒；報告分給人資與給系統管理員，不洩漏檔案內容。 */
const { createDb } = require('../server/db');
const { createStorage } = require('../server/storage');
const { seed } = require('../server/seed');
const { saveAttachment } = require('../server/attachments');
const { reconcile, formatReport, main } = require('../scripts/verify-attachments');

let db, storage, n = 0;
const PDF = extra => Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n' + extra);
beforeAll(async () => {
  db = await createDb(); await seed(db);
  await db.query("INSERT INTO employees (id,name,email,unit_id,role,manager_id,hired_at) VALUES ('J020010','員工乙','b@example.test','J02','employee','J020001','2026-06-01')");
});
afterAll(async () => { await db.close(); });
beforeEach(async () => { storage = createStorage({ storageDriver: 'memory' }); await db.query('ALTER TABLE attachments DISABLE TRIGGER USER'); await db.query('DELETE FROM attachments'); await db.query('ALTER TABLE attachments ENABLE TRIGGER USER'); });

/** 建一張請假單（直接寫資料庫）並附上一個檔案；回傳 { requestId, att } */
async function withFile(name = '診斷證明.pdf', extra = String(++n), user = { id: 'J020010' }) {
  const rid = (await db.query("INSERT INTO requests (kind, emp_id, reason, keep_until, status) VALUES ('leave', $1, '測試', '2036-01-01', 'pending') RETURNING id", [user.id])).rows[0].id;
  const att = await saveAttachment({ db, storage, ownerKind: 'request', ownerId: rid, user, rawName: name, buffer: PDF(extra) });
  const row = (await db.query('SELECT storage_key FROM attachments WHERE id=$1', [att.id])).rows[0];
  return { rid, att, key: row.storage_key };
}

describe('reconcile', () => {
  test('everything present and unchanged: ok, and it says how many it checked', async () => {
    await withFile(); await withFile('收據.pdf');
    const r = await reconcile({ db, storage });
    expect(r).toMatchObject({ ok: true, checked: 2, problems: [], orphans: [] });
  });
  test('an empty system is fine', async () => { expect(await reconcile({ db, storage })).toMatchObject({ ok: true, checked: 0 }); });

  test('a missing file is found, with who and which request', async () => {
    const a = await withFile('病假收據.pdf'); await storage.delete(a.key);
    const r = await reconcile({ db, storage });
    expect(r.ok).toBe(false); expect(r.problems).toHaveLength(1);
    expect(r.problems[0]).toMatchObject({ why: 'missing', ownerKind: 'request', ownerId: String(a.rid), requestKind: 'leave', applicantId: 'J020010', applicantName: '員工乙', filename: '病假收據.pdf', markedDeleted: false });
  });
  test('a file that was replaced with other content is found (hash), and so is a different size', async () => {
    const a = await withFile('甲.pdf', 'aaa'), b = await withFile('乙.pdf', 'bbb');
    await storage.put(a.key, PDF('aab'), { overwrite: true });                  // 同樣長度、內容不同
    await storage.put(b.key, PDF('bbbbbb'), { overwrite: true });                // 長度不同
    const r = await reconcile({ db, storage });
    expect(r.problems.map(p => [p.filename, p.why]).sort()).toEqual([['乙.pdf', 'size'], ['甲.pdf', 'hash']]);
  });
  test('a file the app "deleted" (marked only) must still exist; if it is gone it is still a problem and says so', async () => {
    const a = await withFile('舊.pdf');
    await db.query('UPDATE attachments SET deleted_at=now(), deleted_by=$1 WHERE id=$2', ['J020010', a.att.id]);
    expect((await reconcile({ db, storage })).ok).toBe(true);
    await storage.delete(a.key);
    const r = await reconcile({ db, storage });
    expect(r.problems[0]).toMatchObject({ why: 'missing', markedDeleted: true });
    expect(formatReport(r)).toContain('已被標記刪除');
  });
  test('extra files are listed as a notice only; they do not fail the check', async () => {
    await withFile(); await storage.put('attachments/request/999/2031/loose.pdf', PDF('x'));
    const r = await reconcile({ db, storage });
    expect(r.ok).toBe(true); expect(r.orphans).toEqual(['attachments/request/999/2031/loose.pdf']);
    expect(formatReport(r)).toContain('多出的檔案'); expect(formatReport(r)).toContain('不算失敗');
  });
  test('a file saved a moment before its database row appears is not reported as extra', async () => {
    const racing = { get: (...a) => storage.get(...a), list: async p => { const keys = await storage.list(p);
      const k = 'attachments/request/777/2031/racing.pdf'; await storage.put(k, PDF('r'));
      await db.query("INSERT INTO attachments (owner_kind, owner_id, storage_key, filename, content_type, size_bytes, sha256, uploaded_by, keep_until) VALUES ('request','777',$1,'r.pdf','application/pdf',$2,$3,'J020010','2036-01-01')", [k, PDF('r').length, require('../server/storage').sha256(PDF('r'))]);
      return [...keys, k]; } };
    expect((await reconcile({ db, storage: racing })).orphans).toEqual([]);
  });
  test('a storage that cannot be read stops the run with an error (never a false "all good")', async () => {
    await withFile();
    await expect(reconcile({ db, storage: { get: async () => { throw new Error('boom'); }, list: async () => [] } })).rejects.toThrow('讀不到儲存層');
  });
});

describe('report', () => {
  test('HR section names the request, person, file and what to do; the admin section has key, size and hash; no file content, no key in the HR part', async () => {
    const a = await withFile('病假收據.pdf'); await storage.delete(a.key);
    const text = formatReport(await reconcile({ db, storage }), { now: new Date('2026-12-14T08:00:00Z') });
    const [hr, admin] = text.split('【給系統管理員】');
    expect(hr).toContain('【給人資】'); expect(hr).toContain(`請假單 #${a.rid}`); expect(hr).toContain('J020010 員工乙'); expect(hr).toContain('病假收據.pdf'); expect(hr).toContain('檔案不見了'); expect(hr).toContain('補件');
    expect(hr).not.toContain('attachments/'); expect(hr).not.toMatch(/[0-9a-f]{64}/);
    expect(admin).toContain(a.key); expect(admin).toMatch(/[0-9a-f]{64}/);
    expect(text).not.toContain('%PDF'); expect(text).toContain('2026-12-14 08:00 UTC');
  });
  test('an all-good report is one line', async () => { await withFile(); expect(formatReport(await reconcile({ db, storage })).split('\n')).toHaveLength(1); });
});

describe('command line', () => {
  const run = async (opts) => { const out = [], err = []; const code = await main({ db, storage, out: s => out.push(s), err: s => err.push(s), ...opts }); return { code, out: out.join('\n'), err: err.join('\n') }; };
  test('exit codes: 0 good, 1 problems, 2 cannot run', async () => {
    const a = await withFile();
    expect((await run({ argv: [] })).code).toBe(0);
    await storage.delete(a.key);
    const bad = await run({ argv: [] }); expect(bad.code).toBe(1); expect(bad.out).toContain('給人資');
    const broken = await run({ storage: { get: async () => { throw new Error('boom'); }, list: async () => [] } }); expect(broken.code).toBe(2); expect(broken.err).toContain('無法對帳');
    expect((await main({ env: {}, err: () => {} })) ).toBe(2);                                               // 沒設資料庫
    expect((await main({ env: { DATABASE_URL: 'postgres://x' }, db: { query: async () => ({ rows: [] }) }, err: () => {} }))).toBe(2);   // 沒設儲存層（記憶體是空的，不能當對帳對象）
  });
  test('--json prints the structured result', async () => {
    const a = await withFile(); await storage.delete(a.key);
    const r = await run({ argv: ['--json'] }); expect(JSON.parse(r.out)).toMatchObject({ ok: false, checked: 1 });
  });
});
