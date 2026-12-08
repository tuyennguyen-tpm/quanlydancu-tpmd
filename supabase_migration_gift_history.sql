-- ============================================================
-- MIGRATION: Thêm lịch sử nhận quà theo năm (gift_history) vào bảng households
-- An toàn 100%, không ảnh hưởng dữ liệu hoặc cột hiện có.
-- Chạy script này trên Supabase SQL Editor để đồng bộ đám mây.
-- ============================================================

-- Lưu danh sách các đợt nhận quà dưới dạng mảng JSONB:
-- [{"id": "...", "date": "2026-01-20", "occasion": "Tết Nguyên Đán", "value": 500000, "donor": "UBND Phường", "note": "Quà Tết"}]
ALTER TABLE households
  ADD COLUMN IF NOT EXISTS gift_history JSONB DEFAULT '[]'::jsonb;
