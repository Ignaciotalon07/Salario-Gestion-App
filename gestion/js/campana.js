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
// Los NÚMEROS del texto no cuentan: "Hay 145 soluciones para revisar" y "Hay 141 soluciones para revisar" son el
// mismo aviso (si no, cada vez que cambia el número volvería a aparecer como una novedad nueva).
function _campanaNorm(texto) {
  return String(texto || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().replace(/\d+/g, '#');
}
function _campanaFirma(t) {
  return String(t.accion || '') + '|' + _campanaNorm(t.msg);
}
// Pasa una firma vieja (con números en el texto) a la forma actual. La acción (que puede llevar ids) no se toca.
function _campanaCanon(firma) {
  const i = String(firma).indexOf('|');
  if (i < 0) return firma;
  return firma.slice(0, i + 1) + String(firma).slice(i + 1).replace(/\d+/g, '#');
}
// Unifica las claves guardadas antes de este cambio: las repetidas se juntan en una sola (la más reciente)
function _campanaMigrarClaves(obj, valorT) {
  let cambio = false;
  Object.keys(obj).forEach(k => {
    const c = _campanaCanon(k);
    if (c === k) return;
    const nuevo = obj[k];
    if (!obj[c] || valorT(nuevo) > valorT(obj[c])) obj[c] = nuevo;
    delete obj[k]; cambio = true;
  });
  return cambio;
}

// Al marcar un aviso como leído se guarda también su contenido: algunos avisos desaparecen
// del Panel al abrirlos (ej. "no queda lugar en Implementación") y así igual quedan en "Ya leídas".
const _CAMPANA_TTL = 30 * 24 * 3600 * 1000;  // las leídas que ya no existen se conservan 30 días (hasta que las borres)
const _CAMPANA_MAX_LEIDAS = 60;               // tope de "Ya leídas" que se conservan

// Novedades que la persona borró: no vuelven a aparecer (mientras el aviso sea el mismo)
function _campanaClaveBorrados() { return _campanaClave().replace('campana_leidos.', 'campana_borrados.'); }
function _campanaBorrados() {
  try { return JSON.parse(localStorage.getItem(_campanaClaveBorrados()) || '{}'); } catch (e) { return {}; }
}
function _campanaGuardarBorrados(o) {
  try { localStorage.setItem(_campanaClaveBorrados(), JSON.stringify(o)); } catch (e) { /* sin almacenamiento */ }
}
function _campanaMarcar(leidos, i) {
  leidos[i.firma] = { t: Date.now(), item: { msg: i.msg, icon: i.icon, color: i.color, cta: i.cta, accion: i.accion, hace: i.hace } };
}

// La llama saludo.js cada vez que recalcula los avisos
let _campanaConocidas = null;   // firmas ya vistas por esta pestaña (para saber cuándo llega una NUEVA)

function campanaActualizar(tiles) {
  const borrados = _campanaBorrados();
  const leidos = _campanaLeidos();
  // Avisos guardados con el formato anterior (con números en el texto): se unifican una sola vez
  const tv = v => (v && typeof v === 'object') ? (v.t || 0) : (v || 0);
  let cambio = _campanaMigrarClaves(leidos, tv);
  if (_campanaMigrarClaves(borrados, v => v || 0)) _campanaGuardarBorrados(borrados);
  const actuales = (tiles || []).map(t => ({ ...t, firma: _campanaFirma(t) })).filter(i => !borrados[i.firma]);
  const vigentes = new Set(actuales.map(i => i.firma));
  const ahora = Date.now(), fantasmas = [];
  Object.keys(leidos).forEach(k => {
    if (vigentes.has(k)) return;
    const v = leidos[k];
    const t = (v && typeof v === 'object') ? v.t : v;
    const it = (v && typeof v === 'object') ? v.item : null;
    // Ya no existe como aviso: si tenemos su contenido y es reciente, queda en "Ya leídas" hasta que la borres
    if (it && ahora - t < _CAMPANA_TTL && !borrados[k]) fantasmas.push({ ...it, firma: k, fantasma: true, _t: t });
    else if (!(it && ahora - t < _CAMPANA_TTL)) { delete leidos[k]; cambio = true; }
  });
  // Tope de leídas conservadas: se descartan las más viejas
  if (fantasmas.length > _CAMPANA_MAX_LEIDAS) {
    fantasmas.sort((x, y) => y._t - x._t);
    fantasmas.splice(_CAMPANA_MAX_LEIDAS).forEach(f => { delete leidos[f.firma]; cambio = true; });
  }
  if (cambio) _campanaGuardar(leidos);
  // Borrados viejos se limpian
  let cb = false;
  Object.keys(borrados).forEach(k => { if (ahora - borrados[k] > _CAMPANA_TTL) { delete borrados[k]; cb = true; } });
  if (cb) _campanaGuardarBorrados(borrados);

  // ¿Llegó algo nuevo sin leer? → suena y la campanita se mueve (la primera vez solo se toma nota de lo que ya había)
  const nuevasLlegadas = actuales.filter(i => !leidos[i.firma] && _campanaConocidas && !_campanaConocidas.has(i.firma));
  if (!_campanaConocidas) _campanaConocidas = new Set();
  actuales.forEach(i => _campanaConocidas.add(i.firma));
  _campanaItems = actuales.concat(fantasmas);
  campanaRender();
  if (nuevasLlegadas.length) _campanaAvisarLlegada(nuevasLlegadas);
}

// Sonido + movimiento de la campanita. Si otro aviso ya sonó hace un instante no se repite el sonido.
function _campanaAvisarLlegada(nuevas) {
  const ult = window._avisoUltimoSonido || 0;
  if (Date.now() - ult > 2500 && typeof avisoSonido === 'function') avisoSonido('mensaje');
  // Con la pestaña en segundo plano, parpadea el título hasta que vuelvas
  if (document.hidden && typeof avisoParpadearTitulo === 'function' && nuevas && nuevas[0]) {
    const txt = String(nuevas[0].msg || 'Novedad').replace(/<[^>]*>/g, '').slice(0, 60);
    avisoParpadearTitulo('🔔 ' + txt, () => !document.hidden);
  }
  const bell = _gbellEl();
  if (bell && !_campanaAbierta()) { bell.classList.remove('gbell--suena'); void bell.offsetWidth; bell.classList.add('gbell--suena'); }
}

function campanaRender() {
  const bell = _gbellEl(), lista = document.getElementById('gnotis-lista');
  if (!bell || !lista) return;
  const leidos = _campanaLeidos();
  const esNuevo = i => !leidos[i.firma];
  const tLeido = i => { const v = leidos[i.firma]; return (v && typeof v === 'object') ? v.t : (v || 0); };
  const nuevos = _campanaItems.filter(esNuevo), vistos = _campanaItems.filter(i => !esNuevo(i)).sort((a, b) => tLeido(b) - tLeido(a));
  const n = bell.querySelector('#gbell-n');
  n.textContent = nuevos.length; n.hidden = nuevos.length === 0;
  // Mientras haya novedades sin ver y el panel esté cerrado, la campanita se mueve cada unos segundos
  bell.classList.toggle('gbell--nuevo', nuevos.length > 0 && !_campanaAbierta());
  document.getElementById('gnotis-sub').textContent = _campanaItems.length
    ? (nuevos.length ? nuevos.length + ' sin leer' : 'Todo al día') : '';
  const item = (i, idx) => `
    <div class="gn-it${esNuevo(i) ? ' nuevo' : ''}" data-gn="${idx}" tabindex="0" style="--gn-c:${i.color || '#f97316'}">
      ${esNuevo(i) ? `<button class="gn-ok" type="button" data-gnok="${idx}" title="Marcar como leída" aria-label="Marcar como leída"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>` : `<button class="gn-del" type="button" data-gndel="${idx}" title="Borrar esta novedad" aria-label="Borrar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`}
      <span class="gn-ic">${i.icon || '🔔'}</span>
      <div class="gn-tx"><p>${i.msg}</p>${i.hace ? `<small>🕒 ${typeof _saludoHaceTiempo === 'function' ? _saludoHaceTiempo(i.hace) : ''}</small>` : ''}${i.cta ? `<em>${i.cta}</em>` : ''}</div>
    </div>`;
  lista.innerHTML = _campanaItems.length
    ? (nuevos.length ? '<div class="gn-g">Nuevas</div>' + nuevos.map(i => item(i, _campanaItems.indexOf(i))).join('') : '')
      + (vistos.length ? '<div class="gn-g gn-g--leidas">Ya leídas <a id="gnotis-borrar" role="button" tabindex="0">Borrar todas</a></div>' + vistos.map(i => item(i, _campanaItems.indexOf(i))).join('') : '')
    : `<div class="gn-vacio"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 10-12 0c0 7-3 8-3 8h18s-3-1-3-8M13.7 20a2 2 0 01-3.4 0"/></svg></span><b>Estás al día</b><p>Cuando haya novedades (pendientes, tareas vencidas, avisos del portal, etc.) las vas a ver acá.</p></div>`;
}

function _campanaAbierta() { const p = document.getElementById('gnotis'); return !!(p && p.classList.contains('on')); }
function campanaAbrir() {
  document.getElementById('gnotis').classList.add('on');
  const bell = _gbellEl(); if (bell) bell.classList.remove('gbell--nuevo', 'gbell--suena');   // ya las estás viendo: la campanita se calma
}
// Al cerrar NO se marca nada como leído: cada novedad se marca a mano (✓) o al tocarla.
// Si quedan sin leer, la campanita vuelve a moverse.
function campanaCerrar() {
  document.getElementById('gnotis').classList.remove('on');
  campanaRender();
}
function _campanaBorrar(firmas) {
  const b = _campanaBorrados(), l = _campanaLeidos();
  firmas.forEach(f => { b[f] = Date.now(); if (!l[f]) l[f] = { t: Date.now() }; });
  _campanaGuardarBorrados(b); _campanaGuardar(l);
  _campanaItems = _campanaItems.filter(i => !b[i.firma]);
  campanaRender();
}
function campanaMarcarTodas() {
  const leidos = _campanaLeidos(); _campanaItems.forEach(i => { if (!leidos[i.firma]) _campanaMarcar(leidos, i); });
  _campanaGuardar(leidos); campanaRender();
}

document.addEventListener('click', ev => {
  if (ev.target.closest('#gbell')) { ev.stopPropagation(); if (_campanaAbierta()) campanaCerrar(); else campanaAbrir(); return; }
  const ok = ev.target.closest('.gn-ok[data-gnok]');
  if (ok) {   // marcar UNA como leída, sin cerrar ni navegar
    ev.stopPropagation();
    const i = _campanaItems[+ok.dataset.gnok];
    if (i) { const l = _campanaLeidos(); if (!l[i.firma]) _campanaMarcar(l, i); _campanaGuardar(l); campanaRender(); }
    return;
  }
  const del = ev.target.closest('.gn-del[data-gndel]');
  if (del) { ev.stopPropagation(); const i = _campanaItems[+del.dataset.gndel]; if (i) _campanaBorrar([i.firma]); return; }
  if (ev.target.closest('#gnotis-borrar')) {
    const l = _campanaLeidos();
    _campanaBorrar(_campanaItems.filter(i => l[i.firma]).map(i => i.firma)); return;
  }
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
