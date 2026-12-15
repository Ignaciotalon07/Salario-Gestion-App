-- 105_documentos_detalle_config.sql
-- Nuevo tipo de documento: 'detalle_config' (Detalle de configuración).
-- Idempotente. Correr en Supabase → SQL Editor.
ALTER TABLE cliente_documentos DROP CONSTRAINT IF EXISTS cliente_documentos_categoria_check;
ALTER TABLE cliente_documentos
  ADD CONSTRAINT cliente_documentos_categoria_check
  CHECK (categoria IN ('documento','logo','firma','sello','liquidacion','control','formulas','empleados','explicativo',
                       'plan_cuentas','asientos','bancos','ganancias','detalle_config','otro'));
SELECT 'ok' AS resultado;
