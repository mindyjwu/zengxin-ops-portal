/**
 * Express 4 不會接住「非同步路由」丟出的錯誤：資料庫斷線這類錯誤會變成 unhandled rejection，
 * Node 20/22 預設會讓整個程序結束（實測確認），所有人同時被登出打卡。
 * 這裡在載入時改寫 Express 的 Layer：處理函式回傳 Promise 時，被拒絕就交給 next(err)，
 * 由 app.js 最後的錯誤處理回 500。只改一次，重複載入沒有副作用。
 */
const Layer = require('express/lib/router/layer');
if (!Layer.prototype.__asyncSafe) {
  const orig = Layer.prototype.handle_request;
  Layer.prototype.handle_request = function (req, res, next) {
    const fn = this.handle;
    if (fn.length > 3) return orig.call(this, req, res, next);   // 錯誤處理函式（4 個參數）維持原樣
    try {
      const out = fn(req, res, next);
      if (out && typeof out.then === 'function') out.then(undefined, next);
    } catch (e) { next(e); }
  };
  Layer.prototype.__asyncSafe = true;
}
