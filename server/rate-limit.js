/**
 * 登入失敗限流（B1）。計數存在資料庫，所以 Cloud Run 開幾個實例都共用同一份；原本放在各實例記憶體裡，4 個實例就等於放寬成 4 倍。
 *
 * 只算「失敗」：Google 驗證失敗、網域不對、不在員工名單。成功登入不算——辦公室幾百人用同一個對外 IP，早上一起登入不能被擋。
 * 固定時間窗（預設 10 分鐘 20 次）；窗的邊界用資料庫時鐘；加一用單一 SQL 的 upsert，同時進來的請求不會漏算。
 * 已知取捨：同一個對外 IP（例如辦公室）累計到上限，那個 IP 在窗結束前不能再登入（已登入的人不受影響，工作階段 8 小時）。
 */
function createLoginLimiter(db, { max = 20, windowMs = 10 * 60_000 } = {}) {
  const w = Math.max(1, Math.round(windowMs / 1000));
  const NOW_WINDOW = 'to_timestamp(floor(extract(epoch from now()) / $1::int) * $1::int)';   // 現在這個窗的起點（資料庫時鐘）
  return {
    max, windowMs,
    /** 現在被擋嗎？回傳 { blocked, n, retryAfterSec } */
    async check(key) {
      const r = await db.query(`SELECT n, GREATEST(1, ceil(extract(epoch from (window_start + make_interval(secs => $1::int) - now()))))::int AS retry
        FROM login_failures WHERE key = $2 AND window_start = ${NOW_WINDOW}`, [w, key]);
      const row = r.rows[0];
      return { blocked: !!row && row.n >= max, n: row ? row.n : 0, retryAfterSec: row ? row.retry : 0 };
    },
    /** 記一次失敗；回傳這個窗累計到第幾次（剛好等於上限的那一次，呼叫端寫一筆稽核） */
    async fail(key) {
      const r = await db.query(`INSERT INTO login_failures (key, window_start, n) VALUES ($2, ${NOW_WINDOW}, 1)
        ON CONFLICT (key, window_start) DO UPDATE SET n = login_failures.n + 1 RETURNING n`, [w, key]);
      await db.query("DELETE FROM login_failures WHERE window_start < now() - interval '1 day'");   // 量很小，順手清舊的
      return r.rows[0].n;
    }
  };
}

module.exports = { createLoginLimiter };
