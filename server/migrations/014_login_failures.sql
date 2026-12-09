-- 登入失敗計數（B1：多個實例共用同一份，不再各算各的）
-- 固定時間窗：同一個 key（例如 ip:203.0.113.5）在同一個窗裡累計失敗次數；窗的起點用資料庫的時鐘算，所以幾個實例時間差一點也沒關係
CREATE TABLE login_failures (
  key          text        NOT NULL,
  window_start timestamptz NOT NULL,
  n            integer     NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);
CREATE INDEX login_failures_window ON login_failures (window_start);   -- 清掉舊資料用
