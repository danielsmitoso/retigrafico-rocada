CREATE POLICY "Envio publico de fotos dos quadros" ON storage.objects FOR INSERT TO anon, authenticated WITH CHECK (bucket_id = 'quadros');
CREATE POLICY "Leitura publica de fotos dos quadros" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'quadros');
