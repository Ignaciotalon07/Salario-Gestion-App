-- ====================================================================
-- 101_PORTAL_MIS_CONSULTAS_SOLUCION — La vista portal_mis_consultas suma "solucion_pasos": los pasos de la
-- solución de la Base de soluciones vinculada a cada consulta (consultas.solucion_id → soluciones.pasos),
-- para mostrar "Cómo se resolvió" en el detalle de Mis registros.
-- Idempotente. Correr en Supabase → SQL Editor. Requiere la 099.
-- ====================================================================
CREATE OR REPLACE VIEW portal_mis_consultas AS
  SELECT c.id, c.cliente_id, c.created_at, c.categoria, c.subtema, c.contacto, c.descripcion, c.solucion,
         c.resuelto, c.conexion_remota, c.material,
         split_part(coalesce(c.asesor, ''), ' ', 1) AS asesor,
         c.repetida,
         c.tiempo_resolucion AS tiempo_horas,
         s.pasos AS solucion_pasos
  FROM consultas c
  LEFT JOIN soluciones s ON s.id = c.solucion_id
  WHERE c.cliente_id = portal_cliente_id()
    AND c.tipo_consulta = 'soporte';
REVOKE ALL ON portal_mis_consultas FROM PUBLIC, anon;
GRANT SELECT ON portal_mis_consultas TO authenticated;
SELECT 'ok' AS resultado;
