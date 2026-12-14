// ════════════════════════════════════
// CAMPAÑAS (migración 103)
// Actualizaciones o cambios masivos que hay que hacerle a TODOS los clientes.
// Una campaña = título + descripción + archivos del Repositorio + lista de clientes
// con su estado (pendiente / hecho / no aplica / con problema).
// ════════════════════════════════════

let campanas = [];            // filas de `campanas`
let campClientes = {};        // { campana_id: [fila campana_clientes] }
let campArchivos = {};        // { campana_id: [fila campana_archivos] }
let _campAbierta = null;      // id de la campaña abierta (detalle)
let _campTab = 'activa';      // pestaña de la lista: activa | pausada | finalizada
let _campFiltros = { q: '', estado: '', area: '', asesor: '' };
let _campNotaAbierta = null;  // id de la fila (campana_clientes) con la nota en edición

const CAMP_PRIO = {
  muy_urgente: { label: 'Muy urgente', cls: 'muy', orden: 0 },
  prioritario: { label: 'Prioritario', cls: 'pri', orden: 1 },
  normal:      { label: 'Normal',      cls: 'nor', orden: 2 },
};
const CAMP_EST = {
  pendiente: 'Pendiente', hecho: 'Hecho', no_aplica: 'No aplica', problema: 'Con problema',
};
const CAMP_CICLO = ['pendiente', 'hecho', 'no_aplica', 'problema'];

function _campEsc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ────────── Carga + realtime ──────────

window.addEventListener('app-ready', () => { initCampanas(); });

async function initCampanas() {
  try {
    const [cs, cc, ca] = await Promise.all([
      dbList('campanas'), dbList('campana_clientes'), dbList('campana_archivos'),
    ]);
    campanas = cs || [];
    campClientes = {}; campArchivos = {};
    (cc || []).forEach(r => { (campClientes[r.campana_id] ||= []).push(r); });
    (ca || []).forEach(r => { (campArchivos[r.campana_id] ||= []).push(r); });
  } catch (e) {
    // La migración 103 todavía no se corrió: la sección queda vacía sin romper nada.
    console.warn('Campañas: no se pudieron cargar (¿falta la migración 103?)', e);
  }
  _campSuscribir();
  _campRefrescar();
}

function _campSuscribir() {
  sb().channel('campanas-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'campanas' }, (p) => {
      const { eventType, new: n, old: o } = p;
      if (eventType === 'INSERT') {
        if (!campanas.find(c => c.id === n.id)) {
          campanas.unshift(n);
          // Aviso a los demás: suena si la creó otra persona
          const mia = currentMember && n.creado_por === currentMember.email;
          if (!mia && typeof avisoSonido === 'function') avisoSonido('mensaje');
        }
      } else if (eventType === 'UPDATE') {
        const i = campanas.findIndex(c => c.id === n.id);
        if (i !== -1) campanas[i] = n; else campanas.unshift(n);
      } else if (eventType === 'DELETE') {
        campanas = campanas.filter(c => c.id !== o.id);
        delete campClientes[o.id]; delete campArchivos[o.id];
        if (_campAbierta === o.id) _campAbierta = null;
      }
      _campRefrescar();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'campana_clientes' }, (p) => {
      const { eventType, new: n, old: o } = p;
      if (eventType === 'DELETE') {
        for (const k in campClientes) campClientes[k] = campClientes[k].filter(r => r.id !== o.id);
      } else {
        const lista = (campClientes[n.campana_id] ||= []);
        const i = lista.findIndex(r => r.cliente_id === n.cliente_id);   // por cliente: la fila optimista aún puede no tener id
        if (i !== -1) Object.assign(lista[i], n); else lista.push(n);
      }
      _campRefrescar();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'campana_archivos' }, (p) => {
      const { eventType, new: n, old: o } = p;
      if (eventType === 'DELETE') {
        for (const k in campArchivos) campArchivos[k] = campArchivos[k].filter(r => r.id !== o.id);
      } else {
        const lista = (campArchivos[n.campana_id] ||= []);
        if (!lista.find(r => r.id === n.id)) lista.push(n);
      }
      _campRefrescar();
    })
    .subscribe();
}

async function _campRecargarClientes(campanaId) {
  try {
    const { data } = await sb().from('campana_clientes').select('*').eq('campana_id', campanaId).limit(5000);
    if (data) { campClientes[campanaId] = data; _campRefrescar(); }
  } catch (e) { /* se completa por realtime */ }
}

// Redibuja lo que esté a la vista (lista o detalle) + el Panel general
let _campTimer = null;
function _campRefrescar() {
  // Junta ráfagas de eventos de realtime en un solo redibujado
  clearTimeout(_campTimer);
  _campTimer = setTimeout(_campRefrescarYa, 250);
}
function _campRefrescarYa() {
  const pag = document.getElementById('campanas');
  if (pag && pag.classList.contains('active')) renderCampanas();
  if (typeof renderSaludoPanel === 'function') renderSaludoPanel();
}

// ────────── Cálculos ──────────

// Avance de una campaña. Completo = hecho o no aplica.
function campProgreso(id) {
  // Sin fila para un cliente = pendiente (las filas se crean solo al marcar)
  const todos = (typeof clientes !== 'undefined' ? clientes : []);
  const ids = new Set(todos.map(c => c.id));
  const c = { total: todos.length, hecho: 0, pendiente: 0, no_aplica: 0, problema: 0 };
  (campClientes[id] || []).forEach(r => {
    if (!ids.has(r.cliente_id)) return;
    if (r.estado === 'hecho') c.hecho++;
    else if (r.estado === 'no_aplica') c.no_aplica++;
    else if (r.estado === 'problema') c.problema++;
  });
  c.pendiente = c.total - c.hecho - c.no_aplica - c.problema;
  c.completos = c.hecho + c.no_aplica;
  c.pct = c.total ? Math.round(c.completos * 100 / c.total) : 0;
  return c;
}

function _campFechaInfo(c) {
  if (!c.fecha_limite) return { txt: 'Sin fecha límite', cls: '' };
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const f = new Date(c.fecha_limite + 'T00:00:00');
  const d = Math.round((f - hoy) / 86400000);
  const fmt = f.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
  if (c.estado === 'finalizada') return { txt: `Vencía el ${fmt}`, cls: '' };
  if (d < 0) return { txt: `Vencida hace ${-d} día${d === -1 ? '' : 's'}`, cls: 'camp-warn' };
  if (d === 0) return { txt: 'Vence hoy', cls: 'camp-warn' };
  if (d <= 7) return { txt: `Vence en ${d} día${d === 1 ? '' : 's'}`, cls: 'camp-warn' };
  return { txt: `Vence el ${fmt}`, cls: '' };
}

function _campClienteNombre(id) {
  const c = (typeof clientes !== 'undefined' ? clientes : []).find(x => x.id === id);
  return c ? c.nombre : '(cliente eliminado)';
}

// ────────── Render ──────────

function renderCampanas() {
  const cont = document.getElementById('campanas-contenido');
  if (!cont) return;
  const camp = _campAbierta ? campanas.find(c => c.id === _campAbierta) : null;
  if (_campAbierta && !camp) _campAbierta = null;
  cont.innerHTML = camp ? _campDetalleHtml(camp) : _campListaHtml();
  // El botón "+ Nueva campaña" del header solo en la lista
  const btn = document.getElementById('campanas-btn-nueva');
  if (btn) btn.style.display = camp ? 'none' : '';
  if (camp) _campAdjustFoco();
}

function _campListaHtml() {
  const cuenta = { activa: 0, pausada: 0, finalizada: 0 };
  campanas.forEach(c => { cuenta[c.estado]++; });
  const tabs = [['activa', 'Activas'], ['pausada', 'Pausadas'], ['finalizada', 'Finalizadas']]
    .map(([k, l]) => `<button class="camp-tab${_campTab === k ? ' on' : ''}" onclick="campTab('${k}')">${l}${cuenta[k] ? ` <span class="camp-tab__n">${cuenta[k]}</span>` : ''}</button>`).join('');
  const lista = campanas
    .filter(c => c.estado === _campTab)
    .sort((a, b) => (CAMP_PRIO[a.prioridad].orden - CAMP_PRIO[b.prioridad].orden)
      || String(a.fecha_limite || '9999').localeCompare(String(b.fecha_limite || '9999'))
      || String(b.created_at).localeCompare(String(a.created_at)));
  const cards = lista.map(c => {
    const p = campProgreso(c.id), f = _campFechaInfo(c), pr = CAMP_PRIO[c.prioridad];
    return `<div class="camp-card" onclick="campAbrir('${c.id}')">
      <div class="camp-row"><span class="camp-chip camp-chip--${pr.cls}">${pr.label}</span><span class="camp-mut ${f.cls}">${f.txt}</span></div>
      <h3>${_campEsc(c.titulo)}</h3>
      <p>${_campEsc(c.descripcion || '')}</p>
      <div class="camp-bar${p.pct === 100 ? ' camp-bar--ok' : ''}"><i style="width:${p.pct}%"></i></div>
      <div class="camp-row camp-mut"><span>${p.completos} de ${p.total} clientes${p.problema ? ` · <span class="camp-warn">${p.problema} con problema</span>` : ''}</span><b>${p.pct}%</b></div>
    </div>`;
  }).join('');
  const vacio = { activa: 'No hay campañas activas. Creá una con “+ Nueva campaña”.', pausada: 'No hay campañas pausadas.', finalizada: 'Todavía no hay campañas finalizadas.' }[_campTab];
  return `<div class="camp-tabs">${tabs}</div>
    ${lista.length ? `<div class="camp-grid">${cards}</div>` : `<div class="camp-vacio">${vacio}</div>`}`;
}

function _campDetalleHtml(c) {
  const p = campProgreso(c.id), f = _campFechaInfo(c), pr = CAMP_PRIO[c.prioridad];
  const archivos = (campArchivos[c.id] || []).map(a => {
    const item = (typeof repoItems !== 'undefined' ? repoItems : []).find(i => i.id === a.repo_item_id);
    const n = item && typeof repoArchivos !== 'undefined' ? (repoArchivos[item.id] || []).length : 0;
    return `<div class="camp-file">
      <span class="camp-file__ico">📁</span><b>${_campEsc(item ? item.titulo : a.nombre)}</b>
      <span class="camp-mut">${item ? (n ? n + ' archivo' + (n === 1 ? '' : 's') + ' · ' : '') + 'Repositorio' : 'Ya no está en el Repositorio'}</span>
      ${item ? `<button class="camp-btn camp-btn--sec camp-btn--sm" onclick="campIrARepo('${item.id}')">Ver en Repositorio →</button>` : ''}
    </div>`;
  }).join('') || '<div class="camp-mut">Esta campaña no tiene material del Repositorio vinculado.</div>';

  // Filtros
  const q = _campFiltros.q.trim().toLowerCase();
  const areas = [...new Set((typeof clientes !== 'undefined' ? clientes : []).map(x => x.area).filter(Boolean))].sort();
  const asesores = [...new Set((typeof clientes !== 'undefined' ? clientes : []).map(x => x.asesor).filter(Boolean))].sort();
  const mapaFilas = new Map((campClientes[c.id] || []).map(r => [r.cliente_id, r]));
  const filas = (typeof clientes !== 'undefined' ? clientes : []).map(cl => {
    const r = mapaFilas.get(cl.id) || { id: null, cliente_id: cl.id, estado: 'pendiente', nota: null, hecho_por: null, hecho_at: null };
    return { r, cl, nombre: cl.nombre };
  }).filter(x =>
    (!q || x.nombre.toLowerCase().includes(q))
    && (!_campFiltros.estado || x.r.estado === _campFiltros.estado)
    && (!_campFiltros.area || (x.cl && x.cl.area === _campFiltros.area))
    && (!_campFiltros.asesor || (x.cl && x.cl.asesor === _campFiltros.asesor))
  ).sort((a, b) => {
    // pendientes y problemas primero, después alfabético
    const o = { problema: 0, pendiente: 1, hecho: 2, no_aplica: 3 };
    return (o[a.r.estado] - o[b.r.estado]) || a.nombre.localeCompare(b.nombre, 'es');
  });

  const tbody = filas.map(({ r, cl, nombre }) => {
    const marca = { hecho: '✓', no_aplica: '—', problema: '!', pendiente: '' }[r.estado];
    const quien = r.hecho_por ? `${_campEsc(r.hecho_por)}${r.hecho_at ? ' · ' + _campCuando(r.hecho_at) : ''}` : '—';
    const editando = _campNotaAbierta === r.cliente_id;
    return `<tr class="camp-fila">
      <td><div class="camp-chk camp-chk--${r.estado}" onclick="campTildar('${r.cliente_id}')" title="Tildar / destildar">${marca}</div></td>
      <td>${_campEsc(nombre)}</td>
      <td class="camp-mut">${_campEsc(cl && cl.area ? cl.area : '—')}</td>
      <td class="camp-mut">${_campEsc(cl && cl.asesor ? cl.asesor : '—')}</td>
      <td><span class="camp-est camp-est--${r.estado}" onclick="campCiclar('${r.cliente_id}')" title="Cambiar estado">${CAMP_EST[r.estado]}</span></td>
      <td class="camp-quien">${quien}</td>
      <td>${editando
        ? `<input class="camp-nota-in" id="camp-nota-${r.cliente_id}" value="${_campEsc(r.nota || '')}" maxlength="300" onkeydown="if(event.key==='Enter')campGuardarNota('${r.cliente_id}');if(event.key==='Escape')campNota(null)" onblur="campGuardarNota('${r.cliente_id}')">`
        : `<button class="camp-nota" onclick="campNota('${r.cliente_id}')">${r.nota ? '📝 ' + _campEsc(r.nota) : '+ Agregar nota'}</button>`}</td>
    </tr>`;
  }).join('');

  const acciones = c.estado === 'finalizada' ? '' : `
    ${c.estado === 'pausada'
      ? `<button class="camp-btn camp-btn--sec" onclick="campEstado('${c.id}','activa')">Reactivar</button>`
      : `<button class="camp-btn camp-btn--sec" onclick="campEstado('${c.id}','pausada')">Pausar</button>`}`;
  const puedeBorrar = currentMember && c.creado_por === currentMember.email;

  return `
  <button class="camp-back" onclick="campVolver()">← Volver a Campañas</button>
  <div class="camp-hd">
    <div class="camp-panel">
      <div class="camp-row" style="justify-content:flex-start;gap:10px;flex-wrap:wrap">
        <span class="camp-chip camp-chip--${pr.cls}">${pr.label}</span>
        <span class="camp-chip">${c.estado === 'activa' ? 'Activa' : c.estado === 'pausada' ? 'Pausada' : 'Finalizada'}</span>
        <span class="camp-mut ${f.cls}">${f.txt}</span>
      </div>
      <h2>${_campEsc(c.titulo)}</h2>
      <p class="camp-desc">${_campEsc(c.descripcion || 'Sin descripción.').replace(/\n/g, '<br>')}</p>
      <div class="camp-mut" style="margin-bottom:6px">Material en el Repositorio (descargá los archivos desde ahí)</div>
      ${archivos}
      <div class="camp-mut" style="margin-top:14px">Creada por ${_campEsc(c.creado_por_nombre || 'el equipo')} · ${_campCuando(c.created_at)}</div>
      <div class="camp-row" style="justify-content:flex-start;gap:10px;margin-top:14px">
        ${acciones}
        ${puedeBorrar ? `<button class="camp-btn camp-btn--sec" onclick="campEliminar('${c.id}')">Eliminar campaña</button>` : ''}
      </div>
    </div>
    <div class="camp-panel">
      <div class="camp-mut">Avance</div>
      <div class="camp-pct">${p.pct}%</div>
      <div class="camp-bar${p.pct === 100 ? ' camp-bar--ok' : ''}"><i style="width:${p.pct}%"></i></div>
      <div class="camp-mut">${p.completos} de ${p.total} clientes</div>
      <div class="camp-stats">
        <div><b>${p.hecho}</b><span>Hechos</span></div>
        <div><b>${p.pendiente}</b><span>Pendientes</span></div>
        <div><b>${p.no_aplica}</b><span>No aplica</span></div>
        <div><b class="${p.problema ? 'camp-warn' : ''}">${p.problema}</b><span>Con problema</span></div>
      </div>
      <div class="camp-mut" style="margin-top:14px">● En vivo: ves los tildes del equipo al instante</div>
    </div>
  </div>

  <div class="camp-panel">
    <div class="camp-tools">
      <input class="camp-in" id="camp-q" placeholder="Buscar cliente..." value="${_campEsc(_campFiltros.q)}" oninput="campFiltro('q', this.value)">
      <select class="camp-in" onchange="campFiltro('estado', this.value)">
        <option value="">Todos los estados</option>
        ${CAMP_CICLO.map(e => `<option value="${e}"${_campFiltros.estado === e ? ' selected' : ''}>${CAMP_EST[e]}</option>`).join('')}
      </select>
      <select class="camp-in" onchange="campFiltro('area', this.value)">
        <option value="">Todas las áreas</option>
        ${areas.map(a => `<option value="${_campEsc(a)}"${_campFiltros.area === a ? ' selected' : ''}>${_campEsc(a)}</option>`).join('')}
      </select>
      <select class="camp-in" onchange="campFiltro('asesor', this.value)">
        <option value="">Todos los asesores</option>
        ${asesores.map(a => `<option value="${_campEsc(a)}"${_campFiltros.asesor === a ? ' selected' : ''}>${_campEsc(a)}</option>`).join('')}
      </select>
      <span class="camp-mut" style="margin-left:auto">Tocá el cuadradito para tildar · tocá el estado para cambiarlo</span>
    </div>
    <table class="camp-tabla">
      <thead><tr><th style="width:44px"></th><th>Cliente</th><th>Área</th><th>Asesor</th><th>Estado</th><th>Hecho por</th><th>Nota</th></tr></thead>
      <tbody>${tbody || '<tr><td colspan="7" class="camp-vacio">No hay clientes con esos filtros.</td></tr>'}</tbody>
    </table>
    <div class="camp-mut" style="padding:12px 4px 0">Mostrando ${filas.length} de ${p.total} clientes</div>
  </div>`;
}

function _campMb(b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }

function _campCuando(iso) {
  const d = new Date(iso), ahora = new Date();
  const hh = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === ahora.toDateString()) return `hoy ${hh}`;
  const ayer = new Date(ahora); ayer.setDate(ayer.getDate() - 1);
  if (d.toDateString() === ayer.toDateString()) return `ayer ${hh}`;
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
}

// Mantiene el foco en el buscador mientras se escribe (el render recrea el input)
function _campAdjustFoco() {
  if (window._campFoco) {
    const el = document.getElementById('camp-q');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    window._campFoco = false;
  }
  if (_campNotaAbierta) {
    const el = document.getElementById('camp-nota-' + _campNotaAbierta);
    if (el && document.activeElement !== el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  }
}

// ────────── Acciones de navegación ──────────

function campTab(k) { _campTab = k; renderCampanas(); }
function campAbrir(id) {
  _campAbierta = id; _campFiltros = { q: '', estado: '', area: '', asesor: '' }; _campNotaAbierta = null;
  renderCampanas(); window.scrollTo(0, 0);
}
function campVolver() { _campAbierta = null; _campNotaAbierta = null; renderCampanas(); }
function campFiltro(k, v) { _campFiltros[k] = v; window._campFoco = (k === 'q'); renderCampanas(); }

// Entrar a la sección da por vistos los avisos de campañas nuevas
function campMarcarVistas() {
  campanas.forEach(c => { if (typeof ausAvisoMarcarVisto === 'function') ausAvisoMarcarVisto('camp:' + c.id); });
  if (typeof renderSaludoPanel === 'function') renderSaludoPanel();
}

// Para goTo() del nav y para el aviso del Panel general
function abrirSeccionCampanas(id) {
  const btn = document.getElementById('nav-campanas');
  goTo(btn, 'campanas');
  if (id) campAbrir(id);
}

// ────────── Cambios de estado por cliente ──────────

// Fila (campana_clientes) de un cliente en la campaña abierta; null si todavía no se marcó
function _campFila(clienteId) {
  return (campClientes[_campAbierta] || []).find(r => r.cliente_id === clienteId) || null;
}

// Guarda un cambio: crea la fila la primera vez (upsert) y la actualiza después
async function _campGuardarFila(clienteId, cambios) {
  const cid = _campAbierta;
  const lista = (campClientes[cid] ||= []);
  const previa = _campFila(clienteId);
  const copia = previa ? { ...previa } : null;
  // Actualización optimista para que se sienta instantáneo
  const fila = previa || { id: null, campana_id: cid, cliente_id: clienteId, estado: 'pendiente', nota: null, hecho_por: null, hecho_at: null };
  Object.assign(fila, cambios);
  if (!previa) lista.push(fila);
  renderCampanas();
  try {
    const { data, error } = await sb().from('campana_clientes')
      .upsert({ campana_id: cid, cliente_id: clienteId, ...cambios }, { onConflict: 'campana_id,cliente_id' })
      .select().single();
    if (error) throw error;
    Object.assign(fila, data);
  } catch (e) {
    if (copia) Object.assign(fila, copia); else campClientes[cid] = lista.filter(r => r !== fila);
    renderCampanas();
    toastError('No se pudo guardar el cambio. Probá de nuevo.');
  }
}

function _campSetEstado(clienteId, estado) {
  const cambios = estado === 'pendiente'
    ? { estado, hecho_por: null, hecho_at: null }
    : { estado, hecho_por: currentMember ? currentMember.nombre : null, hecho_at: new Date().toISOString() };
  return _campGuardarFila(clienteId, cambios);
}

function campTildar(clienteId) {
  const f = _campFila(clienteId);
  _campSetEstado(clienteId, f && f.estado === 'hecho' ? 'pendiente' : 'hecho');
}

function campCiclar(clienteId) {
  const f = _campFila(clienteId);
  const act = f ? f.estado : 'pendiente';
  _campSetEstado(clienteId, CAMP_CICLO[(CAMP_CICLO.indexOf(act) + 1) % CAMP_CICLO.length]);
}

function campNota(clienteId) { _campNotaAbierta = clienteId; renderCampanas(); }

async function campGuardarNota(clienteId) {
  if (_campNotaAbierta !== clienteId) return;
  const el = document.getElementById('camp-nota-' + clienteId);
  _campNotaAbierta = null;
  if (!el) { renderCampanas(); return; }
  const nota = el.value.trim() || null;
  const f = _campFila(clienteId);
  if ((f ? f.nota : null) !== nota) await _campGuardarFila(clienteId, { nota });
  else renderCampanas();
}

// ────────── Acciones de la campaña ──────────

async function campEstado(id, estado) {
  try {
    await dbUpdate('campanas', id, { estado });
    const c = campanas.find(x => x.id === id); if (c) c.estado = estado;
    renderCampanas();
    toast(estado === 'pausada' ? 'Campaña pausada' : 'Campaña reactivada');
  } catch (e) { toastError('No se pudo cambiar el estado.'); }
}

async function campEliminar(id) {
  const c = campanas.find(x => x.id === id);
  if (!c || !confirm(`¿Eliminar la campaña “${c.titulo}”?\n\nSe pierde el registro de qué clientes se hicieron. No se puede deshacer.`)) return;
  try {
    await dbDelete('campanas', id);
    campanas = campanas.filter(x => x.id !== id);
    delete campClientes[id]; delete campArchivos[id];
    _campAbierta = null; renderCampanas(); toast('Campaña eliminada');
  } catch (e) { toastError('No se pudo eliminar.'); }
}

// Lleva al Repositorio, hasta el item, y lo hace parpadear para encontrarlo rápido
function campIrARepo(itemId) {
  if (typeof repoFiltro !== 'undefined')   repoFiltro = '';
  if (typeof repoBusqueda !== 'undefined') repoBusqueda = '';
  if (typeof repoAutor !== 'undefined')    repoAutor = '';
  const buscador = document.getElementById('repo-search');
  if (buscador) buscador.value = '';
  goTo(document.querySelector('.nav-item[onclick*="\'repositorio\'"]'), 'repositorio');
  if (typeof renderRepoAll === 'function') renderRepoAll();
  setTimeout(() => {
    const el = document.getElementById('repo-card-' + itemId);
    if (!el) { toast('No se encontró ese item en el Repositorio.'); return; }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('repo-card--parpadeo'); void el.offsetWidth;
    el.classList.add('repo-card--parpadeo');
    setTimeout(() => el.classList.remove('repo-card--parpadeo'), 3600);
  }, 200);
}

// ────────── Formulario "Nueva campaña" ──────────

function campAbrirForm() {
  const ov = document.getElementById('camp-form-overlay');
  if (!ov) return;
  document.getElementById('camp-f-titulo').value = '';
  document.getElementById('camp-f-desc').value = '';
  document.getElementById('camp-f-prio').value = 'normal';
  document.getElementById('camp-f-fecha').value = '';
  document.getElementById('camp-f-error').style.display = 'none';
  const bq = document.getElementById('camp-f-buscar'); if (bq) bq.value = '';
  _campRenderArchivosRepo();
  if (ov.parentElement !== document.body) document.body.appendChild(ov);  // evita que un ancestro rompa el fixed
  ov.classList.add('kb-modal--open');
  setTimeout(() => document.getElementById('camp-f-titulo').focus(), 50);
}

function campCerrarForm() {
  const ov = document.getElementById('camp-form-overlay');
  if (ov) ov.classList.remove('kb-modal--open');
}

// Lista de items del Repositorio (por título) para tildar
function _campRenderArchivosRepo() {
  const cont = document.getElementById('camp-f-archivos');
  if (!cont) return;
  const items = (typeof repoItems !== 'undefined' ? repoItems : []).slice()
    .sort((a, b) => String(a.titulo || '').localeCompare(String(b.titulo || ''), 'es'));
  if (!items.length) { cont.innerHTML = '<div class="camp-mut">No hay items en el Repositorio todavía.</div>'; return; }
  cont.innerHTML = items.map(i => {
    const n = (typeof repoArchivos !== 'undefined' ? repoArchivos[i.id] || [] : []).length;
    return `<label class="camp-pick__f" data-t="${_campEsc((i.titulo || '').toLowerCase())}">
      <input type="checkbox" value="${i.id}"><span>${_campEsc(i.titulo || 'Sin título')}</span>
      <em>${n ? n + ' archivo' + (n === 1 ? '' : 's') : 'link / sin archivos'}</em></label>`;
  }).join('');
}

// Buscador por título: oculta lo que no coincide (los tildes ya hechos se mantienen)
function campFiltrarArchivos(texto) {
  const q = (texto || '').trim().toLowerCase();
  const cont = document.getElementById('camp-f-archivos');
  if (!cont) return;
  let hay = false;
  cont.querySelectorAll('.camp-pick__f').forEach(l => {
    const ok = !q || (l.dataset.t || '').includes(q);
    l.style.display = ok ? '' : 'none';
    if (ok) hay = true;
  });
  let msg = cont.querySelector('.camp-pick__vacio');
  if (!hay && q) {
    if (!msg) { msg = document.createElement('div'); msg.className = 'camp-mut camp-pick__vacio'; cont.appendChild(msg); }
    msg.textContent = 'No hay items con ese título.';
  } else if (msg) msg.remove();
}

async function campGuardarForm() {
  const titulo = document.getElementById('camp-f-titulo').value.trim();
  const err = document.getElementById('camp-f-error');
  if (!titulo) { err.textContent = 'Poné un título para la campaña.'; err.style.display = 'block'; return; }
  if (!document.querySelector('#camp-f-archivos input:checked')) {
    err.textContent = 'Elegí al menos un título del Repositorio: ahí están los archivos de la campaña.';
    err.style.display = 'block'; return;
  }
  err.style.display = 'none';
  const btn = document.getElementById('camp-f-submit');
  btn.disabled = true;
  try {
    const nueva = await dbInsert('campanas', {
      titulo,
      descripcion: document.getElementById('camp-f-desc').value.trim() || null,
      prioridad: document.getElementById('camp-f-prio').value,
      fecha_limite: document.getElementById('camp-f-fecha').value || null,
      creado_por: currentMember ? currentMember.email : null,
      creado_por_nombre: currentMember ? currentMember.nombre : null,
    });
    const row = Array.isArray(nueva) ? nueva[0] : nueva;
    if (!campanas.find(c => c.id === row.id)) campanas.unshift(row);

    // Items elegidos del Repositorio (se guarda el título; los archivos se bajan desde el Repositorio)
    const marcados = [...document.querySelectorAll('#camp-f-archivos input:checked')].map(i => i.value);
    for (const iid of marcados) {
      const it = (typeof repoItems !== 'undefined' ? repoItems : []).find(x => x.id === iid);
      if (!it) continue;
      const ins = await dbInsert('campana_archivos', {
        campana_id: row.id, repo_item_id: iid, nombre: it.titulo || 'Item del Repositorio', storage_path: '',
      });
      (campArchivos[row.id] ||= []).push(Array.isArray(ins) ? ins[0] : ins);
    }
    campCerrarForm();
    _campTab = 'activa';
    campAbrir(row.id);
    toast('Campaña creada. Se avisó al equipo.');
  } catch (e) {
    console.error(e);
    err.textContent = 'No se pudo crear la campaña. ¿Corriste la migración 103 en Supabase?';
    err.style.display = 'block';
  } finally { btn.disabled = false; }
}

// ────────── Avisos del Panel general ──────────
// Campañas activas creadas por OTRA persona en los últimos 3 días y todavía no vistas.
function campAvisosPanel() {
  const yo = currentMember ? currentMember.email : null;
  const limite = Date.now() - 3 * 86400000;
  return campanas.filter(c =>
    c.estado === 'activa' && c.creado_por !== yo
    && new Date(c.created_at).getTime() > limite
    && !(typeof ausAvisoVisto === 'function' && ausAvisoVisto('camp:' + c.id)));
}
