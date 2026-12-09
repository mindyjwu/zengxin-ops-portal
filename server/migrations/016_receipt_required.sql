-- 病假要附診所收據（12/9 會議）：哪些假別需要收據，放在資料裡，不寫死在程式裡。
-- 目前只有「病假」；公傷病假、生理假等是否也要，等人資回覆（還沒決定）。
ALTER TABLE leave_types ADD COLUMN receipt_required boolean NOT NULL DEFAULT false;
UPDATE leave_types SET receipt_required = true WHERE code = 'sick';
