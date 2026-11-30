-- ====================================================================
-- 097_PORTAL_MIS_DATOS — Vista segura con los datos del cliente que tiene cargados el equipo
-- en Salario Gestión, para mostrarlos en "Mi perfil → Mis datos" del portal (solo lectura).
-- Expone: nombre, razón social, CUIT, tipo, área, teléfono, y lo que manda Salario
-- (versión, motor, legajos, personas, convenios, empresas, última actualización).
-- NO expone: id, id_api, link de Whaticket, score, autonomía, adopción, notas ni conexiones.
-- Solo devuelve la fila del cliente del usuario logueado. Idempotente. Correr en Supabase → SQL Editor.
-- ====================================================================
CREATE OR REPLACE VIEW portal_mis_datos AS
  SELECT c.nombre, c.razon_social, c.cuit, c.tipo, c.area, c.telefono,
         c.fecha_inicio_implementacion,
         s.legajos, s.cuiles, s.version, s.motor, s.actualizado, s.convenios, s.empresas
  FROM clientes c
  LEFT JOIN LATERAL (
    SELECT sum(x.legajos)::int AS legajos, sum(x.cuiles)::int AS cuiles,
           max(x.version) AS version, max(x.motor) AS motor, max(x.updated_at) AS actualizado,
           (SELECT jsonb_agg(DISTINCT v) FROM salario_sync y, jsonb_array_elements_text(coalesce(y.convenios, '[]'::jsonb)) v WHERE y.cliente_id = c.id) AS convenios,
           (SELECT jsonb_agg(DISTINCT e) FROM salario_sync y, jsonb_array_elements(coalesce(y.empresas, '[]'::jsonb)) e WHERE y.cliente_id = c.id) AS empresas
    FROM salario_sync x WHERE x.cliente_id = c.id
  ) s ON true
  WHERE c.id = portal_cliente_id();
REVOKE ALL ON portal_mis_datos FROM PUBLIC, anon;
GRANT SELECT ON portal_mis_datos TO authenticated;
SELECT 'ok' AS resultado;
