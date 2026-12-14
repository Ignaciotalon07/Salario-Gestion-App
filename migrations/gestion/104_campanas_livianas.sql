-- ============================================================
-- 104 · Campañas livianas (corrige la 103)
-- Idempotente. Correr en Supabase → SQL Editor.
--
-- Problema de la 103: al crear una campaña se insertaban ~200 filas (una por cliente),
-- cada una disparaba un trigger y un evento de realtime para todo el equipo. En el plan
-- gratis (compute NANO) eso saturó la base.
--
-- Ahora una campaña NO crea filas por cliente: "sin fila" = pendiente. Solo se guarda una
-- fila cuando alguien marca un cliente (hecho / no aplica / problema / nota).
-- ============================================================

-- Ya no se suman clientes automáticamente
DROP TRIGGER IF EXISTS trg_campana_sumar_clientes ON campanas;
DROP TRIGGER IF EXISTS trg_campana_cliente_nuevo  ON clientes;
DROP FUNCTION IF EXISTS campana_sumar_clientes();
DROP FUNCTION IF EXISTS campana_cliente_nuevo();

-- Finalización automática: todos los clientes en hecho / no aplica y ninguno con problema
CREATE OR REPLACE FUNCTION campana_revisar_estado() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_campana  uuid := COALESCE(NEW.campana_id, OLD.campana_id);
  v_estado   text;
  v_listos   int;
  v_total    int;
  v_completa boolean;
BEGIN
  SELECT estado INTO v_estado FROM campanas WHERE id = v_campana;
  IF v_estado IS NULL THEN RETURN NULL; END IF;
  SELECT count(*) INTO v_listos FROM campana_clientes
   WHERE campana_id = v_campana AND estado IN ('hecho','no_aplica');
  SELECT count(*) INTO v_total FROM clientes;
  v_completa := v_total > 0 AND v_listos >= v_total;
  IF v_completa AND v_estado <> 'finalizada' THEN
    UPDATE campanas SET estado = 'finalizada', finalizada_at = now() WHERE id = v_campana;
  ELSIF NOT v_completa AND v_estado = 'finalizada' THEN
    UPDATE campanas SET estado = 'activa', finalizada_at = NULL WHERE id = v_campana;
  END IF;
  RETURN NULL;
END $$;

-- Una sola ejecución por sentencia no es posible con OLD/NEW por fila; se limita a cambios de estado
DROP TRIGGER IF EXISTS trg_campana_revisar_estado ON campana_clientes;
CREATE TRIGGER trg_campana_revisar_estado
  AFTER INSERT OR UPDATE OF estado OR DELETE ON campana_clientes
  FOR EACH ROW EXECUTE FUNCTION campana_revisar_estado();
