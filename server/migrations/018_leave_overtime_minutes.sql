-- 請假與加班精確到分鐘（12/10：專案負責人確認「全部都精確到分鐘，加班也一樣」）。
-- 以前只收「半小時為單位」，現在以整數分鐘儲存（minutes 是真正的數字）；hours 欄位保留給舊程式讀，一律等於 minutes / 60（四位小數）。
ALTER TABLE leave_requests    ADD COLUMN minutes integer;
ALTER TABLE overtime_requests ADD COLUMN minutes integer;
UPDATE leave_requests    SET minutes = round(hours * 60)::int;
UPDATE overtime_requests SET minutes = round(hours * 60)::int;
ALTER TABLE leave_requests    ALTER COLUMN minutes SET NOT NULL;
ALTER TABLE overtime_requests ALTER COLUMN minutes SET NOT NULL;

-- 拿掉原本「0.5 小時為單位」與舊的時數範圍檢查（找出所有提到 hours 的檢查條件）
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conrelid::regclass AS tbl, conname FROM pg_constraint
           WHERE contype = 'c' AND conrelid IN ('leave_requests'::regclass, 'overtime_requests'::regclass) AND pg_get_constraintdef(oid) LIKE '%hours%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', c.tbl, c.conname);
  END LOOP;
END $$;

ALTER TABLE leave_requests    ALTER COLUMN hours TYPE numeric(9,4);
ALTER TABLE overtime_requests ALTER COLUMN hours TYPE numeric(9,4);
ALTER TABLE leave_requests    ADD CONSTRAINT leave_minutes_check    CHECK (minutes > 0 AND abs(hours * 60 - minutes) < 0.01);
ALTER TABLE overtime_requests ADD CONSTRAINT overtime_minutes_check CHECK (minutes > 0 AND minutes <= 720 AND abs(hours * 60 - minutes) < 0.01);   -- 加班單次最多 12 小時
