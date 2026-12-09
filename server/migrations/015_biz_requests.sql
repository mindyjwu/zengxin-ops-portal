-- 簽核申請單（報價單、出差申請、零佣金申請）：依組織圖 V3 逐層往上簽。規則與欄位多數是暫定（需求端還沒給金額門檻與表單欄位），都標示在 docs。
-- 設計重點：
--  * 送出時就把簽核路徑「拍照」存成 biz_steps：之後組織或職稱改了，已送出的單不會改路徑
--  * 簽核紀錄 biz_log 只能新增（觸發器擋住改與刪）
--  * 狀態只能照路徑走：簽核中 → 已核准／已駁回／已抽單；已核准 → 已結案

ALTER TABLE employees ADD COLUMN title text CHECK (title IN ('boss','mgr','hrd','trn','acc','it','dir','sup','cm','sw','rn','ca','drv','hca'));   -- 職稱代號（對應組織圖 V3 的職位）；空白＝沒設定，簽核改依直屬主管往上

CREATE TABLE biz_settings (
  id        integer PRIMARY KEY CHECK (id = 1),
  due_days  integer NOT NULL DEFAULT 3 CHECK (due_days BETWEEN 1 AND 60),    -- 辦理期限（天，從送出日算起）：暫定值
  rules     jsonb   NOT NULL DEFAULT '[{"min":0,"levels":"all"}]'            -- 金額 → 簽到第幾層：預設每一層都要簽（門檻需求端還沒提供）
);
INSERT INTO biz_settings (id) VALUES (1);

CREATE TABLE biz_requests (
  id         bigserial PRIMARY KEY,
  kind       text    NOT NULL CHECK (kind IN ('quote','trip','zero')),
  emp_id     text    NOT NULL REFERENCES employees(id),
  amount     bigint  NOT NULL CHECK (amount >= 0),                           -- 新臺幣整數元
  fields     jsonb   NOT NULL,                                               -- 各表單的欄位（對象／案名、出差地點與日期、事由…）
  status     text    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','withdrawn','closed')),
  cur        integer NOT NULL DEFAULT 0,                                     -- 目前輪到第幾步（biz_steps.idx）；已核准等狀態時不再用
  fallback   boolean NOT NULL DEFAULT false,                                 -- true＝申請人的職稱不在 V3 圖上，依直屬主管往上簽
  filed_on   date    NOT NULL,                                               -- 送出日（台北日期）
  due_on     date    NOT NULL,                                               -- 辦理期限（送出時依設定算好存起來）
  closed_on  date,
  closed_by  text REFERENCES employees(id),
  keep_until date    NOT NULL                                                -- 保存五年（5 或 7 年待確認）
);
CREATE INDEX biz_requests_emp ON biz_requests (emp_id, id);
CREATE INDEX biz_requests_open ON biz_requests (status) WHERE status = 'pending';

CREATE TABLE biz_steps (
  request_id  bigint  NOT NULL REFERENCES biz_requests(id),
  idx         integer NOT NULL,
  role_label  text    NOT NULL,                                              -- 圖上的職位名稱（例如「日照主管（業務負責人）」）
  approver_id text REFERENCES employees(id),                                 -- 空白＝這個職位目前沒有人（空缺），自動略過
  state       text    NOT NULL DEFAULT 'wait' CHECK (state IN ('wait','ok','no','skip')),
  acted_on    date,
  note        text,
  PRIMARY KEY (request_id, idx),
  CHECK ((state = 'skip') = (approver_id IS NULL))                           -- 空缺的職位一定是「略過」，有人的一定不是
);

CREATE TABLE biz_log (
  id         bigserial PRIMARY KEY,
  request_id bigint NOT NULL REFERENCES biz_requests(id),
  action     text   NOT NULL CHECK (action IN ('submit','approve','reject','withdraw','close')),
  actor_id   text   NOT NULL REFERENCES employees(id),
  step_idx   integer,
  comment    text,
  at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX biz_log_request ON biz_log (request_id, id);

CREATE FUNCTION biz_log_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'biz_log is append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER biz_log_no_change BEFORE UPDATE OR DELETE ON biz_log FOR EACH ROW EXECUTE FUNCTION biz_log_append_only();

CREATE FUNCTION biz_status_guard() RETURNS trigger AS $$
BEGIN
  IF OLD.status = NEW.status THEN RETURN NEW; END IF;
  IF NOT (
       (OLD.status = 'pending'  AND NEW.status IN ('approved','rejected','withdrawn'))
    OR (OLD.status = 'approved' AND NEW.status = 'closed')
  ) THEN
    RAISE EXCEPTION 'illegal biz status change % -> %', OLD.status, NEW.status;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER biz_status_guard BEFORE UPDATE OF status ON biz_requests FOR EACH ROW EXECUTE FUNCTION biz_status_guard();
