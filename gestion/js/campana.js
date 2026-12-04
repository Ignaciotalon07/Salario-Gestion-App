// ════════════════════════════════════
// CAMPANITA DE NOVEDADES (Gestión equipo)
// Panel lateral derecho con el mismo diseño que la campanita del portal de clientes.
// Reúne los avisos que antes se listaban en el Panel general (los arma saludo.js y los
// manda acá con campanaActualizar). Cada persona marca las suyas como leídas: queda
// guardado por usuario en este navegador; si un aviso cambia (ej. de 4 a 5 pendientes
// vencidos) vuelve a figurar como nuevo. Alertas (sección del menú) no cambia.
// ════════════════════════════════════
let _campanaItems = [];

function _campanaClave() {
  const em = (typeof currentMember !== 'undefined' && currentMember && currentMember.email) ? currentMember.email : '_anon';
  return 'campana_leidos.' + em.toLowerCase();
}
function _campanaLeidos() {
  try { return JSON.parse(localStorage.getItem(_campanaClave()) || '{}'); } catch (e) { return {}; }
}
function _campanaGuardar(o) {
  try { localStorage.setItem(_campanaClave(), JSON.stringify(o)); } catch (e) { /* sin almacenamiento */ }
}
// Firma de un aviso: su acción + el texto sin etiquetas (si el texto cambia, vuelve a ser nuevo)
function _campanaFirma(t) {
  return String(t.accion || '') + '|' + String(t.msg || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

// Al marcar un aviso como leído se guarda también su contenido: algunos avisos desaparecen
// del Panel al abrirlos (ej. "no queda lugar en Implementación") y así igual quedan en "Ya leídas".
const _CAMPANA_TTL = 3 * 24 * 3600 * 1000;   // las leídas que ya no existen se conservan 3 días
function _campanaMarcar(leidos, i) {
  leidos[i.firma] = { t: Date.now(), item: { msg: i.msg, icon: i.icon, color: i.color, cta: i.cta, accion: i.accion, hace: i.hace } };
}

// La llama saludo.js cada vez que recalcula los avisos
function campanaActualizar(tiles) {
  const actuales = (tiles || []).map(t => ({ ...t, firma: _campanaFirma(t) }));
  const leidos = _campanaLeidos(), vigentes = new Set(actuales.map(i => i.firma));
  const ahora = Date.now(), fantasmas = [];
  let cambio = false;
  Object.keys(leidos).forEach(k => {
    if (vigentes.has(k)) return;
    const v = leidos[k];
    const t = (v && typeof v === 'object') ? v.t : v;
    const it = (v && typeof v === 'object') ? v.item : null;
    // Ya no existe como aviso: si tenemos su contenido y es reciente, queda en "Ya leídas"; si no, se descarta
    if (it && ahora - t < _CAMPANA_TTL) fantasmas.push({ ...it, firma: k, fantasma: true });
    else { delete leidos[k]; cambio = true; }
  });
  if (cambio) _campanaGuardar(leidos);
  _campanaItems = actuales.concat(fantasmas);
  campanaRender();
}

function campanaRender() {
  const bell = _gbellEl(), lista = document.getElementById('gnotis-lista');
  if (!bell || !lista) return;
  const leidos = _campanaLeidos();
  const esNuevo = i => !leidos[i.firma];
  const nuevos = _campanaItems.filter(esNuevo), vistos = _campanaItems.filter(i => !esNuevo(i));
  const n = bell.querySelector('#gbell-n');
  n.textContent = nuevos.length; n.hidden = nuevos.length === 0;
  document.getElementById('gnotis-sub').textContent = _campanaItems.length
    ? (nuevos.length ? nuevos.length + ' sin leer' : 'Todo al día') : '';
  const item = (i, idx) => `
    <div class="gn-it${esNuevo(i) ? ' nuevo' : ''}" data-gn="${idx}" tabindex="0" style="--gn-c:${i.color || '#f97316'}">
      <span class="gn-ic">${i.icon || '🔔'}</span>
      <div class="gn-tx"><p>${i.msg}</p>${i.hace ? `<small>🕒 ${typeof _saludoHaceTiempo === 'function' ? _saludoHaceTiempo(i.hace) : ''}</small>` : ''}${i.cta ? `<em>${i.cta}</em>` : ''}</div>
    </div>`;
  lista.innerHTML = _campanaItems.length
    ? (nuevos.length ? '<div class="gn-g">Nuevas</div>' + nuevos.map(i => item(i, _campanaItems.indexOf(i))).join('') : '')
      + (vistos.length ? '<div class="gn-g">Ya leídas</div>' + vistos.map(i => item(i, _campanaItems.indexOf(i))).join('') : '')
    : `<div class="gn-vacio"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 10-12 0c0 7-3 8-3 8h18s-3-1-3-8M13.7 20a2 2 0 01-3.4 0"/></svg></span><b>Estás al día</b><p>Cuando haya novedades (pendientes, tareas vencidas, avisos del portal, etc.) las vas a ver acá.</p></div>`;
}

function campanaAbrir() { document.getElementById('gnotis').classList.add('on'); }
function campanaCerrar() { document.getElementById('gnotis').classList.remove('on'); }
function campanaMarcarTodas() {
  const leidos = _campanaLeidos(); _campanaItems.forEach(i => { if (!leidos[i.firma]) _campanaMarcar(leidos, i); });
  _campanaGuardar(leidos); campanaRender();
}

document.addEventListener('click', ev => {
  if (ev.target.closest('#gbell')) { ev.stopPropagation(); const p = document.getElementById('gnotis'); p.classList.toggle('on'); return; }
  if (ev.target.closest('#gnotis-x') || ev.target.id === 'gnotis-fondo') { campanaCerrar(); return; }
  if (ev.target.closest('#gnotis-leer')) { campanaMarcarTodas(); return; }
  const it = ev.target.closest('.gn-it[data-gn]');
  if (it) {
    const i = _campanaItems[+it.dataset.gn]; if (!i) return;
    const leidos = _campanaLeidos(); if (!leidos[i.firma]) _campanaMarcar(leidos, i); _campanaGuardar(leidos);
    campanaCerrar(); campanaRender();
    try { if (i.accion) new Function(i.accion)(); } catch (e) { console.warn('No se pudo abrir el aviso', e); }
  }
});
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') campanaCerrar();
  if (ev.key === 'Enter' && ev.target.classList && ev.target.classList.contains('gn-it')) ev.target.click();
});

// ── Ubicación: la campanita vive solo en el Panel general (en las otras secciones no aparece) ──
// En desktop va en la tarjeta "Tu día"; en mobile, en el encabezado del Panel general.
const _gbellRef = document.getElementById('gbell');          // se guarda la referencia: si algo se redibuja, no se pierde
const _gbellEl = () => _gbellRef || document.getElementById('gbell');
let _gbellRaf = 0;
function campanaColocar() {
  const bell = _gbellEl(); if (!bell) return;
  const dash = document.getElementById('dashboard'); if (!dash) return;
  const escritorio = window.matchMedia('(min-width:901px)').matches;
  // Con el rediseño (clase "rd" en <html>) la campanita va en el encabezado del Panel general, al lado del usuario
  const rd = document.documentElement.classList.contains('rd');
  const destino = rd ? document.getElementById('rd-header-acc')
    : (escritorio ? document.getElementById('hero-dia-acciones') : dash.querySelector('.panel-header-right'));
  bell.classList.remove('gbell--fijo');
  if (destino && bell.parentElement !== destino) {
    if (rd) destino.insertBefore(bell, destino.firstChild);   // antes de las iniciales del usuario
    else destino.appendChild(bell);   // siempre al final (a la derecha), después de los botones
  }
}
function _campanaProgramar() { cancelAnimationFrame(_gbellRaf); _gbellRaf = requestAnimationFrame(campanaColocar); }
window.addEventListener('app-ready', campanaColocar);

// Si se cambia el tamaño de la ventana (desktop <-> mobile), la campanita se recoloca
window.matchMedia('(min-width:901px)').addEventListener('change', campanaColocar);
