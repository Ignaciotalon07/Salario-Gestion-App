-- ====================================================================
-- 100_PORTAL_MIS_HISTORIAL — Vista segura con el historial mensual de Salario del cliente
-- (empresas con su cantidad de empleados, mes por mes), para mostrar en "Mi perfil → Mis datos"
-- cuánto subió o bajó cada empresa respecto del mes anterior.
-- Solo devuelve las filas del cliente del usuario logueado. Idempotente.
-- Correr en Supabase → SQL Editor. Requiere la 097.
-- ====================================================================
CREATE OR REPLACE VIEW portal_mis_historial AS
  SELECT h.anio, h.mes, h.base, h.legajos, h.empresas
  FROM salario_historial h
  WHERE h.cliente_id = portal_cliente_id();
REVOKE ALL ON portal_mis_historial FROM PUBLIC, anon;
GRANT SELECT ON portal_mis_historial TO authenticated;
SELECT 'ok' AS resultado;
