-- 月薪制薪資資料加上「其他加給」（11/25 會議後營運入口的員工資料是：本薪、專業加給、其他加給三欄；合計＝三欄相加）。
-- 既有的紀錄一律補 0；扣薪與加班的基準仍只用「底薪＋專業加給」，其他加給不計入（見 salary-engine 的 deductionBase）。
-- 只新增欄位（有預設值），不改任何既有資料，所以不會碰到「只能新增」的觸發器。
ALTER TABLE pay_salary_entries ADD COLUMN other_allowance numeric(12,0) NOT NULL DEFAULT 0 CHECK (other_allowance >= 0);
