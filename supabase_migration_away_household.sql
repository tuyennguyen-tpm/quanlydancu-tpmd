-- ============================================================
-- MIGRATION: Thêm trạng thái hộ có nhà tại địa phương nhưng cả nhà đi làm ăn xa
-- An toàn 100%, không chạm vào cột status hay dữ liệu hiện có.
-- Chạy script này trên Supabase SQL Editor để đồng bộ đám mây.
-- ============================================================

-- 1. Đánh dấu hộ có nhà tại địa phương nhưng cả nhà đi làm ăn xa (vắng mặt)
ALTER TABLE households
  ADD COLUMN IF NOT EXISTS is_away_household BOOLEAN DEFAULT FALSE;

-- 2. Ghi chú nơi đi làm ăn xa / thông tin liên hệ (tùy chọn)
ALTER TABLE households
  ADD COLUMN IF NOT EXISTS away_note TEXT;
