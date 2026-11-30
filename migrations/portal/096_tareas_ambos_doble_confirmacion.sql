-- ====================================================================
-- 096_TAREAS_AMBOS_DOBLE_CONFIRMACION — Las tareas con responsable "ambos" (equipo + cliente)
-- se completan SOLO cuando confirman los dos lados:
--   * el cliente desde el portal (portal_completar_etapa),
--   * el equipo desde Gestión.
-- Si uno ya confirmó, la tarea sigue pendiente y al otro lado le aparece "ya confirmó".
--   - implementacion_tareas: confirm_cliente_at, confirm_equipo_at, confirm_equipo_por
--   - portal_etapas: suma esas dos fechas (al final de la vista)
--   - portal_completar_etapa: acepta 'cliente' y 'ambos'
--   - aviso al cliente cuando el equipo confirma primero; novedad al equipo cuando el cliente confirma primero
--   - si una tarea vuelve de "completada" a otro estado, se borran las dos confirmaciones
-- Idempotente. Correr en Supabase → SQL Editor. Requiere 081, 083, 084 y 085.
-- ====================================================================

ALTER TABLE implementacion_tareas ADD COLUMN IF NOT EXISTS confirm_cliente_at timestamptz;
ALTER TABLE implementacion_tareas ADD COLUMN IF NOT EXISTS confirm_equipo_at  timestamptz;
ALTER TABLE implementacion_tareas ADD COLUMN IF NOT EXISTS confirm_equipo_por text;

-- Nuevos tipos de novedad (campanita del equipo)
ALTER TABLE portal_novedades DROP CONSTRAINT IF EXISTS portal_novedades_tipo_check;
ALTER TABLE portal_novedades ADD CONSTRAINT portal_novedades_tipo_check
  CHECK (tipo IN ('etapa_completada','empresa_cargada','empresa_editada','archivo_subido',
                  'usuarios_cargados','cantidad_empresas','relevamiento_aprobado',
                  'reunion_solicitada','duda_cliente','tiempo_pedido','tarea_confirmada'));

-- Vista: el cliente ve si cada lado ya confirmó (columnas nuevas al final)
CREATE OR REPLACE VIEW portal_etapas AS
  SELECT t.id, t.cliente_id, t.orden, t.tarea, t.fase, t.responsable_tipo, t.estado,
         t.fecha_inicio_calc AS fecha_inicio, t.fecha_estimada AS fecha_fin,
         t.fecha_completada, t.duracion_dias,
         (t.responsable_tipo IN ('cliente','ambos')) AS le_toca_cliente,
         EXISTS (
           SELECT 1 FROM implementacion_tareas p
           WHERE p.id = ANY (t.predecesoras_ids) AND p.estado <> 'completada'
         ) AS bloqueada,
         (SELECT string_agg(p.tarea, ', ' ORDER BY p.orden) FROM implementacion_tareas p
           WHERE p.id = ANY (t.predecesoras_ids) AND p.estado <> 'completada') AS espera_a,
         t.confirm_cliente_at, t.confirm_equipo_at
  FROM implementacion_tareas t
  WHERE t.cliente_id = portal_cliente_id()
    AND EXISTS (
      SELECT 1 FROM portal_prep pp
      WHERE pp.cliente_id = t.cliente_id AND pp.implementacion_iniciada_at IS NOT NULL
    );
REVOKE ALL ON portal_etapas FROM PUBLIC, anon;
GRANT SELECT ON portal_etapas TO authenticated;

-- El cliente confirma su parte (cliente: completa; ambos: confirma y espera al equipo si falta)
CREATE OR REPLACE FUNCTION portal_completar_etapa(p_tarea_id uuid)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cliente uuid := portal_cliente_id();
  t         implementacion_tareas%ROWTYPE;
  v_email   text := auth.jwt() ->> 'email';
BEGIN
  IF v_cliente IS NULL THEN RAISE EXCEPTION 'Sin acceso al portal'; END IF;

  SELECT * INTO t FROM implementacion_tareas WHERE id = p_tarea_id;
  IF NOT FOUND OR t.cliente_id <> v_cliente THEN RAISE EXCEPTION 'Tarea no encontrada'; END IF;

  IF t.responsable_tipo NOT IN ('cliente','ambos') THEN
    RAISE EXCEPTION 'Esta tarea la marca el equipo de implementación';
  END IF;

  IF t.estado = 'completada' THEN
    RETURN json_build_object('ok', true, 'ya_estaba', true);
  END IF;

  IF EXISTS (
    SELECT 1 FROM implementacion_tareas p
    WHERE p.id = ANY (t.predecesoras_ids) AND p.estado <> 'completada'
  ) THEN
    RAISE EXCEPTION 'Todavía hay tareas anteriores sin completar';
  END IF;

  -- Tarea de ambos y el equipo todavía no confirmó: queda confirmada de su lado y espera al equipo
  IF t.responsable_tipo = 'ambos' AND t.confirm_equipo_at IS NULL THEN
    IF t.confirm_cliente_at IS NULL THEN
      UPDATE implementacion_tareas SET confirm_cliente_at = now() WHERE id = t.id;
      INSERT INTO implementacion_tarea_eventos (tarea_id, tipo, autor_email, autor_nombre, detalle)
      VALUES (t.id, 'estado', v_email, 'Cliente',
              'El cliente confirmó la tarea desde el portal (falta la confirmación del equipo)');
      PERFORM portal_registrar_novedad(t.cliente_id, 'tarea_confirmada', t.tarea, t.id);
    END IF;
    RETURN json_build_object('ok', true, 'esperando', 'equipo');
  END IF;

  UPDATE implementacion_tareas
     SET estado = 'completada', fecha_completada = now(), confirm_cliente_at = coalesce(confirm_cliente_at, now())
   WHERE id = t.id;

  IF t.pendiente_id IS NOT NULL THEN
    UPDATE pendientes SET resuelto = true, resolved_at = now() WHERE id = t.pendiente_id;
  END IF;

  INSERT INTO implementacion_tarea_eventos (tarea_id, tipo, autor_email, autor_nombre, detalle)
  VALUES (t.id, 'estado', v_email, 'Cliente (portal)', 'Completada por el cliente desde el portal');

  RETURN json_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION portal_completar_etapa(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION portal_completar_etapa(uuid) TO authenticated;

-- Coherencia: al completarse, quedan marcadas las dos confirmaciones; si deja de estar completa, se borran
CREATE OR REPLACE FUNCTION trg_tarea_confirmaciones() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.estado = 'completada' AND OLD.estado IS DISTINCT FROM 'completada' AND NEW.responsable_tipo = 'ambos' THEN
    NEW.confirm_cliente_at := coalesce(NEW.confirm_cliente_at, now());
    NEW.confirm_equipo_at  := coalesce(NEW.confirm_equipo_at, now());
  ELSIF NEW.estado IS DISTINCT FROM 'completada' AND OLD.estado = 'completada' THEN
    NEW.confirm_cliente_at := NULL; NEW.confirm_equipo_at := NULL; NEW.confirm_equipo_por := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tarea_confirmaciones ON implementacion_tareas;
CREATE TRIGGER tarea_confirmaciones BEFORE UPDATE OF estado ON implementacion_tareas
  FOR EACH ROW EXECUTE FUNCTION trg_tarea_confirmaciones();

-- Aviso al cliente cuando el EQUIPO confirma primero (queda esperando su confirmación)
CREATE OR REPLACE FUNCTION trg_aviso_confirma_equipo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.confirm_equipo_at IS NOT NULL AND OLD.confirm_equipo_at IS NULL
     AND NEW.estado <> 'completada' AND NEW.responsable_tipo = 'ambos'
     AND EXISTS (SELECT 1 FROM portal_prep WHERE cliente_id = NEW.cliente_id AND implementacion_iniciada_at IS NOT NULL) THEN
    INSERT INTO portal_avisos (cliente_id, tipo, titulo, detalle, ref_id)
    VALUES (NEW.cliente_id, 'tarea_confirmada_equipo', 'El equipo de Salario confirmó la tarea',
            '«' || NEW.tarea || '» · falta tu confirmación', NEW.id);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS aviso_confirma_equipo ON implementacion_tareas;
CREATE TRIGGER aviso_confirma_equipo AFTER UPDATE OF confirm_equipo_at ON implementacion_tareas
  FOR EACH ROW EXECUTE FUNCTION trg_aviso_confirma_equipo();

SELECT 'ok' AS resultado,
  (SELECT count(*) FROM information_schema.columns WHERE table_name='implementacion_tareas' AND column_name LIKE 'confirm_%') AS columnas_esperado_3;
