-- ============================================================
-- MIGRATION: Thêm phân loại mức thu nhập (kinh tế hộ) vào bảng households
-- An toàn 100%, không ảnh hưởng dữ liệu hoặc cột hiện có.
-- Chạy script này trên Supabase SQL Editor để đồng bộ đám mây.
-- ============================================================

-- 1. Thêm cột phân loại mức thu nhập (5 mức chuẩn quản lý TDP)
--    poor      : Hộ nghèo (theo chuẩn Nhà nước)
--    near_poor : Hộ cận nghèo (theo chuẩn Nhà nước)
--    average   : Thu nhập bình quân (Trung bình)
--    fair      : Thu nhập khá
--    good      : Thu nhập tốt
ALTER TABLE households
  ADD COLUMN IF NOT EXISTS income_level TEXT
  CHECK (income_level IN ('poor', 'near_poor', 'average', 'fair', 'good'));

-- 2. Thêm cột thu nhập bình quân ước tính (VNĐ/người/tháng - tùy chọn, không bắt buộc)
ALTER TABLE households
  ADD COLUMN IF NOT EXISTS estimated_income BIGINT;

-- 3. Tự động đồng bộ sẵn cho các hộ đã phân loại Hộ nghèo / Cận nghèo trước đó
UPDATE households
  SET income_level = 'poor'
  WHERE policy_type = 'poor' AND income_level IS NULL;

UPDATE households
  SET income_level = 'near_poor'
  WHERE policy_type = 'near_poor' AND income_level IS NULL;
