// REGISTRAR CONSULTA (Supabase)
// Formulario que se completa después de cada atención por WhatsApp/Whaticket.
// Las consultas se guardan en la tabla 'consultas' de Supabase y se sincronizan
// en tiempo real entre todo el equipo.
//
// Cuando el asesor selecciona una solución de la base, al guardar se le suma
// 1 al contador de usos de esa solución.

// ── Array global de consultas (cargado al init, sincronizado via realtime) ──
let consultas = [];

let consultaSolucionId      = null; // id de la solución de la base elegida (si la hay)
let _consultaArchivosStaged = [];  // File objects pendientes para adjuntar a la solución

// ────────── Mapeo DB <-> UI ──────────

// La columna conexion_remota es de tipo TEXT en la base, así que puede traer
// 'true' / 'false' (lo que escribe la app hoy) o 'si' / 'no' (registros más
// viejos), o null. Se normaliza a un booleano real para que todo lo que la
// lee (métricas, detalle de consulta, score del cliente) interprete igual.
// Ojo: no alcanza con `valor || false`, porque el texto 'false' o 'no' es
// "verdadero" para JavaScript.
function _esConexionRemotaSi(valor) {
  if (valor === true) return true;
  if (valor === null || valor === undefined) return false;
  const v = String(valor).trim().toLowerCase();
  return v === 'true' || v === 'si' || v === 'sí' || v === '1';
}

function dbRowToConsulta(row) {
  return {
    id:          row.id,
    cliente:     row.cliente_nombre,          // la DB guarda cliente_nombre
    asesor:      row.asesor,
    categoria:   row.categoria,
    subtema:     row.subtema,
    repetida:    row.repetida ? 'si' : 'no',  // la DB usa boolean, la UI usa 'si'/'no'
    descripcion: row.descripcion,
    solucionId:    row.solucion_id,
    tiempo:        row.tiempo_resolucion ?? null,
    material:      row.material || null,
    remota:        _esConexionRemotaSi(row.conexion_remota),
    tipoConsulta:  row.tipo_consulta || 'soporte',
    contacto:      row.contacto || null,        // persona del cliente que consultó
    timestamp:     row.created_at
  };
}

// Aclaración bajo "Tiempo de resolución": en la plataforma el tiempo se carga como HORAS.MINUTOS
// (0.13 = 13 min, 1 = 1 hs, 2.45 = 2h 45min).
function actualizarHintTiempo() {
  const inp  = document.getElementById('r-tiempo');
  const hint = document.getElementById('r-tiempo-hint');
  if (!inp || !hint) return;
  const v = parseFloat(inp.value);
  if (typeof variosResumen === 'function') variosResumen();
  if (!v || isNaN(v) || v <= 0 || typeof hhmmAMinutos !== 'function') { hint.textContent = ''; return; }
  hint.textContent = '= ' + fmtMinutos(hhmmAMinutos(v));
}

// Sugerencias para "¿Quién consultó?": personas ya cargadas para el cliente elegido
function actualizarContactosDatalist() {
  const dl = document.getElementById('r-contacto-list');
  if (!dl) return;
  const nombre = (document.getElementById('r-cliente') || {}).value
              || ((document.getElementById('r-cliente-search') || {}).value || '').trim();
  const set = new Set();
  if (nombre && typeof consultas !== 'undefined') {
    consultas.forEach(c => { if (c.cliente === nombre && c.contacto) set.add(c.contacto); });
  }
  dl.innerHTML = [...set].sort().map(n => `<option value="${String(n).replace(/"/g, '&quot;')}"></option>`).join('');
}

// ────────── Eliminar consulta (descontando el uso de la solución) ──────────
//
// Punto único para borrar una consulta de la DB. Si la consulta tenía una
// solución de la base asociada (y por lo tanto le había sumado 1 uso al
// registrarse), se le resta ese uso al borrarla. Lanza error si falla el
// borrado; el descuento del uso es "best effort" y no corta el flujo.
async function eliminarConsultaDB(id) {
  // Si la consulta venía de un pendiente con archivos, se borran también (best effort)
  if (typeof pendArchivosBorrarDeConsulta === 'function') await pendArchivosBorrarDeConsulta(id);
  // Leer la solución asociada ANTES de borrar (después ya no está en la DB,
  // y el realtime puede sacarla del array en memoria).
  let solucionId = null;
  let asesor = null;
  let timestamp = null;
  const enMemoria = (typeof consultas !== 'undefined')
    ? consultas.find(c => String(c.id) === String(id))
    : null;
  if (enMemoria) {
    solucionId = enMemoria.solucionId || enMemoria.solucion_id || null;
    asesor     = enMemoria.asesor || null;
    timestamp  = enMemoria.timestamp || null;
  } else {
    try {
      const { data } = await sb().from('consultas')
        .select('solucion_id, asesor, created_at').eq('id', id).maybeSingle();
      if (data) { solucionId = data.solucion_id; asesor = data.asesor; timestamp = data.created_at; }
    } catch (e) { /* si no se puede leer, se borra igual sin descontar */ }
  }

  // ¿Esta consulta CREÓ la solución (en vez de usar una que ya existía)?
  // No hay un campo que lo marque, así que se deduce, y solo se borra si se
  // cumple TODO esto (para no llevarse por delante una solución cargada a mano):
  //   - la solución la cargó el mismo asesor de la consulta
  //   - se creó en el mismo momento que la consulta (±2 min)
  //   - tenía 1 uso o menos (el de esta consulta)
  //   - ninguna otra consulta la usa
  let borrarSolucion = false;
  let solucion = null;
  if (solucionId && typeof soluciones !== 'undefined') {
    solucion = soluciones.find(s => s.id === solucionId) || null;
    if (solucion && asesor && timestamp && solucion.createdAt) {
      const mismaPersona = solucion.autor === asesor;
      const mismoMomento = Math.abs(new Date(solucion.createdAt) - new Date(timestamp)) <= 120000;
      const pocosUsos    = (solucion.usos || 0) <= 1;
      if (mismaPersona && mismoMomento && pocosUsos) {
        try {
          const { data: otras } = await sb().from('consultas')
            .select('id').eq('solucion_id', solucionId).neq('id', id).limit(1);
          borrarSolucion = !otras || otras.length === 0;
        } catch (e) { borrarSolucion = false; } // ante la duda, no se borra
      }
    }
  }

  await dbDelete('consultas', id);

  if (!solucionId) return;

  if (borrarSolucion) {
    // La solución nació con esta consulta: se borra junto con ella.
    try {
      const paths = ((typeof kbArchivos !== 'undefined' && kbArchivos[solucionId]) || []).map(a => a.storage_path);
      if (paths.length) await sb().storage.from('soluciones-archivos').remove(paths);
      await dbDelete('soluciones', solucionId); // los registros de archivos caen por CASCADE
      soluciones = soluciones.filter(s => s.id !== solucionId);
      if (typeof kbArchivos !== 'undefined') delete kbArchivos[solucionId];
      if (typeof kbActiva !== 'undefined' && kbActiva === solucionId && typeof cerrarKB === 'function') cerrarKB();
      if (typeof renderKBList === 'function') renderKBList();
      if (typeof actualizarMetricasKB === 'function') actualizarMetricasKB();
      return;
    } catch (e) {
      console.warn('No se pudo borrar la solución creada por la consulta', e);
      // si falla, cae al descuento de uso de abajo
    }
  }

  if (typeof decrementarUsoSolucion === 'function') {
    try { await decrementarUsoSolucion(solucionId); }
    catch (e) { console.warn('No se pudo descontar el uso de la solución', e); }
  }
}

// ────────── Modal de registrar consulta ──────────

function abrirModalConsulta(clientePreseleccionado) {
  const modal = document.getElementById('modal-consulta');
  if (!modal) return;
  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden'; // evitar scroll del fondo

  // Inyectar categorías custom al desplegable
  cargarCategoriasCustom();

  // Inicializar panel de archivos
  _consultaArchivosStaged = [];
  _renderConsultaArchivos();

  // Si viene con cliente pre-seleccionado, rellenarlo
  if (clientePreseleccionado) {
    setTimeout(() => elegirClienteSearch(clientePreseleccionado), 50);
  }
}

function cerrarModalConsulta() {
  const modal = document.getElementById('modal-consulta');
  if (!modal) return;
  modal.style.display = 'none';
  document.body.style.overflow = '';
  resetFormConsulta();
  // Salir del modo "borrador de Whaticket" (oculta el panel de conversación)
  if (typeof borradorLimpiarModal === 'function') borradorLimpiarModal();
}

// Guardar y dejar el modal abierto para registrar otra consulta
async function guardarConsultaYOtra() {
  await guardarConsulta(true); // true = no cerrar modal
}

// Navegación desde card de cliente → abre el modal con cliente pre-seleccionado
function irARegistrarConsulta(nombreCliente) {
  abrirModalConsulta(nombreCliente);
}

// ────────── Init ──────────

// Muestra u oculta campos del form según el tipo de consulta seleccionado.
// Programación: form simplificado (sin repetida, material, remota, base soluciones)
// Soporte: form completo con base de soluciones
// Comercial: form sin base de soluciones
function onTipoConsultaChange() {
  const tipo    = (document.getElementById('r-tipo-consulta') || {}).value || 'soporte';
  const esProg  = tipo === 'programacion';
  const esSop   = tipo === 'soporte';
  const esImpl  = tipo === 'implementacion';

  const show = (id, visible) => {
    const el = document.getElementById(id);
    if (el) el.style.display = visible ? '' : 'none';
  };

  // Categoría/subtema estándar ↔ subtema libre de programación
  show('r-varios-wrap',    !esProg);
  show('r-row-cat',        !esProg && !esImpl);
  show('r-row-prog-sub',   esProg);

  // Repetida: solo soporte/comercial (la fila queda visible en implementación porque lleva el tiempo)
  show('r-row-rep',         !esProg);
  show('r-grp-rep',         !esProg && !esImpl);

  // Implementación: solo tiempo, detalle y archivos (sin categoría, contacto, repetida, material ni remota)
  show('r-row-contacto',    !esImpl);

  // Tiempo: solo visible en programación
  show('r-row-tiempo-solo', esProg);

  // Material + remota: solo soporte/comercial
  show('r-row-material',    !esProg && !esImpl);

  // Programación realizada: solo para programacion
  show('r-group-prog-realizada', esProg);

  // Base de soluciones: solo soporte (no impl, no programacion, no comercial)
  show('r-group-soluciones', esSop);

  // Archivos: en soporte van a la base de soluciones; en implementación quedan en el registro
  const lblArch = document.getElementById('r-archivos-label');
  if (lblArch) {
    lblArch.innerHTML = esImpl
      ? 'Archivos adjuntos <span style="font-size:calc(11px*var(--fs,1));color:var(--text3);font-weight:400">(opcional — quedan en el registro del cliente)</span>'
      : 'Archivos adjuntos a la solución <span style="font-size:calc(11px*var(--fs,1));color:var(--text3);font-weight:400">(opcional — se guardan en la base de soluciones)</span>';
  }

  // Label de descripción y placeholder
  const lbl  = document.getElementById('r-desc-label');
  const desc = document.getElementById('r-desc');
  if (esProg) {
    if (lbl)  lbl.textContent  = '¿Qué consultó el cliente?';
    if (desc) desc.placeholder = 'Ej: El cliente no sabía liquidar las horas extras en feriado...';
  } else if (esImpl) {
    if (lbl)  lbl.textContent  = 'Detalle del trabajo realizado';
    if (desc) desc.placeholder = 'Ej: Se configuró el módulo de liquidación, se cargaron los empleados...';
  } else {
    if (lbl)  lbl.textContent  = 'Descripción del problema';
    if (desc) desc.placeholder = 'Ej: El cliente no sabía liquidar las horas extras en feriado...';
  }

  // Poblar datalist de subtemas previos de programación
  if (esProg) {
    const datalist = document.getElementById('r-sub-prog-list');
    if (datalist && typeof consultas !== 'undefined') {
      const subtemasPrev = [...new Set(
        consultas
          .filter(c => c.tipoConsulta === 'programacion' && c.subtema)
          .map(c => c.subtema)
      )].sort();
      datalist.innerHTML = subtemasPrev.map(s => `<option value="${escapeHtmlConsulta(s)}">`).join('');
    }
  }
}

// Llena el select de tipo-consulta con las opciones habilitadas según el usuario logueado.
// - Alfredo Cesar     → soporte + programacion
// - Daniel Ferro      → soporte + comercial
// - Resto del equipo  → solo soporte
function initTipoConsulta() {
  const sel = document.getElementById('r-tipo-consulta');
  if (!sel) return;

  // window._currentAuthEmail se setea en auth.js al momento del login
  const email = (window._currentAuthEmail || '').toLowerCase();

  const esAlfredo     = email.includes('alfredo');
  const esDanielFerro = email.includes('danielferro') || email.includes('daniel.ferro');

  const valorActual = sel.value;
  sel.innerHTML = '<option value="soporte">Soporte</option>';
  if (esAlfredo)     sel.innerHTML += '<option value="programacion">Programación</option>';
  if (esDanielFerro) sel.innerHTML += '<option value="comercial">Comercial</option>';

  if (sel.querySelector('option[value="' + valorActual + '"]')) sel.value = valorActual;
}

async function initConsultas() {
  try {
    // Cargar todas las consultas (para métricas históricas)
    const rows = await dbList('consultas', { orderBy: 'created_at', ascending: false });
    consultas = rows.map(dbRowToConsulta);
    // Refrescar métricas del panel con los datos reales
    if (typeof refreshPanelMetrics === 'function') refreshPanelMetrics();
    // Chequear si con esta carga ya llegamos a un hito de consultas del año
    if (typeof checkHitoConsultas === 'function') checkHitoConsultas();
    // Re-renderizar cards de clientes para que muestren las stats correctas
    if (typeof renderClientes === 'function') renderClientes();
    // Refrescar la página de Consultas
    if (typeof refreshConsultasPage === 'function') refreshConsultasPage();
    suscribirConsultas();
    // Filtrar opciones del select según el rol y ajustar el form
    initTipoConsulta();
    onTipoConsultaChange();
  } catch (e) {
    console.error('Error cargando consultas', e);
  }
}

// ────────── Realtime ──────────

let _consultasChannel = null;
function suscribirConsultas() {
  if (_consultasChannel) return;
  _consultasChannel = sb()
    .channel('consultas-realtime')
    .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'consultas' },
        (payload) => {
          // Sacar entradas temporales del mismo cliente y reemplazar con el dato real
          consultas = consultas.filter(c => !c.id.toString().startsWith('_temp_'));
          if (!consultas.find(c => c.id === payload.new.id)) {
            consultas.unshift(dbRowToConsulta(payload.new));
            if (typeof refreshPanelMetrics === 'function') refreshPanelMetrics();
            // Chequear si esta nueva consulta nos hizo llegar a un hito del año
            if (typeof checkHitoConsultas === 'function') checkHitoConsultas();
            // Re-render cards de clientes para actualizar stats (consultas/mes, % repetidas)
            if (typeof renderClientes === 'function') renderClientes();
            // Refrescar la página de Consultas
            if (typeof refreshConsultasPage === 'function') refreshConsultasPage();
            // Refrescar el cartelito del Panel general (actividad de hoy, racha, etc.)
            if (typeof renderSaludoPanel === 'function') renderSaludoPanel();
            // Si el detalle de un cliente está abierto, refrescarlo
            if (typeof _detalleClienteId !== 'undefined' && _detalleClienteId &&
                payload.new.cliente_nombre && typeof goClienteDetail === 'function') {
              const clienteDetalle = typeof clientes !== 'undefined'
                ? clientes.find(c => c.id === _detalleClienteId)
                : null;
              if (clienteDetalle && clienteDetalle.nombre === payload.new.cliente_nombre) {
                goClienteDetail(_detalleClienteId);
              }
            }
          }
        })
    // Edición de un registro (por cualquier asesor): se actualiza en memoria y se refrescan las métricas
    .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'consultas' },
        (payload) => { if (typeof registroAplicarCambio === 'function') registroAplicarCambio(payload.new); })
    .subscribe();
}

// ────────── Categorías y subtemas custom (persistidos en consultas) ──────────

// Devuelve las categorías custom: las que aparecen en consultas pero no están en CATS.
// Se excluyen valores internos que no son categorías de clientes.
const CATEGORIAS_EXCLUIDAS = new Set([
  'programacion', 'programacion_interna', 'Programación interna',
  'implementacion', 'Implementación'
]);

// Normaliza un nombre de categoría para poder comparar variantes que en
// realidad son "lo mismo" pero se cargaron distinto a mano: mayúsculas,
// acentos, o singular/plural ("Actualización" / "actualizacion" /
// "Actualizaciones" / "Revisión" / "revision", etc.)
function _normCategoriaKey(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // saca acentos
    .replace(/ciones$/, 'cion'); // plural de "-ción" → singular
}

// Claves normalizadas de las categorías fijas (por label y por key interna),
// para no listar como "custom" algo que en el fondo ya es una categoría fija.
const CATS_NORM_KEYS = new Set([
  ...Object.keys(CATS).map(_normCategoriaKey),
  ...Object.values(CATS).map(c => _normCategoriaKey(c.label)),
]);

function getCategoriasCustom() {
  if (typeof consultas === 'undefined') return [];
  const conocidas = new Set(Object.keys(CATS));
  const todas = [...new Set(consultas.map(c => c.categoria).filter(Boolean))];
  const candidatas = todas.filter(c => !conocidas.has(c) && !CATEGORIAS_EXCLUIDAS.has(c));

  // Agrupar variantes equivalentes y quedarnos con una sola por grupo (la
  // más usada), descartando además las que ya son, en el fondo, una
  // categoría fija cargada con otra ortografía.
  const grupos = {}; // normKey -> { label, count }
  candidatas.forEach(c => {
    const key = _normCategoriaKey(c);
    if (CATS_NORM_KEYS.has(key)) return;
    const count = consultas.filter(x => x.categoria === c).length;
    if (!grupos[key] || count > grupos[key].count) {
      grupos[key] = { label: c, count };
    }
  });

  return Object.values(grupos).map(g => g.label).sort();
}

// Devuelve los subtemas custom usados para una categoría (no están en CATS[cat].sub)
function getSubtemasCustom(cat) {
  if (typeof consultas === 'undefined') return [];
  // Mapeo inverso: clave corta → label
  const catLabelMap = {};
  Object.entries(CATS).forEach(([k, cfg]) => { catLabelMap[k] = cfg.label; });
  const labelCat = catLabelMap[cat] || cat; // puede ser clave o label

  const conocidos = new Set(CATS[cat]?.sub || []);
  return [...new Set(
    consultas
      .filter(c => c.categoria === cat || c.categoria === labelCat)
      .map(c => c.subtema)
      .filter(s => s && !conocidos.has(s))
  )].sort();
}

// Inyecta las categorías custom al select r-cat (antes de "Otro")
function cargarCategoriasCustom() {
  const sel = document.getElementById('r-cat');
  if (!sel) return;

  // Quitar opciones custom previas (las que no son conocidas ni "otro")
  Array.from(sel.options).forEach(opt => {
    if (opt.value && !Object.keys(CATS).includes(opt.value) && opt.value !== '' && opt.value !== 'otro') {
      opt.remove();
    }
  });

  // Agregar las custom antes del "Otro"
  const custom = getCategoriasCustom();
  if (custom.length === 0) return;

  const otroOpt = sel.querySelector('option[value="otro"]');
  custom.forEach(cat => {
    // Evitar duplicados
    if (sel.querySelector(`option[value="${cat}"]`)) return;
    const opt = document.createElement('option');
    opt.value = cat;
    opt.text  = cat;
    sel.insertBefore(opt, otroOpt);
  });
}

// ────────── Form: subtemas ──────────

function updateRegSubtemas() {
  const cat           = document.getElementById('r-cat').value;
  const sel           = document.getElementById('r-sub');
  const catCustom     = document.getElementById('r-cat-custom');
  const subCustom     = document.getElementById('r-sub-custom');

  // Mostrar/ocultar input de categoría custom
  if (catCustom) {
    catCustom.style.display = cat === 'otro' ? 'block' : 'none';
    if (cat !== 'otro') catCustom.value = '';
  }

  // Siempre limpiar el input de subtema custom al cambiar categoría
  if (subCustom) { subCustom.style.display = 'none'; subCustom.value = ''; }

  if (!cat) {
    sel.innerHTML = '<option value="">Primero elegí categoría</option>';
    return;
  }

  if (cat === 'otro') {
    // Categoría libre → subtema también libre
    sel.innerHTML = '<option value="otro">Otro — escribí el subtema</option>';
    if (subCustom) subCustom.style.display = 'block';
    return;
  }

  if (CATS[cat]) {
    // Categoría conocida: subtemas fijos + custom ya usados + "Otro"
    const subCustomPrev = getSubtemasCustom(cat);
    sel.innerHTML = CATS[cat].sub.map(s => `<option>${s}</option>`).join('')
      + subCustomPrev.map(s => `<option>${escapeHtmlConsulta(s)}</option>`).join('')
      + '<option value="otro">Otro — nuevo subtema</option>';
  } else {
    // Categoría custom: subtemas previos usados con ella + "Otro"
    const subCustomPrev = getSubtemasCustom(cat);
    sel.innerHTML = subCustomPrev.map(s => `<option>${escapeHtmlConsulta(s)}</option>`).join('')
      + '<option value="otro">Otro — nuevo subtema</option>';
  }
}

function toggleRSubCustom() {
  const subVal    = (document.getElementById('r-sub') || {}).value;
  const subCustom = document.getElementById('r-sub-custom');
  if (!subCustom) return;
  subCustom.style.display = subVal === 'otro' ? 'block' : 'none';
  if (subVal !== 'otro') subCustom.value = '';
}

// ────────── Modal de solución ──────────

// Abre el modal de "qué solución usaste" para vincular a la consulta.
function elegirSolucionConsulta() {
  const cliente = (document.getElementById('r-cliente') || {}).value || '';
  if (!Array.isArray(soluciones) || soluciones.length === 0) {
    alert('La base de soluciones todavía está cargando. Esperá unos segundos y volvé a intentarlo.');
    return;
  }
  abrirModalSolucionUsada({
    cliente,
    contextoDescripcion: '',
    mostrarDocumentar: true,
    tituloModal: '¿Qué solución aplicaste?',
    subtituloModal: `Si la solución viene de la base, elegila para sumar 1 al contador. ${cliente ? 'Cliente: <strong>' + escapeHtmlConsulta(cliente) + '</strong>' : ''}`,
    onSeleccionar: (solucionId, accion) => {
      if (accion === 'elegida' && solucionId) {
        consultaSolucionId = solucionId;
        renderSolucionElegida();
      } else if (accion === 'documentar-nueva') {
        consultaSolucionId = null;
        renderSolucionElegida();
      }
    }
  });
}

// Elegir una solución directamente desde las sugerencias automáticas del form
function elegirSolucionDesdeSugerencia(solucionId) {
  consultaSolucionId = solucionId;
  renderSolucionElegida();
  // Ocultar el bloque de sugerencias
  const cont = document.getElementById('r-kb-suggestions');
  if (cont) { cont.style.display = 'none'; cont.innerHTML = ''; }
}

function quitarSolucionConsulta() {
  consultaSolucionId = null;
  renderSolucionElegida();
}

function renderSolucionElegida() {
  const cont     = document.getElementById('r-sol-elegida');
  const solGroup = document.getElementById('r-sol-group');
  if (!cont) return;

  if (!consultaSolucionId) {
    cont.innerHTML = '';
    cont.style.display = 'none';
    if (solGroup) solGroup.style.display = '';
    return;
  }

  const s = (soluciones || []).find(x => x.id === consultaSolucionId);
  if (!s) {
    consultaSolucionId = null;
    cont.innerHTML = '';
    cont.style.display = 'none';
    if (solGroup) solGroup.style.display = '';
    return;
  }

  const cat = (CATS[s.cat] || { label: s.cat, bg: '#eee', text: '#444' });
  cont.style.display = 'flex';
  cont.innerHTML = `
    <div class="sol-elegida__info">
      <div class="sol-elegida__title">${escapeHtmlConsulta(s.titulo)}</div>
      <div class="sol-elegida__meta">
        <span class="badge" style="background:${cat.bg};color:${cat.text}">${cat.label}</span>
        <span style="color:var(--text3)">${escapeHtmlConsulta(s.sub || '')} &middot; ${s.usos} uso${s.usos === 1 ? '' : 's'}</span>
      </div>
    </div>
    <button type="button" class="btn-sm" onclick="quitarSolucionConsulta()" title="Quitar la solución vinculada">✕ Quitar</button>
  `;

  // Ocultar el textarea de solución — ya tenemos una de la base
  if (solGroup) {
    solGroup.style.display = 'none';
    const ta = document.getElementById('r-sol');
    if (ta) ta.value = '';
  }
}

// ────────── Guardar consulta ──────────

// Evita guardar dos veces si se toca el botón de nuevo mientras todavía está guardando
function _consultaBloquearBotones(bloquear) {
  window._guardandoConsulta = bloquear;
  document.querySelectorAll('#modal-consulta .mc-actions button')
    .forEach(b => {
      b.disabled = bloquear; b.style.opacity = bloquear ? '.55' : '';
      if (b.classList.contains('btn-primary')) {
        if (bloquear) { b.dataset.txt = b.textContent; b.textContent = 'Guardando...'; }
        else if (b.dataset.txt) { b.textContent = b.dataset.txt; delete b.dataset.txt; }
      }
    });
}

async function guardarConsulta(mantenerAbierto = false) {
  if (window._guardandoConsulta) return;   // ya hay un guardado en curso
  // El select oculto puede perder su valor si Realtime reconstruye las opciones;
  // usar el campo de búsqueda visible como fallback.
  let cliente      = (document.getElementById('r-cliente') || {}).value
                  || ((document.getElementById('r-cliente-search') || {}).value || '').trim();

  // Categoría y subtema: se calculan más abajo según el tipo de consulta
  const catSelect  = (document.getElementById('r-cat') || {}).value || '';
  const catCustom  = ((document.getElementById('r-cat-custom') || {}).value || '').trim();
  const subSelect  = (document.getElementById('r-sub') || {}).value || '';
  const subCustom  = ((document.getElementById('r-sub-custom') || {}).value || '').trim();

  const repetida = (document.getElementById('r-rep')     || {}).value || 'no';
  const desc     = ((document.getElementById('r-desc')   || {}).value || '').trim();
  const solucion = ((document.getElementById('r-sol')    || {}).value || '').trim();
  const tiempoRaw = (document.getElementById('r-tiempo') || {}).value || '';
  const tiempo    = tiempoRaw ? parseFloat(tiempoRaw) : null;
  const material      = (document.getElementById('r-material')      || {}).value || 'ninguno';
  const remota        = (document.getElementById('r-remota')        || {}).value || 'no';
  const tipoConsulta  = (document.getElementById('r-tipo-consulta') || {}).value || 'soporte';
  const contacto      = ((document.getElementById('r-contacto') || {}).value || '').trim() || null;
  const esProg        = tipoConsulta === 'programacion';
  const esImpl        = tipoConsulta === 'implementacion';

  // ── Varios clientes: el mismo trabajo hecho a varios; el tiempo total se divide entre ellos ──
  const modoVarios = typeof variosActivo === 'function' && variosActivo() && !esProg && !window._borradorActivoId;
  const destinos   = modoVarios ? variosLista() : [];
  if (modoVarios) {
    if (destinos.length < 2) { alert('Elegí al menos 2 clientes (o desmarcá "Se lo hice a varios clientes").'); return; }
    if (!tiempo || isNaN(tiempo) || tiempo <= 0) {
      alert('Ingresá el tiempo total de trabajo: se divide entre los clientes elegidos.');
      const ti = document.getElementById('r-tiempo'); if (ti) ti.focus(); return;
    }
    cliente = destinos[0];   // para que pasen las validaciones comunes
  }

  // ── Para programación: leer campos específicos ──
  let cat, subtema;
  if (esProg) {
    cat = 'programacion';
    subtema = ((document.getElementById('r-sub-prog') || {}).value || '').trim();
    if (!cliente) { alert('Elegí un cliente.'); return; }
    if (!subtema) { alert('Escribí el subtema o módulo.'); document.getElementById('r-sub-prog').focus(); return; }
  } else if (esImpl) {
    // ── Implementación: solo cliente, tiempo y detalle ──
    cat = 'Implementación';
    subtema = null;
    if (!cliente) { alert('Elegí un cliente.'); return; }
    if (!tiempo || isNaN(tiempo) || tiempo <= 0) { alert('Ingresá el tiempo de trabajo.'); document.getElementById('r-tiempo').focus(); return; }
    if (!desc) { alert('Completá el detalle del trabajo realizado.'); document.getElementById('r-desc').focus(); return; }
  } else {
    // ── Validaciones soporte/comercial ──
    if (!cliente) { alert('Elegí un cliente.'); return; }
    if (!catSelect) { alert('Elegí una categoría.'); document.getElementById('r-cat').focus(); return; }
    if (catSelect === 'otro' && !catCustom) {
      alert('Escribí el nombre de la nueva categoría.'); document.getElementById('r-cat-custom').focus(); return;
    }
    if (!subSelect || subSelect.toLowerCase().includes('primero')) {
      alert('Elegí un subtema.'); document.getElementById('r-sub').focus(); return;
    }
    if (subSelect === 'otro' && !subCustom) {
      alert('Escribí el nombre del nuevo subtema.'); document.getElementById('r-sub-custom').focus(); return;
    }
    cat = catSelect === 'otro' ? catCustom : catSelect;
    subtema = subSelect === 'otro' ? subCustom : subSelect;

    // Descripción del problema: obligatoria para soporte y comercial
    if (!desc) {
      alert('Describí el problema o consulta del cliente.');
      const el = document.getElementById('r-desc');
      if (el) el.focus();
      return;
    }
  }

  // ── Lógica de solución (solo para SOPORTE) ──
  // Programación, Comercial e Implementación NO alimentan la base de soluciones.
  let nuevaSolucionId = null;

  if (!esProg && !esImpl && tipoConsulta !== 'comercial') {
    if (consultaSolucionId) {
      // Solución elegida de la base → sumar uso
      if (typeof incrementarUsoSolucion === 'function') {
        try { for (let n = 0; n < Math.max(1, destinos.length); n++) await incrementarUsoSolucion(consultaSolucionId); }
        catch (e) { console.warn('No se pudo sumar uso a la solución', e); }
      }
    } else if (solucion) {
      // El asesor escribió la solución manualmente → crear nueva entrada en KB
      const pasos = solucion.split('\n')
        .map(p => p.replace(/^\s*paso\s*\d+\s*[:\.\-]?\s*/i, '').trim())
        .filter(p => p.length > 0);
      if (pasos.length > 0) {
        const autor          = (typeof currentMember !== 'undefined' && currentMember) ? currentMember.nombre : 'Equipo';
        const tituloSolucion = desc
          ? (desc.length > 200 ? desc.substring(0, 197) + '...' : desc)
          : (subtema || cat || 'Sin título');
        try {
          const inserted = await dbInsert('soluciones', {
            titulo: tituloSolucion, cat, sub: subtema,
            pasos, material: 'Sin material', aplica: 'Todos', autor, usos: Math.max(1, destinos.length)
          });
          nuevaSolucionId = inserted.id;
        } catch (e) {
          console.error('Error creando solución', e);
          // No bloqueamos el guardado de la consulta si falla la KB
          console.warn('La consulta se guardará sin vincular a la base de soluciones.');
        }
      }
    }
    // Si no hay solucionId ni texto de solución → se guarda la consulta sin vincular KB (opcional)
  }

  // Para programación: leer tiempo y descripción de sus campos específicos
  const tiempoProgRaw = (document.getElementById('r-tiempo-prog') || {}).value || '';
  const tiempoProg    = tiempoProgRaw ? parseFloat(tiempoProgRaw) : null;
  const progRealizada = ((document.getElementById('r-prog-realizada') || {}).value || '').trim();
  const tiempoFinal   = esProg ? tiempoProg : tiempo;

  // ── Persistencia en Supabase ──
  const asesor = (typeof currentMember !== 'undefined' && currentMember) ? currentMember.nombre : 'Equipo';
  let clienteObj = (typeof clientes !== 'undefined') ? clientes.find(c => c.nombre === cliente) : null;

  // Si se está registrando desde "Por registrar", el modal siempre se cierra al guardar
  const veniaDeBorrador = !!window._borradorActivoId;
  if (veniaDeBorrador) mantenerAbierto = false;

  _consultaBloquearBotones(true);
  try {
    // Tiempo por cliente: total en minutos ÷ cantidad de clientes, redondeado al minuto (se guarda como HH.MM)
    const tiempoCli = modoVarios
      ? minutosAHHMM(Math.max(1, Math.round(hhmmAMinutos(tiempo) / destinos.length)))
      : tiempoFinal;
    const nombresDestino = modoVarios ? destinos : [cliente];
    const filas = nombresDestino.map(nombreCli => {
      const cObj = (typeof clientes !== 'undefined') ? clientes.find(c => c.nombre === nombreCli) : null;
      return {
        cliente_id:        cObj ? cObj.id : null,
        cliente_nombre:    nombreCli,
        asesor,
        categoria:         cat,
        subtema,
        repetida:          (esProg || esImpl) ? false : repetida === 'si',
        descripcion:       esProg && progRealizada
                             ? (desc ? desc + '\n\n✅ Programado: ' + progRealizada : '✅ Programado: ' + progRealizada)
                             : (desc || null),
        // Para programación: no usa base de soluciones
        solucion_id:       esProg ? null : (consultaSolucionId || nuevaSolucionId || null),
        tiempo_resolucion: (tiempoCli && !isNaN(tiempoCli) && tiempoCli > 0) ? tiempoCli : null,
        material:          esProg ? null : (material !== 'ninguno' ? material : null),
        conexion_remota:   esProg ? false : (remota === 'si' ? true : false),
        tipo_consulta:     tipoConsulta,
        contacto:          esImpl ? null : contacto
      };
    });
    // Un solo pedido a la base para todos los clientes (más rápido y todo o nada: no quedan cargas a medias)
    let consultaGuardada = null;
    if (filas.length === 1) {
      consultaGuardada = await dbInsert('consultas', filas[0]);
    } else {
      const { data: insertadas, error: errIns } = await sb().from('consultas').insert(filas).select();
      if (errIns) throw errIns;
      consultaGuardada = (insertadas && insertadas[0]) || null;
    }
    nombresDestino.forEach(nombreCli => {
      consultas.unshift({
        id:           '_temp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        cliente:      nombreCli,
        asesor,
        categoria:    cat,
        subtema,
        repetida:     esProg ? 'no' : (repetida === 'si' ? 'si' : 'no'),
        descripcion:  desc || null,
        solucionId:   esProg ? null : (consultaSolucionId || nuevaSolucionId || null),
        tiempo:       (tiempoCli && !isNaN(tiempoCli) && tiempoCli > 0) ? tiempoCli : null,
        material:     esProg ? null : (material !== 'ninguno' ? material : null),
        remota:       esProg ? false : remota === 'si',
        tipoConsulta: tipoConsulta,
        contacto,
        timestamp:    new Date().toISOString()
      });
    });
    clienteObj = (typeof clientes !== 'undefined') ? clientes.find(c => c.nombre === cliente) : null;

    // Si venía de un borrador de Whaticket: marcarlo como registrado
    if (veniaDeBorrador && typeof borradorMarcarRegistrado === 'function') {
      await borradorMarcarRegistrado(consultaGuardada.id, clienteObj);
    }

    // Implementación: los archivos quedan en el registro (se ven en el detalle de la consulta del cliente)
    if (esImpl && _consultaArchivosStaged.length > 0 && typeof pendArchivosSubirAConsulta === 'function') {
      const fallos = await pendArchivosSubirAConsulta(consultaGuardada.id, _consultaArchivosStaged);
      if (fallos) toastError(`No se pudieron subir ${fallos} archivo${fallos !== 1 ? 's' : ''}. ¿Se corrió la migración 068 y existe el bucket pendientes-archivos?`);
      _consultaArchivosStaged = [];
    }

    // Subir archivos staged a la solución (nueva o existente de la base)
    const solIdParaArchivos = (esProg || esImpl) ? null : (consultaSolucionId || nuevaSolucionId || null);
    if (solIdParaArchivos && _consultaArchivosStaged.length > 0) {
      for (const file of _consultaArchivosStaged) {
        try { await _subirArchivoKB(solIdParaArchivos, file); } catch (e) { /* no bloquear */ }
      }
      _consultaArchivosStaged = [];
    }

    if (typeof refreshPanelMetrics === 'function') refreshPanelMetrics();
    // Recalcular adopción, autonomía y score del cliente con la nueva consulta incluida
    await Promise.all((modoVarios ? destinos : [cliente]).map(async nombreCli => {
      await recalcularAdopcionCliente(nombreCli);
      await recalcularAutonomiaCliente(nombreCli);
      await recalcularScoreCliente(nombreCli);
    }));
  } catch (e) {
    console.error('Error guardando consulta', e);
    _consultaBloquearBotones(false);
    alert('No se pudo guardar la consulta: ' + e.message);
    return;
  }
  _consultaBloquearBotones(false);

  // ── Reset y cierre del modal ──
  resetFormConsulta();

  if (mantenerAbierto) {
    // "Guardar y registrar otra": mostrar confirmación brevemente dentro del modal
    const ok = document.getElementById('reg-ok');
    if (ok) {
      ok.style.display = 'flex';
      ok.innerHTML = nuevaSolucionId
        ? '<strong>Consulta guardada.</strong>&nbsp;Se agregó una nueva solución a la base.'
        : '<strong>Consulta guardada.</strong>&nbsp;Podés registrar otra.';
      setTimeout(() => ok.style.display = 'none', 3000);
    }
  } else {
    // Cierre normal: cerrar modal y mostrar toast
    cerrarModalConsulta();
  }

  // Si el detalle de ese cliente está abierto, refrescarlo inmediatamente
  if (typeof _detalleClienteId !== 'undefined' && _detalleClienteId &&
      typeof goClienteDetail === 'function') {
    const clienteDetalle = typeof clientes !== 'undefined'
      ? clientes.find(c => c.nombre === cliente)
      : null;
    if (clienteDetalle && clienteDetalle.id === _detalleClienteId) {
      goClienteDetail(_detalleClienteId);
    }
  }

  if (modoVarios) {
    const minCli = Math.max(1, Math.round(hhmmAMinutos(tiempo) / destinos.length));
    toast(`Registrado en ${destinos.length} clientes · ${fmtMinutos(minCli)} a cada uno`);
  } else {
    toast(nuevaSolucionId ? 'Consulta guardada y nueva solución agregada a la base' : 'Consulta guardada correctamente');
  }
}

// ────────── Cálculo de score de riesgo ──────────
//
// Score 0-10: cuanto más alto, mejor cliente.
//   - Adopción (0-4 pts):      adopcion% / 100 * 4
//   - Autonomía (0-3 pts):     alta=3, media=1.5, baja=0
//   - No repetición (0-3 pts): (1 - pct_repetidas) * 3
//                               si no hay consultas aún → 1.5 (neutral)
//
// Se recalcula y guarda en Supabase cada vez que se registra una consulta.

async function recalcularScoreCliente(nombreCliente) {
  // Buscar el cliente en el array global
  const cliente = (typeof clientes !== 'undefined')
    ? clientes.find(c => c.nombre === nombreCliente)
    : null;
  if (!cliente) return;

  // ── Componente adopción (0-4 pts) ──
  const adopcionPts = ((cliente.adopcion || 0) / 100) * 4;

  // ── Componente autonomía (0-3 pts) ──
  const autonomiaPts = { alta: 3, media: 1.5, baja: 0 }[cliente.autonomia] ?? 1.5;

  // ── Componente no-repetición (0-3 pts) ──
  // Usa todas las consultas históricas del cliente
  const todasDelCliente = (typeof consultas !== 'undefined')
    ? consultas.filter(c => c.cliente === nombreCliente)
    : [];
  let repPts;
  if (todasDelCliente.length === 0) {
    repPts = 1.5; // neutral si no hay datos todavía
  } else {
    const repetidas  = todasDelCliente.filter(c => c.repetida === 'si').length;
    const pctRepetidas = repetidas / todasDelCliente.length;
    repPts = (1 - pctRepetidas) * 3;
  }

  // ── Score final (redondeado, clampeado a 0-10) ──
  const scoreNuevo = Math.min(10, Math.max(0, Math.round(adopcionPts + autonomiaPts + repPts)));

  // Solo actualizar si cambió para no generar escrituras innecesarias
  if (scoreNuevo === cliente.score) return;

  try {
    await dbUpdate('clientes', cliente.id, { score: scoreNuevo });
    // Actualizar en memoria para que la tabla de score se refresque al instante
    cliente.score = scoreNuevo;
    if (typeof refreshClientMetrics === 'function') refreshClientMetrics();
  } catch (e) {
    console.warn('No se pudo actualizar el score de', nombreCliente, e);
  }
}

// ────────── Cálculo de autonomía automática ──────────
//
// Se alimenta de las consultas reales del cliente (últimos 3 meses).
// Dos señales:
//   - Frecuencia mensual promedio (cuánto nos llama)
//   - % consultas repetidas (si repite preguntas, no aprende)
//
// Puntaje 0-6:
//   Frecuencia (0-3 pts): ≤2/mes → 3 | 3-5/mes → 2 | 6-8/mes → 1 | >8/mes → 0
//   Repetición (0-3 pts): ≤15%   → 3 | 16-35%  → 2 | 36-55%  → 1 | >55%   → 0
//
//   Alta:  5-6 pts
//   Media: 3-4 pts
//   Baja:  0-2 pts
//
// Requiere mínimo 3 consultas históricas para disparar.
// Si no hay datos suficientes, no modifica el valor existente.
//
// La fórmula vive en _calcularAutonomiaFormula() (más abajo) para poder
// reusarla también en el Panel general: el gráfico de "Autonomía de
// clientes" recalcula esta misma fórmula con las consultas de hasta el mes
// que se esté mirando, igual que hacen el resto de los gráficos del panel
// (ej: "Consultas por categoría") al navegar entre meses.

// Dado el histórico de consultas de UN cliente (ya ordenado, lo que importa
// es que "todas" incluya solo lo que existía hasta fechaRef) devuelve la
// autonomía que daría la fórmula, o null si no hay datos suficientes para
// que dispare (en ese caso el valor vigente no se toca).
function _calcularAutonomiaFormula(todasDelCliente, fechaRef) {
  // Sin datos suficientes → no dispara
  if (todasDelCliente.length < 3) return null;

  // Últimos 3 meses contados desde fechaRef
  const hace3Meses = new Date(fechaRef.getFullYear(), fechaRef.getMonth() - 3, 1);
  const recientes  = todasDelCliente.filter(c => new Date(c.timestamp) >= hace3Meses);

  // Sin actividad reciente tampoco dispara (cliente inactivo, sin señal)
  if (recientes.length === 0) return null;

  // ── Frecuencia mensual promedio (últimos 3 meses) ──
  const avgMensual = recientes.length / 3;
  const frecPts = avgMensual <= 2 ? 3
                : avgMensual <= 5 ? 2
                : avgMensual <= 8 ? 1
                : 0;

  // ── % consultas repetidas (histórico completo) ──
  const pctRep = todasDelCliente.filter(c => c.repetida === 'si').length / todasDelCliente.length;
  const repPts = pctRep <= 0.15 ? 3
               : pctRep <= 0.35 ? 2
               : pctRep <= 0.55 ? 1
               : 0;

  // ── % con material enviado (señal negativa: necesitó material de apoyo) ──
  const conMaterial = todasDelCliente.filter(c => c.material && c.material !== 'ninguno').length;
  const pctMaterial = conMaterial / todasDelCliente.length;
  // Si en más del 50% de las consultas hubo que mandarle material → resta 1 pt
  const materialPenalty = pctMaterial > 0.50 ? -1 : 0;

  // ── % con conexión remota (señal negativa: no pudo resolverlo solo) ──
  const conRemota = todasDelCliente.filter(c => c.remota === true || c.remota === 'si').length;
  const pctRemota = conRemota / todasDelCliente.length;
  // Si en más del 40% de las consultas hubo que conectarse → resta 1 pt
  const remotaPenalty = pctRemota > 0.40 ? -1 : 0;

  // ── Resultado ──
  const total = frecPts + repPts + materialPenalty + remotaPenalty;
  return total >= 5 ? 'alta'
       : total >= 3 ? 'media'
       : 'baja';
}

async function recalcularAutonomiaCliente(nombreCliente) {
  const cliente = (typeof clientes !== 'undefined')
    ? clientes.find(c => c.nombre === nombreCliente)
    : null;
  if (!cliente) return;

  const todasDelCliente = (typeof consultas !== 'undefined')
    ? consultas.filter(c => c.cliente === nombreCliente)
    : [];

  const nuevaAutonomia = _calcularAutonomiaFormula(todasDelCliente, new Date());
  if (nuevaAutonomia === null) return;      // sin datos suficientes → no tocar
  if (nuevaAutonomia === cliente.autonomia) return; // no cambió

  try {
    await dbUpdate('clientes', cliente.id, { autonomia: nuevaAutonomia });
    cliente.autonomia = nuevaAutonomia;
    if (typeof renderClientes    === 'function') renderClientes();
    if (typeof refreshClientMetrics === 'function') refreshClientMetrics();
    if (typeof refreshAlertas    === 'function') refreshAlertas();
  } catch (e) {
    console.warn('No se pudo actualizar la autonomía de', nombreCliente, e);
  }
}

// ────────── Cálculo de adopción automática ──────────
//
// Se alimenta de las consultas del último mes.
// Tres señales:
//   - Frecuencia mensual (40 pts): cuánto llama el cliente
//   - Conexión remota   (30 pts): % consultas que requirieron conexión remota
//   - Material enviado  (30 pts): % consultas que requirieron envío de material
//
// Requiere mínimo 3 consultas históricas para disparar.
// Si no hay datos suficientes, no modifica el valor existente.

async function recalcularAdopcionCliente(nombreCliente) {
  const cliente = (typeof clientes !== 'undefined')
    ? clientes.find(c => c.nombre === nombreCliente)
    : null;
  if (!cliente) return;

  const todasDelCliente = (typeof consultas !== 'undefined')
    ? consultas.filter(c => c.cliente === nombreCliente)
    : [];

  // Sin datos suficientes → no tocar
  if (todasDelCliente.length < 3) return;

  // Último mes
  const ahora    = new Date();
  const haceUnMes = new Date(ahora.getFullYear(), ahora.getMonth() - 1, ahora.getDate());
  const recientes = todasDelCliente.filter(c => new Date(c.timestamp) >= haceUnMes);

  // Sin actividad reciente → no tocar
  if (recientes.length === 0) return;

  // ── Frecuencia mensual (40 pts) ──
  const freq = recientes.length;
  const frecPts = freq <= 1 ? 40
                : freq <= 2 ? 30
                : freq <= 4 ? 20
                : freq <= 7 ? 10
                : 0;

  // ── % conexión remota (30 pts) ──
  const conRemota  = recientes.filter(c => c.remota === true || c.remota === 'si').length;
  const pctRemota  = conRemota / recientes.length;
  const remotaPts  = pctRemota <= 0.10 ? 30
                   : pctRemota <= 0.25 ? 20
                   : pctRemota <= 0.50 ? 10
                   : 0;

  // ── % material enviado (30 pts) ──
  const conMaterial = recientes.filter(c => c.material && c.material !== 'ninguno').length;
  const pctMaterial = conMaterial / recientes.length;
  const materialPts = pctMaterial <= 0.15 ? 30
                    : pctMaterial <= 0.35 ? 20
                    : pctMaterial <= 0.60 ? 10
                    : 0;

  const nuevaAdopcion = Math.min(100, Math.max(0, frecPts + remotaPts + materialPts));

  // Solo guardar si cambió
  if (nuevaAdopcion === cliente.adopcion) return;

  try {
    await dbUpdate('clientes', cliente.id, { adopcion: nuevaAdopcion });
    cliente.adopcion = nuevaAdopcion;
    if (typeof renderClientes       === 'function') renderClientes();
    if (typeof refreshClientMetrics === 'function') refreshClientMetrics();
    if (typeof refreshAlertas       === 'function') refreshAlertas();
  } catch (e) {
    console.warn('No se pudo actualizar la adopción de', nombreCliente, e);
  }
}

// ────────── Buscador de clientes (reemplaza el select nativo) ──────────

let _clienteSearchTimeout = null;

function filtrarClienteSearch() {
  const input    = document.getElementById('r-cliente-search');
  const dropdown = document.getElementById('r-cliente-dropdown');
  const select   = document.getElementById('r-cliente');
  if (!input || !dropdown || !select) return;

  // Posicionar el dropdown justo debajo del input
  const rect = input.getBoundingClientRect();
  dropdown.style.top   = (rect.bottom + 2) + 'px';
  dropdown.style.left  = rect.left + 'px';
  dropdown.style.width = rect.width + 'px';

  const q = input.value.trim().toLowerCase();

  // Obtener la lista de opciones del select oculto
  // value (no text): option.text colapsa los espacios dobles del nombre y rompía la coincidencia
  const opciones = Array.from(select.options)
    .map(o => o.value || o.text)
    .filter(t => t && t !== 'Cargando clientes...');

  const filtradas = q
    ? opciones.filter(n => n.toLowerCase().includes(q))
    : opciones;

  if (filtradas.length === 0) {
    dropdown.innerHTML = `<div style="padding:10px 14px;color:var(--text3);font-size:calc(13px*var(--fs,1))">Sin resultados</div>`;
  } else {
    dropdown.innerHTML = filtradas.map(n => `
      <div
        class="cliente-search-opt"
        onmousedown="elegirClienteSearch('${n.replace(/'/g, "\\'")}')"
        style="padding:9px 14px;cursor:pointer;font-size:calc(13px*var(--fs,1));border-radius:6px"
      >${n}</div>`).join('');
  }
  // Forzar fondo sólido tomando el color computado del body/html
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#1e1e2e';
  dropdown.style.background = bg;
  dropdown.style.display = 'block';
}

function elegirClienteSearch(nombre) {
  const input    = document.getElementById('r-cliente-search');
  const select   = document.getElementById('r-cliente');
  const dropdown = document.getElementById('r-cliente-dropdown');
  if (input)    input.value  = nombre;
  if (select)   select.value = nombre;
  if (dropdown) dropdown.style.display = 'none';
  // Ajustar opciones de tipo según el área del cliente seleccionado
  actualizarTipoSegunCliente(nombre);
}

// Filtra las opciones de r-tipo-consulta según el área del cliente:
// - área 'implementacion' → solo muestra 'implementacion'
// - cualquier otra área   → muestra las opciones del rol del usuario (sin 'implementacion')
function actualizarTipoSegunCliente(nombreCliente) {
  const sel = document.getElementById('r-tipo-consulta');
  if (!sel) return;

  // Cliente en implementación: área 'impl' o cronograma con tareas sin completar (misma regla que Nuevo pendiente)
  const esImpl = (typeof _pfClienteEsImpl === 'function')
    ? _pfClienteEsImpl(nombreCliente)
    : ((clientes.find(c => c.nombre === nombreCliente) || {}).area === 'impl');

  if (esImpl) {
    // Solo implementacion
    sel.innerHTML = '<option value="implementacion">Implementación</option>';
    sel.value = 'implementacion';
  } else {
    // Reconstruir opciones según rol del usuario (sin implementacion)
    const email         = (window._currentAuthEmail || '').toLowerCase();
    const esAlfredo     = email.includes('alfredo');
    const esDanielFerro = email.includes('danielferro') || email.includes('daniel.ferro');
    const valorActual   = sel.value === 'implementacion' ? 'soporte' : sel.value;
    sel.innerHTML = '<option value="soporte">Soporte</option>';
    if (esAlfredo)     sel.innerHTML += '<option value="programacion">Programación</option>';
    if (esDanielFerro) sel.innerHTML += '<option value="comercial">Comercial</option>';
    if (sel.querySelector('option[value="' + valorActual + '"]')) sel.value = valorActual;
  }
  // Actualizar visibilidad de campos según el tipo resultante
  onTipoConsultaChange();
}

function cerrarClienteSearch() {
  // Pequeño delay para que el onmousedown del item alcance a disparar primero
  setTimeout(() => {
    const dropdown = document.getElementById('r-cliente-dropdown');
    if (dropdown) dropdown.style.display = 'none';
  }, 150);
}

// ────────── Reset del form ──────────

function resetFormConsulta() {
  if (typeof variosReset === 'function') variosReset();
  // Limpiar buscador de cliente
  const clienteSearch = document.getElementById('r-cliente-search');
  if (clienteSearch) clienteSearch.value = '';
  const clienteDrop = document.getElementById('r-cliente-dropdown');
  if (clienteDrop) clienteDrop.style.display = 'none';

  // Selects y inputs con ID
  const ids = ['r-cliente', 'r-rep', 'r-material', 'r-remota'];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.selectedIndex = 0;
  });

  // Categoría: resetear a "Seleccioná..." y actualizar subtemas (también oculta los inputs custom)
  const selCat = document.getElementById('r-cat');
  if (selCat) {
    selCat.value = '';
    updateRegSubtemas();
  }
  const catCustom = document.getElementById('r-cat-custom');
  if (catCustom) { catCustom.value = ''; catCustom.style.display = 'none'; }
  const subCustom = document.getElementById('r-sub-custom');
  if (subCustom) { subCustom.value = ''; subCustom.style.display = 'none'; }

  // Globito de consulta repetida
  window._repConsultaId = null;
  if (typeof repBurbujaActualizar === 'function') repBurbujaActualizar();

  // Persona del cliente que consultó
  const contactoInp = document.getElementById('r-contacto');
  if (contactoInp) contactoInp.value = '';

  // Tiempo de resolución
  const tiempo = document.getElementById('r-tiempo');
  if (tiempo) tiempo.value = '';
  const tiempoHint = document.getElementById('r-tiempo-hint');
  if (tiempoHint) tiempoHint.textContent = '';
  const tiempoProg = document.getElementById('r-tiempo-prog');
  if (tiempoProg) tiempoProg.value = '';
  const subProg = document.getElementById('r-sub-prog');
  if (subProg) subProg.value = '';
  const progRealizada = document.getElementById('r-prog-realizada');
  if (progRealizada) progRealizada.value = '';

  // Textareas
  const desc = document.getElementById('r-desc');
  if (desc) desc.value = '';

  // Solución elegida de la base y su textarea
  if (typeof borradorSolSugeridaOcultar === 'function') borradorSolSugeridaOcultar();
  consultaSolucionId = null;
  _consultaArchivosStaged = [];
  _renderConsultaArchivos();
  renderSolucionElegida();
  const sol = document.getElementById('r-sol');
  if (sol) sol.value = '';

  // Asegurarse de que el grupo de solución quede visible
  const solGroup = document.getElementById('r-sol-group');
  if (solGroup) solGroup.style.display = '';

  // Restaurar las opciones de tipo según el rol del usuario (sin cliente seleccionado)
  initTipoConsulta();
  onTipoConsultaChange();
}

// ────────── Helpers ──────────

function escapeHtmlConsulta(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

window.addEventListener('app-ready', initConsultas);


// ────────── Archivos adjuntos en el form de consulta ─────────────────────

function _renderConsultaArchivos() {
  const container = document.getElementById('r-archivos-consulta');
  if (!container) return;

  const _icon = (mime, nombre) => {
    const ext = (nombre || '').split('.').pop().toLowerCase();
    if (ext === 'pdf' || (mime||'').includes('pdf'))                                               return '📄';
    if (['xlsx','xls','csv','ods'].includes(ext) || (mime||'').includes('sheet'))                  return '📊';
    if (['docx','doc','odt'].includes(ext) || (mime||'').includes('word'))                         return '📝';
    if (['pptx','ppt','odp'].includes(ext) || (mime||'').includes('presentation'))                 return '📑';
    if (['png','jpg','jpeg','gif','webp','svg'].includes(ext) || (mime||'').includes('image'))     return '🖼️';
    if (['zip','rar','7z'].includes(ext))                                                           return '🗜️';
    return '📎';
  };

  const _fmtB = (bytes) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024*1024) return `${(bytes/1024).toFixed(1)} KB`;
    return `${(bytes/1024/1024).toFixed(1)} MB`;
  };

  const listaHTML = _consultaArchivosStaged.map((f, i) => `
    <div class="mtm-archivo">
      <span class="mtm-archivo-icono">${_icon(f.type, f.name)}</span>
      <div class="mtm-archivo-info">
        <div class="mtm-archivo-nombre">${f.name}</div>
        <div class="mtm-archivo-meta">${_fmtB(f.size)} · Pendiente de guardar</div>
      </div>
      <div class="mtm-archivo-btns">
        <button class="mtm-archivo-del" onclick="_consultaRemoveStaged(${i})">×</button>
      </div>
    </div>`).join('');

  container.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:8px">
      ${_consultaArchivosStaged.length > 0 ? listaHTML : '<div style="font-size:calc(12px*var(--fs,1));color:var(--text3)">Sin archivos.</div>'}
    </div>
    <button type="button" class="btn-sm" onclick="_abrirSelectorArchivoConsulta()">+ Adjuntar archivo</button>`;
}

function _abrirSelectorArchivoConsulta() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.pdf,.xlsx,.xls,.docx,.doc,.pptx,.ppt,.png,.jpg,.jpeg,.gif,.csv,.txt,.zip';
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    _consultaArchivosStaged.push(file);
    _renderConsultaArchivos();
  };
  input.click();
}

function _consultaRemoveStaged(idx) {
  _consultaArchivosStaged.splice(idx, 1);
  _renderConsultaArchivos();
}


// ────────── Varios clientes: un mismo trabajo, tiempo dividido ──────────
// El asesor carga UNA vez el trabajo y el tiempo total; se crea una consulta por cliente con
// el tiempo repartido en partes iguales (redondeado al minuto). A él le suma el total completo.
let _variosSel = new Set();

function variosActivo() { const c = document.getElementById('r-varios-on'); return !!(c && c.checked); }
function variosLista()  { return Array.from(_variosSel); }

function variosToggle(on) {
  const panel = document.getElementById('r-varios-panel');
  const grp   = document.getElementById('r-grp-cliente');
  if (panel) panel.style.display = on ? 'block' : 'none';
  if (grp)   grp.style.display   = on ? 'none' : '';
  if (on) { variosRender(); const s = document.getElementById('r-varios-search'); if (s) s.focus(); }
  variosResumen();
}

function variosRender() {
  const cont = document.getElementById('r-varios-lista');
  if (!cont) return;
  const q = ((document.getElementById('r-varios-search') || {}).value || '').trim().toLowerCase();
  const nombres = (typeof clientes !== 'undefined' ? clientes : []).map(c => c.nombre).sort((a, b) => a.localeCompare(b, 'es'));
  const lista = q ? nombres.filter(n => n.toLowerCase().includes(q)) : nombres;
  cont.innerHTML = lista.length ? lista.map(n => `
    <label class="rv-it${_variosSel.has(n) ? ' on' : ''}">
      <input type="checkbox" ${_variosSel.has(n) ? 'checked' : ''} data-n="${escapeHtmlConsulta(n)}" onchange="variosMarcar(this)">
      <span>${escapeHtmlConsulta(n)}</span>
    </label>`).join('') : '<div class="rv-vacio">Sin resultados</div>';
}

function variosMarcar(el) {
  const n = el.dataset.n;
  if (el.checked) _variosSel.add(n); else _variosSel.delete(n);
  el.closest('.rv-it').classList.toggle('on', el.checked);
  variosResumen();
}

function variosQuitar(n) { _variosSel.delete(n); variosRender(); variosResumen(); }

function variosResumen() {
  const res = document.getElementById('r-varios-resumen');
  if (!res) return;
  const chips = document.getElementById('r-varios-chips');
  if (chips) chips.innerHTML = Array.from(_variosSel).map(n =>
    `<span class="rv-chip">${escapeHtmlConsulta(n)}<button type="button" onclick="variosQuitar(this.dataset.n)" data-n="${escapeHtmlConsulta(n)}" aria-label="Quitar">×</button></span>`).join('');
  if (!variosActivo()) { res.textContent = ''; return; }
  const n = _variosSel.size;
  const v = parseFloat((document.getElementById('r-tiempo') || {}).value);
  if (n < 2) { res.textContent = n === 0 ? 'Elegí los clientes a los que se lo hiciste.' : 'Elegí al menos un cliente más.'; return; }
  if (!v || isNaN(v) || v <= 0 || typeof hhmmAMinutos !== 'function') { res.textContent = n + ' clientes elegidos. Cargá el tiempo total para ver cuánto va a cada uno.'; return; }
  const total = hhmmAMinutos(v), porCli = Math.max(1, Math.round(total / n));
  res.innerHTML = `<b>${n} clientes</b> · total ${fmtMinutos(total)} → <b>${fmtMinutos(porCli)}</b> a cada cliente. Tus horas suman el total.`;
}

function variosReset() {
  _variosSel = new Set();
  const c = document.getElementById('r-varios-on'); if (c) c.checked = false;
  const s = document.getElementById('r-varios-search'); if (s) s.value = '';
  variosToggle(false);
}
