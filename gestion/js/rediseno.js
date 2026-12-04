// ==========================================================================
// REDISEÑO — Panel general (paso 1)
// --------------------------------------------------------------------------
// - Prende/apaga el rediseño (clase "rd" en <html>): solo en escritorio y si no
//   está apagado a mano (localStorage 'salario.rd' = '0').
// - Dibuja las partes NUEVAS del Panel general con los datos que ya existen:
//     · iniciales del usuario (arriba a la derecha)
//     · Autonomía de clientes: dona que pasa sola de un nivel al siguiente
//     · Consultas por cliente este mes: barras en lista
//     · Avance de implementaciones: anillos con carrusel
// - No toca la lógica de métricas: engancha lo que ya calcula charts.js.
// ==========================================================================

(function () {
  const KEY = 'salario.rd';
  const mq = window.matchMedia('(min-width:901px)');

  function rdHabilitado() {
    let off = false;
    try { off = localStorage.getItem(KEY) === '0'; } catch (e) { /* sin storage */ }
    return mq.matches && !off;
  }
  function rdAplicar() {
    document.documentElement.classList.toggle('rd', rdHabilitado());
    if (typeof campanaColocar === 'function') campanaColocar();   // la campanita cambia de lugar según el modo
    rdRedibujarPanel();
  }
  // rdActivar(false) vuelve al diseño anterior; rdActivar(true) lo prende
  window.rdActivar = function (on) {
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* sin storage */ }
    location.reload();
  };
  if (mq.addEventListener) mq.addEventListener('change', rdAplicar);

  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const $ = id => document.getElementById(id);

  // ── Usuario (iniciales) ──────────────────────────────────────────────────
  function rdAvatar() {
    const el = $('rd-av'); if (!el) return;
    const n = (typeof getCurrentUserName === 'function' && getCurrentUserName()) || '';
    const p = n.trim().split(/\s+/).filter(Boolean);
    el.textContent = p.length ? (p[0][0] + (p[1] ? p[1][0] : '')).toUpperCase() : '·';
    el.title = n;
  }

  // ── Autonomía: dona que rota sola ────────────────────────────────────────
  let autSel = 0, autTimer = null, autPausa = false;
  function rdAutRender() {
    const cont = $('rd-aut'); if (!cont) return;
    const num = id => parseInt(($(id) || {}).textContent, 10) || 0;
    const datos = [
      { n: 'Alta',  v: num('bar-aut-alta-count'),  c: 'var(--rd-yel)' },
      { n: 'Media', v: num('bar-aut-media-count'), c: 'var(--rd-accent2)' },
      { n: 'Baja',  v: num('bar-aut-baja-count'),  c: 'var(--rd-cream)' },
    ];
    const total = datos.reduce((a, d) => a + d.v, 0);
    if (!total) { cont.innerHTML = '<div class="rd-empty">Sin clientes cargados todavía.</div>'; return; }
    datos.forEach(d => { d.p = Math.round(d.v / total * 100); });

    const R = 36, C = 2 * Math.PI * R, gap = 4;
    let off = 0, sg = '', ls = '';
    datos.forEach((d, i) => {
      const len = C * d.v / total;
      if (d.v > 0) {
        sg += `<circle class="sg" data-i="${i}" cx="46" cy="46" r="${R}" style="stroke:${d.c}" stroke-dasharray="${Math.max(len - gap, 0.5).toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}"/>`;
      }
      off += len;
      ls += `<div class="rd-aut__lr" data-i="${i}"><span class="nm"><i style="background:${d.c}"></i>${d.n}</span><span class="n">${d.v}</span><span class="p">${d.p}%</span></div>`;
    });
    cont.innerHTML =
      `<div class="rd-aut__dw" id="rd-aut-dw"><svg viewBox="0 0 92 92" role="img" aria-label="Autonomía de clientes"><g fill="none" stroke-width="11" transform="rotate(-90 46 46)">${sg}</g></svg><div class="rd-aut__dc" id="rd-aut-dc"></div></div>` +
      `<div class="rd-aut__ls">${ls}</div>`;

    const dw = $('rd-aut-dw'), dc = $('rd-aut-dc');
    function sel(i) {
      autSel = i;
      const d = datos[i];
      dw.className = 'rd-aut__dw sel';
      dw.querySelectorAll('.sg').forEach(s => s.setAttribute('class', 'sg' + (+s.dataset.i === i ? ' act' : '')));
      cont.querySelectorAll('.rd-aut__lr').forEach(r => r.classList.toggle('on', +r.dataset.i === i));
      dc.innerHTML = `<small style="color:${d.c}">${d.n}</small><strong>${d.v}</strong><em>${d.p}% del total</em>`;
    }
    cont.querySelectorAll('.rd-aut__lr').forEach(r => r.addEventListener('mouseenter', () => sel(+r.dataset.i)));
    cont.onmouseenter = () => { autPausa = true; };
    cont.onmouseleave = () => { autPausa = false; };
    sel(autSel % datos.length);
    clearInterval(autTimer);
    autTimer = setInterval(() => { if (!autPausa && document.hidden === false) sel((autSel + 1) % datos.length); }, 2500);
  }

  // ── Dona rotativa reutilizable (misma que Autonomía): datos = [{n, v, c}] ──
  window.rdDonaRotativa = function (cont, datos, unidad) {
    if (!cont) return;
    clearInterval(cont._rdT);
    const total = datos.reduce((a, d) => a + d.v, 0);
    if (!total) { cont.innerHTML = '<div class="rd-empty">Sin datos.</div>'; return; }
    datos.forEach(d => { d.p = Math.round(d.v / total * 1000) / 10; });
    const R = 36, C = 2 * Math.PI * R, gap = datos.length > 1 ? 2 : 0;
    let off = 0, sg = '', ls = '';
    datos.forEach((d, i) => {
      const len = C * d.v / total;
      sg += `<circle class="sg" data-i="${i}" cx="46" cy="46" r="${R}" style="stroke:${d.c}" stroke-dasharray="${Math.max(len - gap, 0.6).toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}"/>`;
      off += len;
      ls += `<div class="rd-aut__lr" data-i="${i}"><span class="nm" title="${esc(d.n)}"><i style="background:${d.c}"></i><b>${esc(d.n)}</b></span><span class="n">${d.v}</span><span class="p">${Math.round(d.p)}%</span></div>`;
    });
    cont.classList.add('rd-aut');
    cont.innerHTML = `<div class="rd-aut__dw"><svg viewBox="0 0 92 92"><g fill="none" stroke-width="11" transform="rotate(-90 46 46)">${sg}</g></svg><div class="rd-aut__dc"></div></div><div class="rd-aut__ls">${ls}</div>`;
    const dw = cont.querySelector('.rd-aut__dw'), dc = cont.querySelector('.rd-aut__dc');
    let cur = 0, pausa = false;
    function sel(i) {
      cur = i; const d = datos[i];
      dw.className = 'rd-aut__dw sel';
      dw.querySelectorAll('.sg').forEach(x => x.setAttribute('class', 'sg' + (+x.dataset.i === i ? ' act' : '')));
      cont.querySelectorAll('.rd-aut__lr').forEach(r => r.classList.toggle('on', +r.dataset.i === i));
      const nm = d.n.length > 18 ? d.n.slice(0, 17) + '…' : d.n;
      dc.innerHTML = `<small style="color:${d.c}">${esc(nm)}</small><strong>${d.v}</strong><em>${d.p}% ${unidad || 'del total'}</em>`;
    }
    cont.querySelectorAll('.rd-aut__lr').forEach(r => r.addEventListener('mouseenter', () => sel(+r.dataset.i)));
    cont.onmouseenter = () => { pausa = true; }; cont.onmouseleave = () => { pausa = false; };
    sel(0);
    cont._rdT = setInterval(() => { if (!cont.isConnected) return clearInterval(cont._rdT); if (!pausa && !document.hidden && !document.documentElement.classList.contains("cf-sin-anim")) sel((cur + 1) % datos.length); }, 2500);
  };

  // ── Consultas por cliente este mes (lista de barras) ─────────────────────
  function rdCliRender() {
    const cont = $('rd-cli-list'); if (!cont) return;
    let labels = [], vals = [];
    try {
      if (typeof chartClientesInstance !== 'undefined' && chartClientesInstance) {
        labels = chartClientesInstance.data.labels || [];
        vals = chartClientesInstance.data.datasets[0].data || [];
      }
    } catch (e) { /* el gráfico viejo todavía no existe */ }
    const top = labels.map((l, i) => [l, vals[i] || 0]).slice(0, 5);
    if (!top.length) { cont.innerHTML = '<div class="rd-empty">Sin consultas este mes.</div>'; return; }
    const max = Math.max.apply(null, top.map(t => t[1])) || 1;
    cont.innerHTML = '<div class="rd-bars">' + top.map(t =>
      `<div class="rd-bar"><span title="${esc(t[0])}">${esc(t[0])}</span><u><s style="width:${Math.round(t[1] / max * 100)}%"></s></u><em>${t[1]}</em></div>`).join('') + '</div>';
  }

  // ── Avance de implementaciones (anillos + carrusel) ──────────────────────
  const V = 3;                       // anillos visibles a la vez
  let impIdx = 0, impTimer = null, impPausa = false, impN = 0, impClave = '';
  function rdImplDatos() {
    const cls = (typeof clientes !== 'undefined') ? clientes.filter(c => c.area === 'impl') : [];
    const tar = (typeof implTareas !== 'undefined') ? implTareas : [];
    return cls.map(c => {
      const t = tar.filter(x => x.cliente_id === c.id);
      const comp = t.filter(x => x.estado === 'completada').length;
      const late = (typeof isTareaVencida === 'function') ? t.some(isTareaVencida) : false;
      return { id: c.id, n: c.nombre, p: t.length ? Math.round(comp / t.length * 100) : 0, late };
    }).sort((a, b) => b.p - a.p || a.n.localeCompare(b.n));
  }
  function rdImplRender() {
    const trk = $('rd-impl-trk'), dots = $('rd-impl-dots'), chip = $('rd-impl-chip');
    if (!trk) return;
    const datos = rdImplDatos();
    impN = datos.length;
    if (chip) chip.textContent = impN + ' en curso';
    if (!impN) {
      trk.innerHTML = '<div class="rd-empty" style="width:100%;text-align:center">No hay implementaciones en curso.</div>';
      if (dots) dots.innerHTML = '';
      return;
    }
    const C2 = 201.1;
    const ring = d => {
      const col = d.late ? 'var(--rd-accent2)' : 'var(--rd-yel)';
      const da = (C2 * d.p / 100).toFixed(1);
      return `<div class="rd-rn${d.late ? ' late' : ''}" onclick="rdIrAImpl('${d.id}')" title="${esc(d.n)} — ${d.p}%"><small class="tag">${d.late ? 'Atrasado' : '&nbsp;'}</small>` +
        `<svg viewBox="0 0 80 80" role="img" aria-label="${esc(d.n)} ${d.p}%"><circle cx="40" cy="40" r="32" fill="none" style="stroke:var(--rd-track)" stroke-width="8"/>` +
        `<circle cx="40" cy="40" r="32" fill="none" style="stroke:${col}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${da} ${C2}" transform="rotate(-90 40 40)"/>` +
        `<text x="40" y="46" text-anchor="middle" font-size="18">${d.p}%</text></svg><span>${esc(d.n)}</span></div>`;
    };
    // con más de 3 se duplican los primeros para que el giro sea continuo
    const loop = impN > V ? datos.concat(datos.slice(0, V)) : datos;
    trk.innerHTML = loop.map(ring).join('');
    if (impN <= V) { trk.style.transform = 'translateX(0)'; }
    dots.innerHTML = impN > V ? datos.map(() => '<i></i>').join('') : '';
    if (impIdx >= impN) impIdx = 0;
    impMover(false);
  }
  function impMover(animar) {
    const trk = $('rd-impl-trk'), dots = $('rd-impl-dots'); if (!trk) return;
    if (impN <= V) return;
    trk.style.transition = animar ? '' : 'none';
    trk.style.transform = `translateX(-${impIdx * 100 / V}%)`;
    [].forEach.call(dots.children, (d, i) => d.classList.toggle('on', i === impIdx % impN));
  }
  window.rdIrAImpl = function (clienteId) {
    try {
      const btn = [].find.call(document.querySelectorAll('.sidebar .nav-item'), b => (b.getAttribute('onclick') || '').includes("'implementacion'"));
      if (typeof goTo === 'function' && btn) goTo(btn, 'implementacion');
      if (typeof abrirClienteImpl === 'function') setTimeout(() => abrirClienteImpl(clienteId), 120);
    } catch (e) { console.warn('rediseno: no se pudo abrir la implementación', e); }
  };
  function impArrancar() {
    clearInterval(impTimer);
    impTimer = setInterval(() => {
      if (impPausa || impN <= V || document.hidden) return;
      impIdx++;
      impMover(true);
      if (impIdx === impN) setTimeout(() => { impIdx = 0; impMover(false); }, 650);
    }, 3000);
    const car = $('rd-impl-car');
    if (car) { car.onmouseenter = () => { impPausa = true; }; car.onmouseleave = () => { impPausa = false; }; }
  }

  // ── Gráfico de tendencia (Chart.js): colores de la paleta nueva ──────────
  function rdChartColores() {
    try {
      if (typeof chartTendInstance === 'undefined' || !chartTendInstance) return;
      const cs = getComputedStyle(document.documentElement);
      const amar = cs.getPropertyValue('--rd-yel').trim() || '#e4d94f';
      const crema = cs.getPropertyValue('--rd-cream').trim() || '#f6f1ec';
      const ds = chartTendInstance.data.datasets;
      if (ds[0]) { ds[0].borderColor = amar; ds[0].backgroundColor = 'transparent'; ds[0].pointBackgroundColor = amar; }
      if (ds[1]) { ds[1].borderColor = crema; ds[1].backgroundColor = 'transparent'; ds[1].pointBackgroundColor = crema; }
      if (ds[0]) ds[0].borderWidth = 2.5;
      if (ds[1]) ds[1].borderWidth = 2;
      chartTendInstance.update('none');
    } catch (e) { /* el gráfico todavía no existe */ }
  }

  // ── Franja de números: en el rediseño va DENTRO de la tarjeta de bienvenida ──
  // (se mueve el nodo existente: los ids y lo que los llena no cambian). Al apagar
  // el rediseño vuelve a su lugar original (después del selector de mes).
  function rdMoverMetricas() {
    const mg = document.querySelector('#dashboard .metrics-grid');
    const izq = document.querySelector('#dashboard .hero-c__izq');
    if (!mg || !izq) return;
    const rd = document.documentElement.classList.contains('rd');
    if (rd && mg.parentElement !== izq) {
      if (!mg.__rdMarca) { mg.__rdMarca = document.createComment('rd-metrics'); mg.parentElement.insertBefore(mg.__rdMarca, mg); }
      izq.appendChild(mg);
    } else if (!rd && mg.__rdMarca && mg.__rdMarca.parentNode && mg.parentElement === izq) {
      mg.__rdMarca.parentNode.insertBefore(mg, mg.__rdMarca.nextSibling);
    }
  }

  // El aviso de la bienvenida trae un emoji al principio (📌, 🔔…): en el rediseño se
  // reemplaza por un ícono de calendario (CSS), así que se saca el emoji del texto.
  function rdLimpiarAviso() {
    if (!document.documentElement.classList.contains('rd')) return;
    document.querySelectorAll('#panel-saludo .saludo-cartelito__texto').forEach(el => {
      // Se limpia solo el primer nodo de texto (el texto puede tener <b> adentro)
      const nodo = Array.from(el.childNodes).find(n => n.nodeType === 3 && n.textContent.trim() !== '');
      if (!nodo) return;
      const t = nodo.textContent, limpio = t.replace(/^[^\p{L}\p{N}¿¡"“(]+/u, '');
      if (limpio !== t) nodo.textContent = limpio;
    });
  }
  function rdVigilarAviso() {
    const cont = $('panel-saludo'); if (!cont || cont.__rdObs) return;
    cont.__rdObs = new MutationObserver(rdLimpiarAviso);
    cont.__rdObs.observe(cont, { childList: true, subtree: true });
    rdLimpiarAviso();
  }

  function rdRedibujarPanel() {
    rdMoverMetricas(); rdVigilarAviso();
    if (!document.documentElement.classList.contains('rd')) return;
    window.rdChartColores = rdChartColores;   // lo usa ui.js al cambiar de tema
    rdAvatar(); rdAutRender(); rdCliRender(); rdImplRender(); rdChartColores();
  }

  // Engancha las funciones que ya existen: cada vez que se recalculan las
  // métricas (o cambian los clientes), se redibujan las partes nuevas.
  function enganchar(nombre) {
    const orig = window[nombre];
    if (typeof orig !== 'function' || orig.__rd) return;
    const nuevo = function () {
      const r = orig.apply(this, arguments);
      try { rdRedibujarPanel(); } catch (e) { console.warn('rediseno:', e); }
      return r;
    };
    nuevo.__rd = true;
    window[nombre] = nuevo;
  }
  enganchar('refreshPanelMetrics');
  enganchar('refreshClientMetrics');
  enganchar('_renderAutonomiaDonut');

  window.addEventListener('app-ready', () => {
    rdAplicar();
    impArrancar();
    // los datos de implementación llegan un poco después del login: se refresca cada 20 s
    setInterval(() => { if (document.documentElement.classList.contains('rd')) { rdImplRender(); rdAvatar(); } }, 20000);
    setTimeout(rdRedibujarPanel, 1500);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) rdRedibujarPanel(); });
  rdAplicar();
})();
