-- 拆帳制每月輸入再加三項（和營運入口的拆帳制頁籤對齊）：
--   is_lead   勾選「組長」：組長津貼＝拆帳金額表「組長津貼」那欄 × 自己做的每一項，並且不再算加項裡手動輸入的「組長津貼」（免得重複）。
--   insurance 投保資料（勞保投保薪資、健保投保金額、眷屬口數、勞退提繳工資、自提%、投保日數），給「勞健退自動計算」用；只存級距與日數，不存身分證字號。
--   ins_mode  勞健退扣款方式：ledger＝扣項清冊（依帳單金額，預設；11/25 會議決定收到帳單後再扣、遞延一個月、不預扣）｜auto＝用投保資料自動計算（離職預扣等）。
ALTER TABLE pay_split_rows ADD COLUMN is_lead boolean NOT NULL DEFAULT false;
ALTER TABLE pay_split_rows ADD COLUMN insurance jsonb;
ALTER TABLE pay_split_rows ADD COLUMN ins_mode text CHECK (ins_mode IN ('auto', 'ledger'));
