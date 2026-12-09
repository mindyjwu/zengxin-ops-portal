-- 職務代理人（12/9 會議：請假流程是 申請人 → 職務代理人 → 主管 → 人資歸檔）。只有請假單有這一關。
-- 哪些細節同事還沒回覆（代理人可不可以駁回、沒回應怎麼辦），所以這裡先用最保守的做法，並把「是否一定要選代理人」做成設定（預設要）。
ALTER TABLE requests ADD COLUMN delegate_id text REFERENCES employees(id);
CREATE INDEX requests_delegate ON requests (delegate_id) WHERE status = 'delegate';

ALTER TABLE requests DROP CONSTRAINT IF EXISTS requests_status_check;
ALTER TABLE requests ADD CONSTRAINT requests_status_check CHECK (status IN ('delegate','pending','countersign','approved','rejected','cancelled','withdrawn'));
ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_step_check;
ALTER TABLE approvals ADD CONSTRAINT approvals_step_check CHECK (step IN ('applicant','delegate','manager','hr'));

DROP INDEX IF EXISTS requests_open;
CREATE INDEX requests_open ON requests (status) WHERE status IN ('delegate','pending','countersign');

-- 狀態只能走：待代理人 → 待主管（或駁回、抽單）；其餘和原本一樣
CREATE OR REPLACE FUNCTION requests_status_guard() RETURNS trigger AS $$
BEGIN
  IF OLD.status = NEW.status THEN RETURN NEW; END IF;
  IF NOT (
       (OLD.status = 'delegate'    AND NEW.status IN ('pending','rejected','withdrawn'))
    OR (OLD.status = 'pending'     AND NEW.status IN ('countersign','rejected','withdrawn'))
    OR (OLD.status = 'countersign' AND NEW.status IN ('approved','rejected','withdrawn'))
    OR (OLD.status = 'approved'    AND NEW.status = 'cancelled')
  ) THEN
    RAISE EXCEPTION 'illegal status change % -> %', OLD.status, NEW.status;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 同一人「進行中」的請假（含等代理人確認的）時間不能重疊
CREATE OR REPLACE FUNCTION leave_no_overlap() RETURNS trigger AS $$
DECLARE who text;
BEGIN
  SELECT emp_id INTO who FROM requests WHERE id = NEW.request_id;
  IF EXISTS (
    SELECT 1 FROM leave_requests l JOIN requests r ON r.id = l.request_id
    WHERE r.emp_id = who AND r.status IN ('delegate','pending','countersign','approved')
      AND l.request_id <> NEW.request_id
      AND tstzrange(l.start_at, l.end_at) && tstzrange(NEW.start_at, NEW.end_at)
  ) THEN
    RAISE EXCEPTION 'leave overlaps an existing request';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE leave_settings (
  id                integer PRIMARY KEY CHECK (id = 1),
  delegate_required boolean NOT NULL DEFAULT true      -- 請假一定要選職務代理人（104 的流程如此）；關掉就變成選填
);
INSERT INTO leave_settings (id) VALUES (1);
