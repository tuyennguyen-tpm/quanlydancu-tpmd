-- ============================================================
-- MIGRATION: Thêm số liệu Nông - Ngư nghiệp (agri_data) vào bảng households
-- Gồm: Trồng trọt (lúa/hoa màu), Chăn nuôi, Thủy sản / Nghề biển.
-- An toàn 100%, không ảnh hưởng dữ liệu hoặc cột hiện có.
-- Chạy script này trên Supabase SQL Editor để đồng bộ đám mây.
-- ============================================================

ALTER TABLE households
  ADD COLUMN IF NOT EXISTS agri_data JSONB;
