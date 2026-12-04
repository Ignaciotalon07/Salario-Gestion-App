// CONSULTAS PAGE
// Sección dedicada a métricas e historial de consultas.
// Se inicializa al navegar a 'consultas-page' y se refresca
// automáticamente cuando cambia el array global `consultas`.

// ════════════════════════════════════════════════════════════════
// ESTADO
// ════════════════════════════════════════════════════════════════

// Rankings: rango activo + offset de período (0 = actual, -1 = anterior, etc.)
const _cpState = {
  'cp-top-cli':    { rango: 'semana', offset: 0 },
  'cp-top-cat':    { rango: 'semana', offset: 0 },
  'cp-top-tiempo': { rango: 'semana', offset: 0 },  // cliente que más horas consume
  'cp-top-rep':    { rango: 'semana', offset: 0 }   // consulta más repetida (flag repetida=si)
};

// Historial: período activo + offset + filtros
let _cpHist     = { periodo: 'todo', offset: 0 };
let _cpHistPage = 5; // cuántas consultas mostrar actualmente

// Selector de mes de las métricas de arriba (Este mes / Top cliente / Promedio).
// "Hoy" no se ve afectado por esto — siempre es el día de hoy.
let _cpMesOffset = 0; // 0 = mes actual, -1 = mes anterior, etc.

// Gráfico "Volumen de consultas": Semana (últimos 7 días) / Mes (sigue a
// _cpMesOffset) / Año (año en curso).
let _cpVolPeriodo = 'mes';
let _cpChartVolumen    = null;
let _cpChartSparkline  = null;

// ════════════════════════════════════════════════════════════════
// HELPERS DE PERÍODO
// ════════════════════════════════════════════════════════════════

// Devuelve { desde, hasta } para el rango + offset dados.
// offset=0 → período actual; offset=-1 → período anterior, etc.
function _cpPeriodRange(rango, offset) {
  const ahora = new Date();
  const hoy   = new Date(ahora); hoy.setHours(0, 0, 0, 0);

  if (rango === 'dia') {
    const desde = new Date(hoy); desde.setDate(desde.getDate() + offset);
    const hasta = new Date(desde); hasta.setDate(hasta.getDate() + 1);
    return { desde, hasta };
  }
  if (rango === 'semana') {
    // "Últimos 7 días" desplazado en bloques de 7
    const hasta = new Date(hoy); hasta.setDate(hasta.getDate() + 1 + offset * 7);
    const desde = new Date(hasta); desde.setDate(desde.getDate() - 7);
    return { desde, hasta };
  }
  if (rango === 'mes') {
    const totalMeses = ahora.getFullYear() * 12 + ahora.getMonth() + offset;
    const year  = Math.floor(totalMeses / 12);
    const month = ((totalMeses % 12) + 12) % 12;
    const desde = new Date(year, month, 1);
    const hasta = new Date(year, month + 1, 1);
    return { desde, hasta };
  }
  if (rango === 'anio') {
    const year  = ahora.getFullYear() + offset;
    const desde = new Date(year, 0, 1);
    const hasta = new Date(year + 1, 0, 1);
    return { desde, hasta };
  }
  // 'todo'
  return { desde: new Date(0), hasta: new Date(ahora.getTime() + 86400000) };
}

// Etiqueta legible para el período
function _cpPeriodLabel(rango, offset) {
  if (rango === 'todo') return 'Todo el historial';
  const { desde, hasta } = _cpPeriodRange(rango, offset);

  if (rango === 'dia') {
    if (offset === 0)  return 'Hoy';
    if (offset === -1) return 'Ayer';
    return desde.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' });
  }
  if (rango === 'semana') {
    if (offset === 0) return 'Últimos 7 días';
    const fin = new Date(hasta); fin.setDate(fin.getDate() - 1);
    const opts = { day: 'numeric', month: 'short' };
    const mismoAnio = desde.getFullYear() === fin.getFullYear();
    const labelFin = fin.toLocaleDateString('es-AR', mismoAnio ? opts : { ...opts, year: 'numeric' });
    return `${desde.toLocaleDateString('es-AR', opts)} – ${labelFin}`;
  }
  if (rango === 'mes') {
    return desde.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  }
  if (rango === 'anio') {
    return String(desde.getFullYear());
  }
  return '';
}

// Filtra el array global según rango + offset.
// Excluye registros internos (programacion_interna): la sección Consultas
// es exclusivamente para consultas a clientes.
function _cpFilterPeriod(rango, offset) {
  const all = _cpTodas();
  if (rango === 'todo') return all;
  const { desde, hasta } = _cpPeriodRange(rango, offset);
  return all.filter(c => { const t = new Date(c.timestamp); return t >= desde && t < hasta; });
}

// ════════════════════════════════════════════════════════════════
// RANKINGS — Toggle de rango + navegación de períodos
// ════════════════════════════════════════════════════════════════

function setCpRange(targetId, rango, btn) {
  _cpState[targetId].rango  = rango;
  _cpState[targetId].offset = 0; // resetear al período actual
  if (btn) {
    btn.closest('div').querySelectorAll('.cp-range-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  }
  _cpUpdateRankingNav(targetId);
  renderCpRanking(targetId);
}

// Navega al período anterior/siguiente dentro del widget de ranking
function cpNavRanking(targetId, dir) {
  const st = _cpState[targetId];
  const nuevoOffset = st.offset + dir;
  if (nuevoOffset > 0) return; // no ir al futuro
  st.offset = nuevoOffset;
  _cpUpdateRankingNav(targetId);
  renderCpRanking(targetId);
}

// Actualiza la etiqueta del período y el estado del botón "siguiente"
function _cpUpdateRankingNav(targetId) {
  const { rango, offset } = _cpState[targetId];
  const labelEl = document.getElementById(targetId + '-period');
  const nextBtn = document.getElementById(targetId + '-nav-next');
  if (labelEl) labelEl.textContent = _cpPeriodLabel(rango, offset);
  if (nextBtn) nextBtn.disabled = (offset >= 0);
}

function renderCpRanking(targetId) {
  const el = document.getElementById(targetId);
  if (!el) return;

  const { rango, offset } = _cpState[targetId];
  const datos = _cpFilterPeriod(rango, offset);

  // ────────────────────────────────────────────────
  // cp-top-tiempo: cliente que más horas acumula
  // ────────────────────────────────────────────────
  if (targetId === 'cp-top-tiempo') {
    const horas = {};
    datos.forEach(c => {
      const k = c.cliente || null;
      const t = parseFloat(c.tiempo) || 0;
      if (!k || t <= 0) return;
      horas[k] = (horas[k] || 0) + t;
    });
    const sorted = Object.entries(horas).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (sorted.length === 0) {
      el.innerHTML = '<div style="color:var(--text3);font-size:calc(13px*var(--fs,1));padding:8px 0">Sin datos de tiempo en este período</div>';
      return;
    }
    const max = sorted[0][1];
    el.innerHTML = '<div class="cp-rk cp-rk--tm">' + sorted.map(([nombre, hs], i) => {
      const pct = Math.round((hs / max) * 100);
      const hEnteras = Math.floor(hs), mins = Math.round((hs - hEnteras) * 60);
      const label = hEnteras > 0 ? (mins > 0 ? `${hEnteras}h ${mins}m` : `${hEnteras}h`) : `${mins}m`;
      return `<div class="cp-rr"><div class="cp-rr__l"><span><u class="${i < 3 ? 'p' : ''}">${i + 1}</u>${_cpEsc(nombre)}</span><b>${label}</b></div><div class="cp-rr__tr"><div class="cp-rr__fl" style="width:${pct}%"></div></div></div>`;
    }).join('') + '</div>';
    return;
  }

  // ────────────────────────────────────────────────
  // cp-top-rep: consulta más repetida (repetida = 'si') — lista tipo tabla
  // (Categoría / Veces) en vez de barras. Cuando las categorías top empatan
  // en la misma cantidad, una barra no aporta información (todas iguales)
  // así que se lo decimos explícitamente en vez de mostrar barras vacías
  // de significado.
  // ────────────────────────────────────────────────
  if (targetId === 'cp-top-rep') {
    const soloRep = datos.filter(c => c.repetida === 'si');

    // Agrupar por categoría › subtema y, dentro de cada grupo, por cliente
    const grupos = {}; // { cat: { total, clientes: { nombre: count } } }
    soloRep.forEach(c => {
      const k = [c.categoria, c.subtema].filter(Boolean).join(' › ') || 'Sin categoría';
      if (!grupos[k]) grupos[k] = { total: 0, clientes: {} };
      grupos[k].total++;
      const cli = c.cliente || 'Sin cliente';
      grupos[k].clientes[cli] = (grupos[k].clientes[cli] || 0) + 1;
    });

    const sorted = Object.entries(grupos).sort((a, b) => b[1].total - a[1].total).slice(0, 5);
    if (sorted.length === 0) {
      el.innerHTML = '<div style="color:var(--text3);font-size:calc(13px*var(--fs,1));padding:8px 0">Sin consultas repetidas en este período</div>';
      return;
    }

    const PERIODO_FRASE = { dia: 'hoy', semana: 'esta semana', mes: 'este mes', anio: 'este año', todo: 'en total' };
    const periodoFrase  = PERIODO_FRASE[rango] || 'en este período';

    const counts   = sorted.map(([, g]) => g.total);
    const allTied  = counts.length > 1 && counts.every(c => c === counts[0]);
    const noteHTML = allTied
      ? `<div class="cp-nota">Las ${sorted.length} categorías repetidas ${periodoFrase} empatan en ${counts[0]} repetición${counts[0] !== 1 ? 'es' : ''}.</div>`
      : '';

    const headerHTML = `<div class="cp-th"><span>Categoría</span><span>Veces</span></div>`;
    const rowsHTML = sorted.map(([cat, { total, clientes }]) => {
      const pctTotal = soloRep.length > 0 ? Math.round((total / soloRep.length) * 100) : 0;
      const topCli   = Object.entries(clientes).sort((a, b) => b[1] - a[1])[0];
      return `<div class="cp-tr2"><div><b>${_cpEsc(cat)}</b>${topCli ? `<small>${_cpEsc(topCli[0])}</small>` : ''}</div><div class="v"><strong>${total}×</strong><small>${pctTotal}%</small></div></div>`;
    }).join('');

    el.innerHTML = noteHTML + headerHTML + rowsHTML;
    return;
  }

  // ────────────────────────────────────────────────
  // cp-top-cat: categoría/subtema más frecuente — barra segmentada +
  // leyenda con color, en vez de la lista de barras genérica.
  // ────────────────────────────────────────────────
  if (targetId === 'cp-top-cat') {
    const conteoCat = {};
    datos.forEach(c => {
      const k = [c.categoria, c.subtema].filter(Boolean).join(' › ') || 'Sin categoría';
      conteoCat[k] = (conteoCat[k] || 0) + 1;
    });
    const sortedCat = Object.entries(conteoCat).sort((a, b) => b[1] - a[1]);
    const total = datos.length;

    if (sortedCat.length === 0 || total === 0) {
      el.innerHTML = '<div style="color:var(--text3);font-size:calc(13px*var(--fs,1));padding:8px 0">Sin datos para este período</div>';
      return;
    }

    const TOP_N = 4;
    const top = sortedCat.slice(0, TOP_N), resto = sortedCat.slice(TOP_N);
    const restoCant = resto.reduce((acc, [, c]) => acc + c, 0);
    const COLORS = ['#ec6a2c', '#f48b4f', '#f8ae7f', '#fcd0b2'];
    const segmentos = top.map(([nombre, cant], i) => ({ nombre, cant, color: COLORS[i], pct: Math.round((cant / total) * 100) }));
    if (restoCant > 0) segmentos.push({ nombre: 'Otras categorías', cant: restoCant, color: '#9a5a3a', pct: Math.round((restoCant / total) * 100) });

    // Dona SVG que rota sola cada 3 s (se pausa con el mouse)
    clearInterval(el._cpT);
    const r = 36, C = 2 * Math.PI * r;
    let off = 0, svg = `<circle cx="50" cy="50" r="${r}" fill="none" class="cp-dn__bg" stroke-width="11"/>`;
    segmentos.forEach((d, i) => {
      const len = C * d.cant / total, seg = Math.max(len - 3, 1);
      svg += `<circle class="sg" data-i="${i}" cx="50" cy="50" r="${r}" fill="none" style="stroke:${d.color}" stroke-width="11" stroke-dasharray="${seg} ${C - seg}" stroke-dashoffset="${-off}" transform="rotate(-90 50 50)"/>`;
      off += len;
    });
    svg += `<text class="cp-dn__pc" x="50" y="50" text-anchor="middle" font-size="17"></text><text class="cp-dn__ct" x="50" y="61" text-anchor="middle" font-size="5.5"></text>`;
    el.innerHTML = `<div class="cp-dn"><svg viewBox="0 0 100 100">${svg}</svg><div class="cp-dl">${segmentos.map((d, i) => `<div data-i="${i}"><i style="background:${d.color}"></i><span title="${_cpEsc(d.nombre)}">${_cpEsc(d.nombre)}</span><small>${d.cant} · ${d.pct}%</small></div>`).join('')}</div></div>`;
    const sgs = el.querySelectorAll('circle.sg'), rows = el.querySelectorAll('.cp-dl > div');
    const pc = el.querySelector('.cp-dn__pc'), ct = el.querySelector('.cp-dn__ct');
    let cur = 0, pausa = false;
    const sel = (i) => {
      cur = i;
      sgs.forEach((c, k) => { c.setAttribute('stroke-width', k === i ? '14' : '10'); c.style.opacity = k === i ? '1' : '.35'; });
      rows.forEach((e, k) => e.classList.toggle('on', k === i));
      pc.textContent = segmentos[i].pct + '%'; pc.style.fill = segmentos[i].color;
      ct.textContent = segmentos[i].cant + (segmentos[i].cant === 1 ? ' consulta' : ' consultas');
    };
    sel(0);
    sgs.forEach(c => { c.onclick = () => sel(+c.dataset.i); });
    rows.forEach(e => { e.onclick = () => sel(+e.dataset.i); });
    el.onmouseenter = () => { pausa = true; }; el.onmouseleave = () => { pausa = false; };
    el._cpT = setInterval(() => { if (!el.isConnected) return clearInterval(el._cpT); if (!pausa && !document.hidden) sel((cur + 1) % segmentos.length); }, 3000);
    return;
  }

  // ────────────────────────────────────────────────
  // cp-top-cli: cliente con más consultas
  // ────────────────────────────────────────────────
  const conteo = {};
  datos.forEach(c => {
    const k = c.cliente || null;
    if (!k) return;
    conteo[k] = (conteo[k] || 0) + 1;
  });

  const sorted = Object.entries(conteo).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (sorted.length === 0) {
    el.innerHTML = '<div style="color:var(--text3);font-size:calc(13px*var(--fs,1));padding:8px 0">Sin datos para este período</div>';
    return;
  }

  const max = sorted[0][1];
  el.innerHTML = '<div class="cp-rk">' + sorted.map(([nombre, cant], i) => {
    const pct = Math.round((cant / max) * 100);
    return `<div class="cp-rr"><div class="cp-rr__l"><span><u class="${i < 3 ? 'p' : ''}">${i + 1}</u>${_cpEsc(nombre)}</span><b>${cant}</b></div><div class="cp-rr__tr"><div class="cp-rr__fl" style="width:${pct}%"></div></div></div>`;
  }).join('') + '</div>';
}

// ════════════════════════════════════════════════════════════════
// HISTORIAL — Período + asesor + búsqueda
// ════════════════════════════════════════════════════════════════

// Cambia el período activo del historial
function setCpHistPeriodo(periodo, btn) {
  _cpHist.periodo = periodo;
  _cpHist.offset  = 0;
  _cpHistPage     = 5; // resetear paginación al cambiar período
  if (btn) {
    btn.closest('div').querySelectorAll('.cp-hist-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  }
  _cpUpdateHistNav();
  renderCpHistorial();
}

// Navega al período anterior/siguiente del historial
function cpHistNav(dir) {
  if (_cpHist.periodo === 'todo') return;
  const nuevoOffset = _cpHist.offset + dir;
  if (nuevoOffset > 0) return; // no ir al futuro
  _cpHist.offset = nuevoOffset;
  _cpHistPage    = 5; // resetear paginación al navegar
  _cpUpdateHistNav();
  renderCpHistorial();
}

// Carga las siguientes 5 consultas
function cpHistCargarMas() {
  _cpHistPage += 5;
  renderCpHistorial();
}

// Llamado desde oninput/onchange del buscador y filtro de asesor — resetea la página
function cpHistFiltroChange() {
  _cpHistPage = 5;
  renderCpHistorial();
}

// Actualiza la etiqueta y el estado del botón "siguiente" del historial
function _cpUpdateHistNav() {
  const { periodo, offset } = _cpHist;
  const labelEl = document.getElementById('cp-hist-period-label');
  const nextBtn = document.getElementById('cp-hist-nav-next');
  const prevBtn = document.getElementById('cp-hist-nav-prev');
  const navRow  = document.getElementById('cp-hist-nav-row');

  const esTodo = periodo === 'todo';
  if (navRow)  navRow.style.display  = esTodo ? 'none' : 'flex';
  if (labelEl) labelEl.textContent   = _cpPeriodLabel(periodo, offset);
  if (nextBtn) nextBtn.disabled      = (offset >= 0);
  if (prevBtn) prevBtn.disabled      = false;
}

function renderCpHistorial() {
  const cont    = document.getElementById('cp-historial');
  const countEl = document.getElementById('cp-hist-count');
  if (!cont) return;

  const all     = _cpTodas();
  const buscar  = (document.getElementById('cp-buscar')?.value || '').trim().toLowerCase();
  const asesorF = document.getElementById('cp-filtro-asesor')?.value || '';

  // Filtrar por período
  let filtradas = _cpFilterPeriod(_cpHist.periodo, _cpHist.offset);

  // Filtrar por búsqueda de texto
  if (buscar) filtradas = filtradas.filter(c =>
    (c.cliente     || '').toLowerCase().includes(buscar) ||
    (c.categoria   || '').toLowerCase().includes(buscar) ||
    (c.subtema     || '').toLowerCase().includes(buscar) ||
    (c.descripcion || '').toLowerCase().includes(buscar)
  );

  // Filtrar por asesor
  if (asesorF) filtradas = filtradas.filter(c => c.asesor === asesorF);

  // Ordenar más nueva primero
  filtradas = [...filtradas].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  if (countEl) {
    const totalLabel = all.length !== filtradas.length ? ` de ${all.length}` : '';
    countEl.textContent = `${filtradas.length}${totalLabel} consulta${filtradas.length !== 1 ? 's' : ''}`;
  }

  if (filtradas.length === 0) {
    cont.innerHTML = '<div style="text-align:center;color:var(--text3);padding:32px 0;font-size:calc(13px*var(--fs,1))">Sin resultados para este período</div>';
    return;
  }

  // Paginar: solo mostrar las primeras _cpHistPage consultas
  const visible  = filtradas.slice(0, _cpHistPage);
  const hayMas   = filtradas.length > _cpHistPage;

  // Agrupar por día (clave ISO para preservar orden)
  const grupos      = {};
  const gruposOrder = [];
  visible.forEach(c => {
    const d   = new Date(c.timestamp);
    const iso = d.toISOString().slice(0, 10);
    const lbl = d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (!grupos[iso]) { grupos[iso] = { label: lbl, items: [] }; gruposOrder.push(iso); }
    grupos[iso].items.push(c);
  });

  const listHTML = gruposOrder.map((iso) => {
    const { label, items } = grupos[iso];
    const labelCap = label.charAt(0).toUpperCase() + label.slice(1);
    return `
      <div class="cp-dt"><span class="c">${labelCap}</span><i></i><small>${items.length} consulta${items.length !== 1 ? 's' : ''}</small></div>
      ${items.map(c => _cpRenderRow(c)).join('')}`;
  }).join('');

  const btnMas = hayMas
    ? `<div style="text-align:center;padding:12px 0">
         <button onclick="cpHistCargarMas()"
           style="border:1px solid var(--border2);background:transparent;color:var(--text2);
                  font-size:calc(13px*var(--fs,1));font-family:inherit;padding:7px 20px;border-radius:8px;cursor:pointer">
           Cargar más
           <span style="color:var(--text3);font-size:calc(12px*var(--fs,1))">(${filtradas.length - _cpHistPage} restantes)</span>
         </button>
       </div>`
    : '';

  cont.innerHTML = listHTML + btnMas;
}

// ── Render de una fila de consulta ──
function _cpRenderRow(c) {
  const hora = new Date(c.timestamp).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const cat  = [c.categoria, c.subtema].filter(Boolean).join(' › ') || '—';
  const meta = [];
  if (c.repetida === 'si') meta.push('Repetida');
  if (c.remota) meta.push('Remota');
  if (c.tiempo) meta.push(typeof fmtHHMM === 'function' ? fmtHHMM(c.tiempo) : parseFloat(c.tiempo).toFixed(2) + 'h');
  return `
    <div class="cp-hi" onclick="_cpAbrirDetalle('${c.id}')">
      <div class="h">${hora}</div>
      <div class="b">
        <div class="t1"><b>${_cpEsc(c.cliente || '—')}</b><em>${_cpEsc(cat)}</em>${meta.length ? `<small>${meta.join(' · ')}</small>` : ''}</div>
        ${c.descripcion ? `<p>${_cpEsc(c.descripcion)}</p>` : ''}
        <div class="a">${_cpEsc(c.asesor || '—')}${c.contacto ? ` · <b>${_cpEsc(c.contacto)}</b>` : ''}</div>
      </div>
      <svg class="go" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>
    </div>`;
}

// ════════════════════════════════════════════════════════════════
// MODAL DETALLE DE CONSULTA
// ════════════════════════════════════════════════════════════════

function _cpAbrirDetalle(id) {
  const c = (typeof consultas !== 'undefined') ? consultas.find(x => x.id == id) : null;
  if (!c) return;

  // Buscar solución asociada si hay solucionId
  let solTitulo = null;
  let solPasos  = [];
  if (c.solucionId && typeof soluciones !== 'undefined') {
    const sol = soluciones.find(s => s.id === c.solucionId);
    if (sol) {
      solTitulo = sol.titulo;
      solPasos  = Array.isArray(sol.pasos) ? sol.pasos : [];
    }
  }

  const fecha = new Date(c.timestamp).toLocaleString('es-AR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false
  });
  const fechaCap = fecha.charAt(0).toUpperCase() + fecha.slice(1);

  const cat = [c.categoria, c.subtema].filter(Boolean).join(' › ') || '—';

  const tipoLabels = {
    soporte: '🎧 Soporte',
    programacion: '🐛 Programación',
    comercial: '💼 Comercial',
    programacion_interna: '💻 Programación interna',
    implementacion: '🚀 Implementación',
  };
  const tipoLabel = tipoLabels[c.tipoConsulta] || c.tipoConsulta || '—';

  // HTML del modal (mismo diseño que el detalle de consulta del portal de clientes)
  const overlay = document.createElement('div');
  overlay.id = 'cp-detalle-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:3000;background:rgba(8,8,12,0.62);display:flex;align-items:center;justify-content:center;padding:16px;';
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) cerrarDetalleConsulta(); });

  const tile = (k, v) => v ? `<div class="gx-ti"><small>${k}</small><b>${v}</b></div>` : '';
  const tiempoTxt = c.tiempo ? (typeof fmtHHMM === 'function' ? fmtHHMM(c.tiempo) : parseFloat(c.tiempo).toFixed(2) + 'h') : '';

  overlay.innerHTML = `
    <div class="gx-box" role="dialog" aria-modal="true">
      <button class="gx-x" type="button" onclick="cerrarDetalleConsulta()" aria-label="Cerrar">✕</button>
      <div class="gx-eb">${_cpEsc(c.cliente || '—')} · ${_cpEsc(fechaCap)}</div>
      <h2 class="gx-t">${_cpEsc(c.subtema || c.categoria || 'Consulta')}</h2>
      <div class="gx-ch">
        ${c.categoria ? `<span class="gx-chip">${_cpEsc(c.categoria)}</span>` : ''}
        <span class="gx-chip gx-chip--tipo">${_cpEsc(tipoLabel)}</span>
        ${c.repetida === 'si' ? '<span class="gx-chip gx-chip--rep">↻ Repetida</span>' : ''}
        ${c.remota ? '<span class="gx-chip">🖥 Conexión remota</span>' : ''}
      </div>
      <div class="gx-grid">
        ${tile('Consultó', c.contacto ? _cpEsc(c.contacto) : '—')}
        ${tile('Atendió', _cpEsc(c.asesor || '—'))}
        ${tile('Tiempo dedicado', tiempoTxt ? _cpEsc(tiempoTxt) : '—')}
      </div>
      ${c.descripcion ? `<div class="gx-sec"><h4>Detalle del problema</h4><p class="gx-tx">${_cpEsc(c.descripcion)}</p></div>` : ''}
      ${solTitulo ? `
      <div class="gx-sec"><h4>Solución utilizada</h4>
        <div class="gx-sol">
          ${solPasos.length
            ? `<ol class="gx-pasos">${solPasos.map(p => `<li>${_cpEsc(p)}</li>`).join('')}</ol>`
            : `<p class="gx-tx" style="color:var(--text)">${_cpEsc(solTitulo)}</p>`}
        </div>
      </div>` : ''}
      <div class="gx-pie">
        <button id="cp-detalle-del-btn" class="gx-del" type="button" onclick="eliminarConsultaDesdeDetalle('${c.id}')">🗑 Eliminar consulta</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  // Cerrar con Escape
  overlay._onKey = (e) => { if (e.key === 'Escape') cerrarDetalleConsulta(); };
  document.addEventListener('keydown', overlay._onKey);
}

function cerrarDetalleConsulta() {
  const overlay = document.getElementById('cp-detalle-overlay');
  if (!overlay) return;
  if (overlay._onKey) document.removeEventListener('keydown', overlay._onKey);
  overlay.remove();
}

async function eliminarConsultaDesdeDetalle(id) {
  if (!confirm('¿Seguro que querés eliminar esta consulta? Esta acción no se puede deshacer.')) return;
  _cpConfirmarEliminacion(id);
}

async function _cpConfirmarEliminacion(id) {
  const btn = document.getElementById('cp-detalle-del-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Eliminando...'; }

  try {
    await eliminarConsultaDB(id); // borra y descuenta el uso de la solución asociada
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = '🗑 Eliminar consulta'; btn.onclick = () => eliminarConsultaDesdeDetalle(id); }
    if (typeof toast === 'function') toast('No se pudo eliminar. Intentá de nuevo.');
    return;
  }

  // Quitar del array global
  if (typeof consultas !== 'undefined') {
    consultas = consultas.filter(c => c.id != id);
  }

  cerrarDetalleConsulta();

  // Refrescar vistas
  if (typeof refreshPanelMetrics === 'function')    refreshPanelMetrics();
  if (typeof renderClientes === 'function')         renderClientes();
  if (typeof refreshConsultasPage === 'function')   refreshConsultasPage();

  if (typeof toast === 'function') toast('Consulta eliminada');
}

// ════════════════════════════════════════════════════════════════
// MÉTRICAS SUPERIORES (cards hoy / mes / año / promedio)
// ════════════════════════════════════════════════════════════════

function _cpRefreshMetricas() {
  const all   = _cpTodas();
  const ahora = new Date();
  const hoy   = new Date(ahora); hoy.setHours(0, 0, 0, 0);
  const man   = new Date(hoy);   man.setDate(man.getDate() + 1);

  const deHoy  = all.filter(c => { const t = new Date(c.timestamp); return t >= hoy && t < man; });
  const desMes = _cpFilterPeriod('mes', _cpMesOffset);

  // Días para el promedio: si es el mes actual, los transcurridos hasta hoy;
  // si es un mes pasado (ya cerrado), el total de días de ese mes.
  const totalMesesSel = ahora.getFullYear() * 12 + ahora.getMonth() + _cpMesOffset;
  const yearSel  = Math.floor(totalMesesSel / 12);
  const monthSel = ((totalMesesSel % 12) + 12) % 12;
  const diasDelMes = _cpMesOffset === 0 ? ahora.getDate() : new Date(yearSel, monthSel + 1, 0).getDate();
  const promDia = diasDelMes > 0 ? (desMes.length / diasDelMes).toFixed(1) : '0';
  const repMes  = desMes.filter(c => c.repetida === 'si').length;
  const pctRep  = desMes.length > 0 ? Math.round(repMes / desMes.length * 100) : 0;

  // Top cliente del mes seleccionado
  const conteoCli = {};
  desMes.forEach(c => { if (c.cliente) conteoCli[c.cliente] = (conteoCli[c.cliente] || 0) + 1; });
  const topCliEntries = Object.entries(conteoCli).sort((a, b) => b[1] - a[1]);
  const topCliNombre  = topCliEntries.length > 0 ? topCliEntries[0][0] : null;
  const topCliCant    = topCliEntries.length > 0 ? topCliEntries[0][1] : 0;

  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('cp-hoy',     deHoy.length);
  set('cp-hoy-sub', deHoy.length === 1 ? 'consulta' : 'consultas');
  set('cp-mes',     desMes.length);
  const subMes = document.getElementById('cp-mes-sub');
  if (subMes) {
    subMes.textContent = `${pctRep}% repetidas`;
    subMes.style.color = pctRep <= 20 ? 'var(--green)' : pctRep <= 35 ? 'var(--amber)' : 'var(--red,#c0392b)';
  }
  // Card top cliente del mes
  const elNombre = document.getElementById('cp-top-mes-nombre');
  const elSub    = document.getElementById('cp-top-mes-sub');
  if (elNombre) elNombre.textContent = topCliNombre || '—';
  if (elSub) {
    const mesTexto = _cpMesOffset === 0 ? 'este mes' : 'ese mes';
    elSub.textContent = topCliNombre
      ? `${topCliCant} consulta${topCliCant !== 1 ? 's' : ''} ${mesTexto}`
      : 'sin datos aún';
  }
  set('cp-prom', promDia);

  // Consultas este año — solo consultas de clientes (excluye programación
  // interna, igual que el resto de esta sección; no depende del mes elegido).
  const desAnio = _cpFilterPeriod('anio', 0);
  set('cp-anio', desAnio.length);

  // cp-sub es texto fijo definido en el HTML, no se sobreescribe

  // Etiquetas dinámicas: "Este mes" / "Top cliente del mes" / "Prom. diario (mes)"
  // pasan a nombrar el mes elegido cuando no es el actual.
  const labelMesRaw = _cpPeriodLabel('mes', _cpMesOffset);
  const labelMes = labelMesRaw.charAt(0).toUpperCase() + labelMesRaw.slice(1);
  const esMesActual = _cpMesOffset === 0;
  const elLblMes  = document.getElementById('cp-mes-label');
  const elLblTop  = document.getElementById('cp-top-mes-label');
  const elLblProm = document.getElementById('cp-prom-label');
  if (elLblMes)  elLblMes.textContent  = esMesActual ? 'Este mes' : labelMes;
  if (elLblTop)  elLblTop.textContent  = esMesActual ? 'Top cliente del mes' : 'Top cliente — ' + labelMes;
  if (elLblProm) elLblProm.textContent = esMesActual ? 'Prom. diario (mes)' : 'Prom. diario — ' + labelMes;
}

// ────────── Selector de mes (Este mes / Top cliente / Promedio) ──────────

function navCpMes(dir) {
  const nuevo = _cpMesOffset + dir;
  if (nuevo > 0) return; // no ir al futuro
  _cpMesOffset = nuevo;
  _cpUpdateMesNav();
  _cpRefreshMetricas();
  _cpRenderMesSparkline();
  if (_cpVolPeriodo === 'mes') _cpRenderVolumenChart();
}

function _cpUpdateMesNav() {
  const label   = document.getElementById('cp-mes-nav-label');
  const nextBtn = document.getElementById('cp-mes-next');
  if (label) {
    const txt = _cpPeriodLabel('mes', _cpMesOffset);
    label.textContent = txt.charAt(0).toUpperCase() + txt.slice(1);
  }
  if (nextBtn) {
    nextBtn.disabled     = (_cpMesOffset >= 0);
    nextBtn.style.opacity = (_cpMesOffset >= 0) ? '0.35' : '1';
    nextBtn.style.cursor  = (_cpMesOffset >= 0) ? 'default' : 'pointer';
  }
}

// ════════════════════════════════════════════════════════════════
// GRÁFICO "VOLUMEN DE CONSULTAS" + sparkline de la card "Este mes"
// Datos reales (no de ejemplo): se agrupan por día/mes a partir del
// array global `consultas`, con el mismo criterio de _cpFilterPeriod
// (excluye programación interna).
// ════════════════════════════════════════════════════════════════

// Esta sección es solo de consultas de soporte a clientes. Se excluyen los
// registros internos (programacion_interna) y las horas de implementación
// (tipo 'implementacion': se guardan en `consultas` al cerrar un pendiente de
// implementación, pero no son consultas de soporte).
const _CP_TIPOS_EXCLUIDOS = ['programacion_interna', 'implementacion'];
function _cpTodas() {
  if (typeof consultas === 'undefined') return [];
  return consultas.filter(c => {
    const t = c.tipoConsulta || c.tipo_consulta;
    return !_CP_TIPOS_EXCLUIDOS.includes(t);
  });
}

function _cpDateKey(d) {
  // Clave YYYY-MM-DD en hora local (evita corrimientos de zona horaria de toISOString)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function setCpVolPeriodo(periodo) {
  _cpVolPeriodo = periodo;
  ['semana', 'mes', 'anio'].forEach(p => {
    const btn = document.getElementById('cp-vol-btn-' + p);
    if (btn) btn.classList.toggle('active', p === periodo);
  });
  _cpRenderVolumenChart();
}

function _cpRenderVolumenChart() {
  const ctx = document.getElementById('cp-chart-volumen');
  if (!ctx) return;
  const todas = _cpTodas();
  const ahora = new Date();
  const hoyKey = _cpDateKey(ahora);

  let labels = [];
  let data = [];
  let todayIdx = -1;
  let titulo = 'Volumen de consultas';
  let sub = '';

  if (_cpVolPeriodo === 'semana') {
    const hoy0 = new Date(ahora); hoy0.setHours(0, 0, 0, 0);
    for (let i = 6; i >= 0; i--) {
      const d = new Date(hoy0); d.setDate(d.getDate() - i);
      const key = _cpDateKey(d);
      const count = todas.filter(c => _cpDateKey(new Date(c.timestamp)) === key).length;
      labels.push(['D', 'L', 'M', 'X', 'J', 'V', 'S'][d.getDay()] + ' ' + d.getDate());
      data.push(count);
      if (key === hoyKey) todayIdx = labels.length - 1;
    }
    titulo = 'Volumen de consultas — Últimos 7 días';
    sub = 'Últimos 7 días' + (todayIdx >= 0 ? ' · hoy destacado' : '');
  } else if (_cpVolPeriodo === 'anio') {
    const year = ahora.getFullYear();
    for (let m = 0; m < 12; m++) {
      const count = todas.filter(c => {
        const d = new Date(c.timestamp);
        return d.getFullYear() === year && d.getMonth() === m;
      }).length;
      const lbl = new Date(year, m, 1).toLocaleDateString('es-AR', { month: 'short' }).replace('.', '');
      labels.push(lbl.charAt(0).toUpperCase() + lbl.slice(1));
      data.push(count);
      if (m === ahora.getMonth()) todayIdx = m;
    }
    titulo = 'Volumen de consultas — ' + year;
    sub = 'Enero – diciembre' + (todayIdx >= 0 ? ' · mes actual destacado' : '');
  } else {
    // 'mes' — sigue al selector de mes de arriba (_cpMesOffset)
    const totalMeses  = ahora.getFullYear() * 12 + ahora.getMonth() + _cpMesOffset;
    const year         = Math.floor(totalMeses / 12);
    const month        = ((totalMeses % 12) + 12) % 12;
    const esMesActual  = _cpMesOffset === 0;
    const diasEnMes    = new Date(year, month + 1, 0).getDate();
    const ultimoDia    = esMesActual ? ahora.getDate() : diasEnMes;
    for (let dia = 1; dia <= ultimoDia; dia++) {
      const count = todas.filter(c => {
        const d = new Date(c.timestamp);
        return d.getFullYear() === year && d.getMonth() === month && d.getDate() === dia;
      }).length;
      labels.push(String(dia));
      data.push(count);
      if (_cpDateKey(new Date(year, month, dia)) === hoyKey) todayIdx = dia - 1;
    }
    const mesLabelRaw = new Date(year, month, 1).toLocaleDateString('es-AR', { month: 'long' });
    const mesLabel    = mesLabelRaw.charAt(0).toUpperCase() + mesLabelRaw.slice(1);
    titulo = 'Volumen de consultas — ' + mesLabel;
    sub = `Días 1–${ultimoDia}` + (todayIdx >= 0 ? ' · hoy destacado' : '');
  }

  const elTitulo = document.getElementById('cp-vol-titulo');
  const elSub    = document.getElementById('cp-vol-sub');
  if (elTitulo) elTitulo.textContent = titulo;
  if (elSub)    elSub.textContent    = sub;

  const accentColor = (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '').trim() || '#2d2d8e';
  const pointBg     = data.map((_, i) => i === todayIdx ? accentColor : '#2a2628');
  const pointRadius = data.map((_, i) => i === todayIdx ? 5.5 : (data.length <= 14 ? 3 : 0));
  const pointHover  = data.map((_, i) => i === todayIdx ? 6 : 4);

  // Estilo del rediseño: degradé bajo la línea, grilla punteada y etiqueta "N hoy" sobre el punto destacado
  const _oscuro = document.documentElement.getAttribute('data-theme') === 'dark';
  const _txt = _oscuro ? '#8d837d' : 'rgba(35,30,34,.55)', _grid = _oscuro ? 'rgba(255,255,255,.08)' : 'rgba(35,30,34,.1)';
  const _relleno = (c) => { const a = c.chart.chartArea; if (!a) return accentColor + '33'; const g = c.chart.ctx.createLinearGradient(0, a.top, 0, a.bottom); g.addColorStop(0, accentColor + '52'); g.addColorStop(1, accentColor + '00'); return g; };
  if (!_cpChartVolumen) {
    const _plugTag = {
      id: 'cpTag',
      afterDatasetsDraw(ch) {
        const i = ch._cpHoy; if (i == null || i < 0) return;
        const p = ch.getDatasetMeta(0).data[i]; if (!p) return;
        const { ctx: x } = ch, txt = ch.data.datasets[0].data[i] + (ch._cpEsAnio ? '' : ' hoy');
        x.save(); x.font = '600 11px sans-serif'; const w = x.measureText(txt).width + 22;
        let bx = p.x - w / 2; const max = ch.chartArea.right + 10 - w; if (bx > max) bx = max;
        const by = p.y - 34;
        x.fillStyle = document.documentElement.getAttribute('data-theme') === 'dark' ? '#f6f1ec' : '#231e22';
        x.beginPath(); x.roundRect(bx, by, w, 22, 11); x.fill();
        x.fillStyle = document.documentElement.getAttribute('data-theme') === 'dark' ? '#1c1a1c' : '#fff'; x.textAlign = 'center'; x.fillText(txt, bx + w / 2, by + 15);
        x.restore();
      },
    };
    _cpChartVolumen = new Chart(ctx, {
      plugins: [_plugTag],
      type: 'line',
      data: {
        labels: [],
        datasets: [{
          data: [],
          borderColor: accentColor,
          backgroundColor: _relleno,
          fill: true,
          tension: 0.4,
          borderWidth: 2.5,
          pointBackgroundColor: [],
          pointBorderColor: accentColor,
          pointBorderWidth: 2,
          pointRadius: [],
          pointHoverRadius: [],
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 30, right: 10 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(22,19,23,.92)', borderColor: 'rgba(255,255,255,.2)', borderWidth: .5, padding: 10, cornerRadius: 10, displayColors: false,
            callbacks: {
              label: (item) => item.parsed.y + (item.parsed.y === 1 ? ' consulta' : ' consultas')
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true, grace: '8%',
            grid: { color: () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'rgba(255,255,255,.08)' : 'rgba(35,30,34,.1)'), drawTicks: false },
            border: { display: false, dash: [3, 5] },
            ticks: { color: () => (document.documentElement.getAttribute('data-theme') === 'dark' ? '#8d837d' : 'rgba(35,30,34,.55)'), font: { size: 10.5 }, maxTicksLimit: 5, precision: 0, padding: 8 }
          },
          x: { grid: { display: false }, border: { display: false }, ticks: { color: () => (document.documentElement.getAttribute('data-theme') === 'dark' ? '#8d837d' : 'rgba(35,30,34,.55)'), font: { size: 10.5 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } }
        }
      }
    });
  }

  _cpChartVolumen.data.labels                          = labels;
  _cpChartVolumen.data.datasets[0].data                 = data;
  _cpChartVolumen.data.datasets[0].borderColor          = accentColor;
  _cpChartVolumen.data.datasets[0].backgroundColor      = _relleno;
  _cpChartVolumen._cpHoy = todayIdx; _cpChartVolumen._cpEsAnio = (_cpVolPeriodo === 'anio');
  _cpChartVolumen.data.datasets[0].pointBorderColor     = accentColor;
  _cpChartVolumen.data.datasets[0].pointBackgroundColor = pointBg;
  _cpChartVolumen.data.datasets[0].pointRadius          = pointRadius;
  _cpChartVolumen.data.datasets[0].pointHoverRadius     = pointHover;
  _cpChartVolumen.update();
}

// Mini gráfico de tendencia dentro de la card "Este mes" (días 1..hoy,
// o el mes completo si es un mes cerrado).
function _cpRenderMesSparkline() {
  const ctx = document.getElementById('cp-mes-sparkline');
  if (!ctx) return;
  const todas = _cpTodas();
  const ahora = new Date();

  const totalMeses = ahora.getFullYear() * 12 + ahora.getMonth() + _cpMesOffset;
  const year        = Math.floor(totalMeses / 12);
  const month       = ((totalMeses % 12) + 12) % 12;
  const esMesActual = _cpMesOffset === 0;
  const diasEnMes   = new Date(year, month + 1, 0).getDate();
  const ultimoDia   = esMesActual ? Math.max(ahora.getDate(), 1) : diasEnMes;

  const data = [];
  for (let dia = 1; dia <= ultimoDia; dia++) {
    const count = todas.filter(c => {
      const d = new Date(c.timestamp);
      return d.getFullYear() === year && d.getMonth() === month && d.getDate() === dia;
    }).length;
    data.push(count);
  }
  if (data.length === 0) data.push(0);

  const greenColor = document.documentElement.getAttribute('data-theme') === 'dark' ? '#bdb2ab' : 'rgba(35,30,34,.5)';

  if (!_cpChartSparkline) {
    _cpChartSparkline = new Chart(ctx, {
      type: 'line',
      data: {
        labels: data.map((_, i) => i),
        datasets: [{
          data,
          borderColor: greenColor,
          backgroundColor: 'transparent',
          borderWidth: 1.5,
          tension: 0.35,
          pointRadius: 0,
        }]
      },
      options: {
        responsive: false,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: { x: { display: false }, y: { display: false } },
      }
    });
  } else {
    _cpChartSparkline.data.labels             = data.map((_, i) => i);
    _cpChartSparkline.data.datasets[0].data   = data;
    _cpChartSparkline.data.datasets[0].borderColor = greenColor;
    _cpChartSparkline.update();
  }
}

// ════════════════════════════════════════════════════════════════
// RENDER COMPLETO
// ════════════════════════════════════════════════════════════════

function renderConsultasPage() {
  if (!document.getElementById('cp-hoy')) return;
  _cpUpdateMesNav();
  _cpRefreshMetricas();
  _cpRenderMesSparkline();
  _cpRenderVolumenChart();
  _cpUpdateRankingNav('cp-top-cli');
  _cpUpdateRankingNav('cp-top-cat');
  _cpUpdateRankingNav('cp-top-tiempo');
  _cpUpdateRankingNav('cp-top-rep');
  renderCpRanking('cp-top-cli');
  renderCpRanking('cp-top-cat');
  renderCpRanking('cp-top-tiempo');
  renderCpRanking('cp-top-rep');
  _cpUpdateHistNav();
  renderCpHistorial();
}

// ════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════

function _cpEsc(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ════════════════════════════════════════════════════════════════
// CSS
// ════════════════════════════════════════════════════════════════

(function () {
  if (document.getElementById('cp-styles')) return;
  const s = document.createElement('style');
  s.id = 'cp-styles';
  s.textContent = `
    .cp-range-btn, .cp-hist-btn {
      padding: 4px 10px; font-size: calc(12px*var(--fs,1)); font-family: inherit;
      border: none; cursor: pointer; background: transparent; color: var(--text2);
      transition: background .12s, color .12s;
    }
    .cp-range-btn.active, .cp-hist-btn.active {
      background: var(--accent); color: #fff; font-weight: 500;
    }
    .cp-nav-btn {
      border: 1px solid var(--border2); background: transparent; color: var(--text2);
      border-radius: 6px; padding: 3px 8px; font-size: calc(13px*var(--fs,1)); cursor: pointer;
      transition: background .12s;
    }
    .cp-nav-btn:hover:not(:disabled) { background: var(--surface2); }
    .cp-nav-btn:disabled { opacity: 0.35; cursor: default; }
    .cp-period-label {
      font-size: calc(12px*var(--fs,1)); color: var(--text3); font-weight: 500; min-width: 120px; text-align: center;
    }
  `;
  document.head.appendChild(s);
})();

window.addEventListener('app-ready', () => {
  renderConsultasPage();
});

// Llamada desde consultas.js cuando cambia el array global `consultas`
function refreshConsultasPage() {
  renderConsultasPage();
}
