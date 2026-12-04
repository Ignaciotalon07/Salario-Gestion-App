// ─────────────────────────────────────────────────────────────────────────────
// CONFIGURACIÓN (rediseño): menú de 5 secciones + panel, como el mockup.
//   Perfil · Apariencia · Avisos y sonidos · Implementación · Seguridad
// Las preferencias son por navegador (localStorage), salvo "Avisos del portal"
// que es una columna de team_members. Se dibuja dentro de #cfg-rd (solo con rd).
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  'use strict';

  const PREF = 'salario.pref';
  const IC = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.6-.3-1.1-.6-1.5-.3-.4-.4-.8-.4-1.2 0-1.1.9-2 2-2h2.3A3.7 3.7 0 0 0 21 10.6C21 6.4 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
    bell: '<path d="M10 5a2 2 0 1 1 4 0 7 7 0 0 1 4 6v3a4 4 0 0 0 2 3H4a4 4 0 0 0 2-3v-3a7 7 0 0 1 4-6M9 17v1a3 3 0 0 0 6 0v-1"/><path d="M3 9c.3-1.6 1-3 2-4M21 9c-.3-1.6-1-3-2-4"/>',
    rocket: '<path d="M4 13a8 8 0 0 1 7 7 6 6 0 0 0 3-5 9 9 0 0 0 6-8 3 3 0 0 0-3-3 9 9 0 0 0-8 6 6 6 0 0 0-5 3"/><path d="M7 14a6 6 0 0 0-3 6 6 6 0 0 0 6-3"/><path d="M15 9h.01"/>',
    shield: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3z"/><rect x="9.5" y="10.5" width="5" height="4" rx="1"/><path d="M10.5 10.5V9a1.5 1.5 0 0 1 3 0v1.5"/>',
    out: '<path d="M14 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-2"/><path d="M9 12h12l-3-3m3 3-3 3"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    play: '<path d="m7 4 13 8-13 8V4z"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9m-3 3 3 3m-6-0 2 2"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    down: '<path d="m6 9 6 6 6-6"/>'
  };
  const svg = (k, s) => `<svg viewBox="0 0 24 24" width="${s || 19}" height="${s || 19}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;

  const MENU = [
    ['perfil', 'user', 'Perfil', 'Tu nombre y datos de acceso'],
    ['apariencia', 'palette', 'Apariencia', 'Tema oscuro y preferencias visuales'],
    ['avisos', 'bell', 'Avisos y sonidos', 'Qué te avisa y cómo'],
    ['impl', 'rocket', 'Implementación', 'Capacidad y plantillas'],
    ['seg', 'shield', 'Seguridad', 'Contraseña y sesión']
  ];
  let cur = 'apariencia';

  // ── Preferencias ──
  function pref() { try { return JSON.parse(localStorage.getItem(PREF) || '{}'); } catch (e) { return {}; } }
  function setPref(k, v) { const p = pref(); p[k] = v; try { localStorage.setItem(PREF, JSON.stringify(p)); } catch (e) { /* sin storage */ } aplicarPrefs(); }
  function lsOn(k) { return localStorage.getItem(k) !== '0'; }   // avisos: activos salvo que valga '0'

  function temaModo() {
    const a = document.documentElement.getAttribute('data-theme');
    return pref().tema || (a === 'dark' ? 'Oscuro' : a === 'vidrio' ? 'Vidrio' : 'Claro');
  }
  function aplicarTemaModo() {
    const m = temaModo();
    const osc = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
    const res = m === 'Oscuro' ? 'dark' : m === 'Vidrio' ? 'vidrio' : m === 'Automático' ? (osc ? 'dark' : 'claro') : 'claro';
    if (typeof setTemaResuelto === 'function') setTemaResuelto(res);
  }
  function aplicarPrefs() {
    const p = pref(), h = document.documentElement;
    h.classList.toggle('cf-txt-grande', p.txt === 'Grande');
    h.classList.toggle('cf-txt-chico', p.txt === 'Chico');
    h.classList.toggle('cf-sb-abierta', p.barra === 'Siempre abierta');
    h.classList.toggle('cf-sin-anim', !!p.anim);
    try { if (window.Chart) Chart.defaults.animation = p.anim ? false : Chart.defaults.animation; } catch (e) { /* sin chart */ }
  }
  window.cfgPrefAplicar = aplicarPrefs;
  aplicarPrefs();
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (pref().tema === 'Automático') aplicarTemaModo(); });

  // ── Helpers de UI ──
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sw = (id, on, fn) => `<div class="cf-sw${on ? ' on' : ''}" onclick="${fn}"></div>`;
  const sg = (opts, val, fn) => `<div class="cf-sg">${opts.map(o => `<span class="${o === val ? 'on' : ''}" onclick="${fn}('${o}')">${o}</span>`).join('')}</div>`;
  const row = (t, d, c, f) => `<div class="cf-row${f ? ' f' : ''}"><div class="cf-l"><b>${t}</b>${d ? `<small>${d}</small>` : ''}</div>${c}</div>`;
  const miembro = () => (typeof currentMember !== 'undefined' && currentMember) ? currentMember : {};
  const t = m => (typeof toast === 'function') && toast(m);

  // ── Acciones ──
  window.cfgIr = k => { cur = k; render(); };
  window.cfgTema = v => { setPref('tema', v); aplicarTemaModo(); panel(); };
  window.cfgTxt = v => { setPref('txt', v); panel(); };
  window.cfgBarra = v => { setPref('barra', v); panel(); };
  window.cfgAnim = () => { setPref('anim', !pref().anim); panel(); };
  window.cfgAviso = k => {
    if (k === 'sonido') localStorage.setItem('avisos_silencio', localStorage.getItem('avisos_silencio') === '1' ? '0' : '1');
    else localStorage.setItem(k, lsOn(k) ? '0' : '1');
    panel();
  };
  window.cfgProbarSonido = () => { try { avisoSonido('mensaje'); } catch (e) { t('No se pudo reproducir el sonido'); } };
  window.cfgPortal = async () => {
    const m = miembro(), nuevo = !(window._cfgPortal);
    try {
      const { error } = await sb().from('team_members').update({ avisos_portal: nuevo }).eq('email', m.email);
      if (error) throw error;
      window._cfgPortal = nuevo;
      try { _portalAvisosFlag = nuevo; } catch (e) { /* variable no expuesta */ }
      panel();
    } catch (e) { t('No se pudo guardar: ' + (e.message || e)); }
  };
  window.cfgCap = d => {
    const base = parseInt(localStorage.getItem('impl_disp_capacidad'), 10) || (typeof DISP_CAPACIDAD_DEFAULT !== 'undefined' ? DISP_CAPACIDAD_DEFAULT : 4);
    const n = Math.max(1, Math.min(10, base + d));
    localStorage.setItem('impl_disp_capacidad', String(n));
    const el = document.getElementById('cf-cap'); if (el) el.textContent = n;
  };
  window.cfgPlantillas = () => {
    const slot = document.getElementById('cf-plantillas-slot'), sec = document.getElementById('config-section-implementacion');
    if (!slot || !sec) return;
    const abierto = slot.dataset.abierto === '1';
    if (abierto) { slot.innerHTML = ''; slot.dataset.abierto = '0'; sec.style.display = 'none'; document.getElementById('configuracion').appendChild(sec); return; }
    slot.appendChild(sec); sec.style.display = ''; slot.dataset.abierto = '1';
    if (typeof cargarPlantilla === 'function') cargarPlantilla();
  };
  window.cfgPassword = async () => {
    const m = miembro();
    try {
      const { error } = await sb().auth.resetPasswordForEmail(m.email, { redirectTo: location.origin + location.pathname });
      if (error) throw error;
      t('Te enviamos un mail para cambiar la contraseña');
    } catch (e) { t('No se pudo enviar el mail: ' + (e.message || e)); }
  };
  window.cfgSalir = () => { if (typeof signOut === 'function') signOut(); };

  // ── Render ──
  function menu() {
    const el = document.getElementById('cf-menu'); if (!el) return;
    el.innerHTML = MENU.map(m => `<div class="cf-mi${m[0] === cur ? ' on' : ''}" onclick="cfgIr('${m[0]}')"><span class="cf-ic">${svg(m[1])}</span><div><b>${m[2]}</b><small>${m[3]}</small></div><span class="cf-cv">${svg('chev', 14)}</span></div>`).join('')
      + `<div class="cf-sep"></div><div class="cf-mi cf-dg" onclick="cfgSalir()"><span class="cf-ic">${svg('out')}</span><div><b>Cerrar sesión</b><small>Salir de Salario Gestión</small></div></div>`;
  }

  async function cargarPortalFlag() {
    try {
      const { data } = await sb().from('team_members').select('avisos_portal').eq('email', miembro().email).maybeSingle();
      window._cfgPortal = !!(data && data.avisos_portal);
      if (cur === 'avisos') panel();
    } catch (e) { /* sin dato */ }
  }

  function panel() {
    const el = document.getElementById('cf-panel'); if (!el) return;
    const p = pref(), m = miembro();
    let head = '', h = '';
    if (cur === 'perfil') {
      const nombre = m.nombre || '—', ini = nombre.split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase();
      head = '<h3>Perfil</h3><p>Así te ve el resto del equipo.</p>';
      h = `<div class="cf-pf"><span class="cf-av">${esc(ini)}</span><div><h4>${esc(nombre)}</h4><small>${esc(m.rol || 'Equipo')}</small></div></div>`
        + row('Nombre para mostrar', 'Aparece en pendientes, notas y registros. Lo define el administrador.', `<div class="cf-inp cf-ro">${esc(nombre)}</div>`)
        + row('Email de acceso', 'Es el que usás para iniciar sesión. Solo lectura.', `<div class="cf-inp cf-ro">${esc(m.email || '')}</div>`)
        + row('Rol', 'Lo define el administrador.', `<span class="cf-ch">${esc(m.rol || 'Equipo')}</span>`);
    } else if (cur === 'apariencia') {
      const T = [['Claro', 'linear-gradient(135deg,#D9C3AB,#c9b196)', '#F9F9F9'], ['Oscuro', 'linear-gradient(135deg,#6a4a3c,#2a2628)', '#1b191b'], ['Vidrio', 'linear-gradient(135deg,#d8c2ba,#cdced6)', 'rgba(255,255,255,.7)'], ['Automático', 'linear-gradient(135deg,#6a4a3c 50%,#D9C3AB 50%)', '#999']];
      const tm = temaModo();
      head = '<h3>Apariencia</h3><p>Tema oscuro y preferencias visuales.</p>';
      h = '<div class="cf-sec" style="padding-top:10px">Tema</div><div class="cf-tm">'
        + T.map(x => `<div class="cf-th${tm === x[0] ? ' on' : ''}" onclick="cfgTema('${x[0]}')"><div class="cf-pv" style="background:${x[1]}"><i style="flex:.25;background:${x[2]};opacity:.7"></i><i style="background:rgba(255,255,255,.18)"></i></div><b>${x[0]}<span class="cf-ok">${svg('check', 14)}</span></b></div>`).join('') + '</div>'
        + row('Tamaño del texto', 'Cambia el tamaño de la letra en toda la plataforma.', sg(['Chico', 'Normal', 'Grande'], p.txt || 'Normal', 'cfgTxt'))
        + row('Barra lateral', 'Cómo se muestran los nombres de las secciones.', sg(['Al pasar el mouse', 'Siempre abierta'], p.barra || 'Al pasar el mouse', 'cfgBarra'))
        + row('Reducir animaciones', 'Desactiva rotaciones y transiciones de los gráficos.', sw('anim', !!p.anim, 'cfgAnim()'));
    } else if (cur === 'avisos') {
      const sonido = localStorage.getItem('avisos_silencio') !== '1';
      const viernes = typeof AVISO_VIERNES_USUARIOS !== 'undefined' && AVISO_VIERNES_USUARIOS.includes(m.nombre);
      head = '<h3>Avisos y sonidos</h3><p>Elegí qué te avisa y cómo. Se guarda solo en este navegador.</p>';
      h = row('Sonidos', 'Un tono corto cuando llega un aviso nuevo.', `<div style="display:flex;gap:12px;align-items:center"><span class="cf-bt" onclick="cfgProbarSonido()">${svg('play', 13)}Probar</span>${sw('s', sonido, "cfgAviso('sonido')")}</div>`, 1)
        + row('Parpadeo de la pestaña', 'Cuando hay un aviso y estás en otra pestaña, el título parpadea.', sw('p', lsOn('avisos_parpadeo'), "cfgAviso('avisos_parpadeo')"))
        + '<div class="cf-sec">Qué avisos recibir</div>'
        + row('Pendientes asignados', 'Cuando otra persona te genera o reasigna un pendiente.', sw('a', lsOn('avisos_asig'), "cfgAviso('avisos_asig')"), 1)
        + row('Novedades del Repositorio', 'Cuando alguien sube o edita un archivo.', sw('r', lsOn('avisos_repo'), "cfgAviso('avisos_repo')"))
        + row('Avisos del portal de clientes', 'Cuando un cliente completa una etapa, carga una empresa o sube un archivo.', sw('c', !!window._cfgPortal, 'cfgPortal()'))
        + (viernes ? row('Recordatorio de los viernes<span class="cf-ch">Solo Ignacio y Matías</span>', 'Viernes a las 16:00: actualizar las tareas de Implementación y mandar los Gantt.', sw('v', lsOn('avisos_viernes'), "cfgAviso('avisos_viernes')")) : '');
    } else if (cur === 'impl') {
      const cap = parseInt(localStorage.getItem('impl_disp_capacidad'), 10) || (typeof DISP_CAPACIDAD_DEFAULT !== 'undefined' ? DISP_CAPACIDAD_DEFAULT : 4);
      head = '<h3>Implementación</h3><p>Ajustes que afectan a Disponibilidad y a las plantillas.</p>';
      h = row('Capacidad máxima simultánea', 'Cuántas implementaciones puede llevar el equipo a la vez. Se escala si alguien está ausente.', `<div class="cf-st"><i onclick="cfgCap(-1)">−</i><span class="cf-n" id="cf-cap">${cap}</span><i onclick="cfgCap(1)">+</i></div>`, 1)
        + row('Plantillas de implementación', 'Las 23 etapas que se crean para cada cliente nuevo, según tipo: empresa, estudio, colegio o municipalidad.', `<span class="cf-bt" onclick="cfgPlantillas()">${svg('edit', 14)}Editar plantillas</span>`)
        + '<div id="cf-plantillas-slot"></div>'
        + row('Responsable de “Crear accesos de Salario”', 'Recibe el pendiente cuando un cliente completa ese paso del portal. Hoy es Ignacio Talon (se cambia en la función <code>portal_responsable_accesos()</code>, migración 082).', '<div class="cf-inp cf-ro" style="min-width:200px">Ignacio Talon</div>');
    } else {
      head = '<h3>Seguridad</h3><p>Protegé tu cuenta.</p>';
      h = row('Contraseña', 'Te recomendamos cambiarla si la compartiste o es la primera vez que entrás. Te mandamos un mail con el enlace.', `<span class="cf-bt" onclick="cfgPassword()">${svg('key', 14)}Cambiar contraseña</span>`, 1)
        + row('Sesión actual', 'Navegador de este equipo.', `<span class="cf-bt cf-dgb" onclick="cfgSalir()">${svg('out', 14)}Cerrar sesión</span>`);
    }
    // Si la plantilla estaba abierta, la guardo antes de redibujar
    const sec = document.getElementById('config-section-implementacion');
    if (sec && el.contains(sec)) { sec.style.display = 'none'; document.getElementById('configuracion').appendChild(sec); }
    el.innerHTML = `<div class="cf-ph">${head}</div><div class="cf-bd">${h}</div>`;
    el.classList.remove('cf-in'); void el.offsetWidth; el.classList.add('cf-in');
  }

  function render() { menu(); panel(); }
  window.cfgRender = render;

  function montar() {
    const page = document.getElementById('configuracion');
    if (!page || document.getElementById('cfg-rd')) return;
    const box = document.createElement('div');
    box.id = 'cfg-rd';
    box.innerHTML = '<div class="cf-mid"><div class="cf-wrap"><div class="cf-card cf-mn" id="cf-menu"></div><div class="cf-card cf-pn" id="cf-panel"></div></div></div>';
    const hdr = document.getElementById('config-page-header');
    hdr ? hdr.insertAdjacentElement('afterend', box) : page.appendChild(box);
    render();
    cargarPortalFlag();
  }

  // Al volver a la sección, se redibuja (y se re-lee el flag del portal)
  const _abrir = window.abrirConfigSeccion;
  window.abrirConfigSeccion = function (s) {
    if (typeof _abrir === 'function') _abrir(s);
    if (document.documentElement.classList.contains('rd')) { if (!s) render(); }
  };

  window.addEventListener('app-ready', () => { montar(); aplicarTemaModo_si_auto(); });
  function aplicarTemaModo_si_auto() { if (pref().tema === 'Automático') aplicarTemaModo(); }
  if (document.readyState !== 'loading') montar(); else document.addEventListener('DOMContentLoaded', montar);
})();
