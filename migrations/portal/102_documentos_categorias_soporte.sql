-- ====================================================================
-- 102_DOCUMENTOS_CATEGORIAS_SOPORTE — Nuevos tipos de documento para clientes de soporte:
-- 'plan_cuentas' (plan de cuentas), 'asientos' (asientos contables), 'bancos' y 'ganancias'.
-- Idempotente. Correr en Supabase → SQL Editor.
-- ====================================================================
ALTER TABLE cliente_documentos DROP CONSTRAINT IF EXISTS cliente_documentos_categoria_check;
ALTER TABLE cliente_documentos
  ADD CONSTRAINT cliente_documentos_categoria_check
  CHECK (categoria IN ('documento','logo','firma','sello','liquidacion','control','formulas','empleados','explicativo',
                       'plan_cuentas','asientos','bancos','ganancias','otro'));
SELECT 'ok' AS resultado;
