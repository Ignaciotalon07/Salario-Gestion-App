-- ============================================================
-- 103 · Campañas: actualizaciones / cambios masivos a todos los clientes
-- Idempotente. Correr en Supabase → SQL Editor.
--
--   campanas           → la campaña (título, descripción, prioridad, fecha límite, estado)
--   campana_archivos   → items del Repositorio vinculados (repo_item_id + título; los archivos se bajan desde el Repositorio)
--   campana_clientes   → una fila por cliente con su estado (pendiente / hecho / no aplica / con problema)
--
-- Al crear una campaña se suman TODOS los clientes; los clientes nuevos se suman
-- solos a las campañas activas y pausadas. Con todos en hecho / no aplica la campaña
-- pasa sola a "finalizada" (y vuelve a "activa" si se destilda alguno).
-- ============================================================

CREATE TABLE IF NOT EXISTS campanas (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo           text        NOT NULL,
  descripcion      text,
  prioridad        text        NOT NULL DEFAULT 'normal'
                   CHECK (prioridad IN ('muy_urgente','prioritario','normal')),
  fecha_limite     date,
  estado           text        NOT NULL DEFAULT 'activa'
                   CHECK (estado IN ('activa','pausada','finalizada')),
  creado_por       text,            -- email
  creado_por_nombre text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  finalizada_at    timestamptz
);

CREATE TABLE IF NOT EXISTS campana_archivos (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  campana_id     uuid        NOT NULL REFERENCES campanas(id) ON DELETE CASCADE,
  repo_item_id   uuid,
  nombre         text        NOT NULL,
  storage_path   text        NOT NULL,   -- ruta en el bucket `repositorio`
  tamano_bytes   bigint,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS campana_clientes (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  campana_id     uuid        NOT NULL REFERENCES campanas(id) ON DELETE CASCADE,
  cliente_id     uuid        NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  estado         text        NOT NULL DEFAULT 'pendiente'
                 CHECK (estado IN ('pendiente','hecho','no_aplica','problema')),
  nota           text,
  hecho_por      text,            -- nombre de quien lo marcó
  hecho_at       timestamptz,
  UNIQUE (campana_id, cliente_id)
);

CREATE INDEX IF NOT EXISTS idx_campana_clientes_campana ON campana_clientes (campana_id);
CREATE INDEX IF NOT EXISTS idx_campana_archivos_campana ON campana_archivos (campana_id);

-- ── RLS (solo el equipo) ─────────────────────────────────────
ALTER TABLE campanas          ENABLE ROW LEVEL SECURITY;
ALTER TABLE campana_archivos  ENABLE ROW LEVEL SECURITY;
ALTER TABLE campana_clientes  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "team_campanas_all"          ON campanas;
DROP POLICY IF EXISTS "team_campana_archivos_all"  ON campana_archivos;
DROP POLICY IF EXISTS "team_campana_clientes_all"  ON campana_clientes;

CREATE POLICY "team_campanas_all" ON campanas
  FOR ALL TO authenticated USING (is_team_member()) WITH CHECK (is_team_member());
CREATE POLICY "team_campana_archivos_all" ON campana_archivos
  FOR ALL TO authenticated USING (is_team_member()) WITH CHECK (is_team_member());
CREATE POLICY "team_campana_clientes_all" ON campana_clientes
  FOR ALL TO authenticated USING (is_team_member()) WITH CHECK (is_team_member());

-- ── Al crear una campaña: sumar a todos los clientes ─────────
CREATE OR REPLACE FUNCTION campana_sumar_clientes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO campana_clientes (campana_id, cliente_id)
  SELECT NEW.id, c.id FROM clientes c
  ON CONFLICT (campana_id, cliente_id) DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_campana_sumar_clientes ON campanas;
CREATE TRIGGER trg_campana_sumar_clientes
  AFTER INSERT ON campanas FOR EACH ROW EXECUTE FUNCTION campana_sumar_clientes();

-- ── Cliente nuevo: se suma a las campañas que no terminaron ──
CREATE OR REPLACE FUNCTION campana_cliente_nuevo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO campana_clientes (campana_id, cliente_id)
  SELECT ca.id, NEW.id FROM campanas ca WHERE ca.estado <> 'finalizada'
  ON CONFLICT (campana_id, cliente_id) DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_campana_cliente_nuevo ON clientes;
CREATE TRIGGER trg_campana_cliente_nuevo
  AFTER INSERT ON clientes FOR EACH ROW EXECUTE FUNCTION campana_cliente_nuevo();

-- ── Finalización automática ──────────────────────────────────
-- Sin pendientes ni problemas → finalizada. Si estaba finalizada y vuelve a haber → activa.
CREATE OR REPLACE FUNCTION campana_revisar_estado() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_campana uuid := COALESCE(NEW.campana_id, OLD.campana_id);
  v_faltan  int;
  v_estado  text;
BEGIN
  SELECT estado INTO v_estado FROM campanas WHERE id = v_campana;
  IF v_estado IS NULL THEN RETURN NULL; END IF;
  SELECT count(*) INTO v_faltan FROM campana_clientes
   WHERE campana_id = v_campana AND estado IN ('pendiente','problema');
  IF v_faltan = 0 AND v_estado <> 'finalizada' THEN
    UPDATE campanas SET estado = 'finalizada', finalizada_at = now() WHERE id = v_campana;
  ELSIF v_faltan > 0 AND v_estado = 'finalizada' THEN
    UPDATE campanas SET estado = 'activa', finalizada_at = NULL WHERE id = v_campana;
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_campana_revisar_estado ON campana_clientes;
CREATE TRIGGER trg_campana_revisar_estado
  AFTER INSERT OR UPDATE OF estado OR DELETE ON campana_clientes
  FOR EACH ROW EXECUTE FUNCTION campana_revisar_estado();

-- ── Realtime ─────────────────────────────────────────────────
DO $$ BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE campanas;         EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE campana_archivos; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE campana_clientes; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;
