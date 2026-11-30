-- ====================================================================
-- 098_PORTAL_MIS_CONSULTAS_REPETIDA — La vista portal_mis_consultas suma "repetida" ('si' / 'no')
-- para marcar en el portal las consultas que el cliente ya había hecho antes (Mis registros → Registros y Métricas).
-- Idempotente. Correr en Supabase → SQL Editor. Requiere la 088.
-- ====================================================================
CREATE OR REPLACE VIEW portal_mis_consultas AS
  SELECT c.id, c.cliente_id, c.created_at, c.categoria, c.subtema, c.contacto, c.descripcion, c.solucion,
         c.resuelto, c.conexion_remota, c.material,
         split_part(coalesce(c.asesor, ''), ' ', 1) AS asesor,
         c.repetida
  FROM consultas c
  WHERE c.cliente_id = portal_cliente_id()
    AND c.tipo_consulta = 'soporte';
REVOKE ALL ON portal_mis_consultas FROM PUBLIC, anon;
GRANT SELECT ON portal_mis_consultas TO authenticated;
SELECT 'ok' AS resultado;
