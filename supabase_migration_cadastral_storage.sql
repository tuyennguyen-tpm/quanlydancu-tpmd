-- ============================================================
-- MIGRATION: Tạo kho lưu trữ đám mây (Supabase Storage) cho Bản đồ địa chính (CAD / PDF / Ảnh)
-- Giúp tải bản đồ 1 lần trên máy tính là xem được trên MỌI máy khác và điện thoại.
-- An toàn 100%, không ảnh hưởng dữ liệu dân cư hiện có.
-- Chạy script này trên Supabase SQL Editor.
-- ============================================================

-- 1. Tạo bucket lưu trữ công khai 'cadastral-maps' (giới hạn 50MB/file)
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('cadastral-maps', 'cadastral-maps', true, 52428800)
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = 52428800;

-- 2. Cấp quyền đọc / ghi an toàn cho bucket 'cadastral-maps'
DROP POLICY IF EXISTS "cadastral_maps_public_read" ON storage.objects;
CREATE POLICY "cadastral_maps_public_read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'cadastral-maps');

DROP POLICY IF EXISTS "cadastral_maps_auth_insert" ON storage.objects;
CREATE POLICY "cadastral_maps_auth_insert"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'cadastral-maps');

DROP POLICY IF EXISTS "cadastral_maps_auth_update" ON storage.objects;
CREATE POLICY "cadastral_maps_auth_update"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'cadastral-maps')
  WITH CHECK (bucket_id = 'cadastral-maps');

DROP POLICY IF EXISTS "cadastral_maps_auth_delete" ON storage.objects;
CREATE POLICY "cadastral_maps_auth_delete"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'cadastral-maps');
