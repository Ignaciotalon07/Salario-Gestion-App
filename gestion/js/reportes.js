// ════════════════════════════════════
// REPORTES
// Reportes de consultas por período (este mes hasta hoy / un mes específico /
// un trimestre / un año completo) y opcionalmente filtrados por cliente. Muestra todo en
// pantalla (métricas, gráficos, detalle) y permite exportar a Excel/PDF.
//
// Lee del array global `consultas` (cargado por consultas.js desde Supabase),
// no requiere ninguna tabla ni migración nueva.
// ════════════════════════════════════

const REP_TIPO_LABELS = {
  soporte:               'Soporte',
  programacion:          'Programación',
  comercial:             'Comercial',
  programacion_interna:  'Programación interna',
  implementacion:        'Implementación',
};

// Último reporte generado (para poder exportarlo sin volver a calcular)
let _repUltimoReporte = null;

// Instancias de Chart.js de esta sección (se crean una sola vez)
let _repChartCategorias = null;
let _repChartAsesores   = null;

// ────────── Filtros ──────────

// Popula el select de clientes y el de años. Se llama cada vez que se entra
// a la sección (desde nav.js) para que el listado de clientes esté al día.
function initReportesFiltros() {
  const selCliente = document.getElementById('rep-cliente');
  if (selCliente) {
    const valorActual = selCliente.value;
    const lista = (typeof clientes !== 'undefined' ? clientes : [])
      .slice()
      .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
    selCliente.innerHTML = '<option value="">Todos los clientes</option>' +
      lista.map(c => `<option value="${escapeHtmlPanel(c.nombre)}">${escapeHtmlPanel(c.nombre)}</option>`).join('');
    if (valorActual) selCliente.value = valorActual;
  }

  const selAnio = document.getElementById('rep-anio');
  if (selAnio && selAnio.options.length === 0) {
    const anioActual = new Date().getFullYear();
    const anios = [];
    for (let y = anioActual; y >= anioActual - 4; y--) anios.push(y);
    selAnio.innerHTML = anios.map(y => `<option value="${y}">${y}</option>`).join('');
  }

  // Trimestre: por defecto el que está en curso
  const selTrim = document.getElementById('rep-trim');
  if (selTrim && !selTrim.dataset.init) {
    selTrim.value = String(Math.floor(new Date().getMonth() / 3) + 1);
    selTrim.dataset.init = '1';
  }

  const inputMes = document.getElementById('rep-mes');
  if (inputMes && !inputMes.value) {
    const ahora = new Date();
    inputMes.value = ahora.getFullYear() + '-' + String(ahora.getMonth() + 1).padStart(2, '0');
  }
}

// Muestra/oculta los selectores de mes o año según el período elegido
function onCambioPeriodoReporte() {
  const periodo  = document.getElementById('rep-periodo').value;
  const mesWrap  = document.getElementById('rep-mes-wrap');
  const anioWrap = document.getElementById('rep-anio-wrap');
  const trimWrap = document.getElementById('rep-trim-wrap');
  if (mesWrap)  mesWrap.style.display  = periodo === 'mes_cerrado' ? 'flex' : 'none';
  // El año se elige tanto para "un trimestre" como para "un año completo"
  if (anioWrap) anioWrap.style.display = (periodo === 'anio' || periodo === 'trimestre') ? 'flex' : 'none';
  if (trimWrap) trimWrap.style.display = periodo === 'trimestre'   ? 'flex' : 'none';
}

// Devuelve { desde: Date, hasta: Date, label: string } según el período elegido,
// o null si falta un dato (ej: no eligió mes)
function _repRango() {
  const periodo = document.getElementById('rep-periodo').value;

  if (periodo === 'mes_cerrado') {
    const val = document.getElementById('rep-mes').value; // "2026-09"
    if (!val) return null;
    const [y, m] = val.split('-').map(Number);
    const desde  = new Date(y, m - 1, 1, 0, 0, 0);
    const hasta  = new Date(y, m, 0, 23, 59, 59);
    const label  = desde.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
    return { desde, hasta, finNatural: hasta, label: label.charAt(0).toUpperCase() + label.slice(1) };
  }

  if (periodo === 'trimestre') {
    const y = parseInt(document.getElementById('rep-anio').value, 10);
    const q = parseInt(document.getElementById('rep-trim').value, 10); // 1..4
    if (!y || !q) return null;
    const mesIni = (q - 1) * 3;
    const desde = new Date(y, mesIni, 1, 0, 0, 0);
    let hasta   = new Date(y, mesIni + 3, 0, 23, 59, 59);
    const finNatural = new Date(hasta);
    const NOMBRES = ['1.er', '2.º', '3.er', '4.º'];
    const MESES   = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const rangoTxt = `${MESES[mesIni]} a ${MESES[mesIni + 2]}`;
    let enCurso = false;
    const ahora = new Date();
    if (ahora >= desde && ahora < hasta) { hasta = ahora; enCurso = true; }
    return {
      desde, hasta, finNatural,
      label: `${NOMBRES[q - 1]} trimestre ${y} (${rangoTxt})${enCurso ? ' — hasta hoy' : ''}`,
      labelNarr: `el ${NOMBRES[q - 1]} trimestre de ${y} (${rangoTxt})`,
    };
  }

  if (periodo === 'anio') {
    const y = parseInt(document.getElementById('rep-anio').value, 10);
    if (!y) return null;
    const desde = new Date(y, 0, 1, 0, 0, 0);
    const hasta = new Date(y, 11, 31, 23, 59, 59);
    return { desde, hasta, finNatural: hasta, label: 'Año ' + y };
  }

  // mes_actual: desde el 1° del mes en curso hasta hoy
  const ahora = new Date();
  const desde = new Date(ahora.getFullYear(), ahora.getMonth(), 1, 0, 0, 0);
  const label = desde.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  const finNaturalMes = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0, 23, 59, 59);
  return { desde, hasta: ahora, finNatural: finNaturalMes, label: (label.charAt(0).toUpperCase() + label.slice(1)) + ' (hasta hoy)' };
}

// ────────── Generar reporte ──────────

function generarReporte() {
  const rango = _repRango();
  if (!rango) {
    alert('Elegí el mes, el trimestre o el año del reporte.');
    return;
  }

  const clienteFiltro = document.getElementById('rep-cliente').value;
  const todas = (typeof consultas !== 'undefined') ? consultas : [];

  const filtradas = todas
    .filter(c => {
      // Este reporte es pura y exclusivamente de clientes: afuera las horas
      // internas (programación interna) y cualquier registro sin cliente.
      if (c.tipoConsulta === 'programacion_interna' || c.tipo_consulta === 'programacion_interna') return false;
      if (!c.cliente) return false;
      const t = new Date(c.timestamp);
      if (t < rango.desde || t > rango.hasta) return false;
      if (clienteFiltro && c.cliente !== clienteFiltro) return false;
      return true;
    })
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  _repUltimoReporte = { rango, clienteFiltro, filtradas };

  const elEmpty     = document.getElementById('reportes-empty');
  const elResultado = document.getElementById('reportes-resultado');
  const elTitulo    = document.getElementById('rep-detalle-titulo');

  if (elTitulo) elTitulo.textContent = 'Detalle' + (clienteFiltro ? ' — ' + clienteFiltro : ' — Todos los clientes');

  if (filtradas.length === 0) {
    if (elEmpty) {
      elEmpty.textContent = 'No hay consultas registradas en ese período' +
        (clienteFiltro ? ` para ${clienteFiltro}` : '') + '.';
      elEmpty.style.display = 'block';
    }
    if (elResultado) elResultado.style.display = 'none';
    return;
  }

  if (elEmpty)     elEmpty.style.display     = 'none';
  if (elResultado) elResultado.style.display = 'block';

  _repTablaLimit = REP_TABLA_PAGINA;
  _renderRepMetrics(filtradas, rango, clienteFiltro);
  _renderRepCharts(filtradas);
  _renderRepTabla(filtradas);
}

// Normaliza el label de categoría (clave corta → texto legible)
function _repCatLabel(categoria) {
  if (!categoria) return null;
  if (typeof CATS !== 'undefined' && CATS[categoria]) return CATS[categoria].label;
  return categoria;
}

// ────────── Métricas ──────────

function _renderRepMetrics(filtradas, rango, clienteFiltro) {
  const cont = document.getElementById('rep-metrics');
  if (!cont) return;

  const total     = filtradas.length;
  const minTotal  = sumaMinutos(filtradas);
  const repetidas = filtradas.filter(c => c.repetida === 'si').length;
  const pctRep    = total > 0 ? Math.round((repetidas / total) * 100) : 0;

  const porCategoria = {};
  filtradas.forEach(c => {
    const l = _repCatLabel(c.categoria);
    if (l) porCategoria[l] = (porCategoria[l] || 0) + 1;
  });
  const topCat = Object.entries(porCategoria).sort((a, b) => b[1] - a[1])[0];

  const porAsesor = {};
  filtradas.forEach(c => { if (c.asesor) porAsesor[c.asesor] = (porAsesor[c.asesor] || 0) + 1; });
  const topAsesor = Object.entries(porAsesor).sort((a, b) => b[1] - a[1])[0];

  const cards = [
    { label: 'Consultas',         value: total,                                   sub: rango.label },
    { label: 'Tiempo total',      value: minTotal > 0 ? fmtMinutos(minTotal) : '—', sub: 'del equipo' },
    { label: 'Repetidas',         value: pctRep + '%',                            sub: repetidas + ' de ' + total, size: 'narrow' },
    { label: 'Más consultado',    value: topCat ? topCat[0] : '—',                sub: topCat ? topCat[1] + ' consulta' + (topCat[1] !== 1 ? 's' : '') : '' },
    { label: 'Quién más atendió', value: topAsesor ? topAsesor[0] : '—',          sub: topAsesor ? topAsesor[1] + ' consulta' + (topAsesor[1] !== 1 ? 's' : '') : '' },
  ];

  if (!clienteFiltro) {
    const clientesDistintos = new Set(filtradas.map(c => c.cliente).filter(Boolean)).size;
    cards.push({ label: 'Clientes atendidos', value: clientesDistintos, sub: 'distintos en el período' });

    const topCliente = _repPorCliente(filtradas)[0];
    cards.push({
      label: 'Cliente que más consultó',
      value: topCliente ? topCliente[0] : '—',
      sub: topCliente ? topCliente[1].count + ' consulta' + (topCliente[1].count !== 1 ? 's' : '') : '',
      size: 'wide',
    });
  }

  cont.innerHTML = cards.map(c => `
    <div class="metric-card${c.size ? ' metric-card--' + c.size : ''}">
      <div class="metric-label">${escapeHtmlPanel(c.label)}</div>
      <div class="metric-value${/^[\d\s.,%hmin—]+$/i.test(String(c.value)) ? '' : ' metric-value--txt'}">${escapeHtmlPanel(String(c.value))}</div>
      <div class="metric-sub">${escapeHtmlPanel(c.sub || '')}</div>
    </div>`).join('');
}

// ────────── Gráficos ──────────

function _renderRepCharts(filtradas) {
  // Por categoría
  const porCategoria = {};
  filtradas.forEach(c => {
    const l = _repCatLabel(c.categoria);
    if (l) porCategoria[l] = (porCategoria[l] || 0) + 1;
  });
  const catSorted = Object.entries(porCategoria).sort((a, b) => b[1] - a[1]);

  const COLORES_CATEGORIAS = ['#2d2d8e', '#c0392b', '#2d6a2d', '#b45309', '#1a5fa5', '#7c3aed', '#0d9488', '#be185d', '#5f5e5a', '#65a30d'];

  // Dona monocromática (naranja → marrón) que rota sola cada 3 s; se pausa con el mouse
  const host = document.getElementById('rep-donut');
  if (host) {
    clearInterval(host._repT);
    const total = catSorted.reduce((a, e) => a + e[1], 0);
    const TONOS = ['#ec6a2c', '#e07a3e', '#c9743f', '#a8643c', '#8c5a40', '#76574a', '#66554f', '#5a4f4a', '#504945', '#47423f'];
    const datos = catSorted.map((e, i) => ({ n: e[0], v: e[1], p: Math.round(e[1] / total * 100), c: TONOS[Math.min(i, TONOS.length - 1)] }));
    const r = 36, C = 2 * Math.PI * r;
    let off = 0, svg = `<circle cx="50" cy="50" r="${r}" fill="none" class="rep-dn__bg" stroke-width="11"/>`;
    datos.forEach((d, i) => {
      const len = C * d.v / total, seg = Math.max(len - 2.5, 0.8);
      svg += `<circle class="sg" data-i="${i}" cx="50" cy="50" r="${r}" fill="none" style="stroke:${d.c}" stroke-width="11" stroke-dasharray="${seg} ${C - seg}" stroke-dashoffset="${-off}" transform="rotate(-90 50 50)"/>`;
      off += len;
    });
    svg += `<text class="rep-dn__pc" x="50" y="50" text-anchor="middle" font-size="17"></text><text class="rep-dn__ct" x="50" y="61" text-anchor="middle" font-size="5.5"></text>`;
    host.innerHTML = `<svg viewBox="0 0 100 100">${svg}</svg><div class="rep-dl">${datos.map((d, i) => `<div data-i="${i}"><i style="background:${d.c}"></i><span>${escapeHtmlPanel(d.n)}</span><small>${d.v} · ${d.p}%</small></div>`).join('')}</div>`;
    const sgs = host.querySelectorAll('circle.sg'), rows = host.querySelectorAll('.rep-dl > div');
    const pc = host.querySelector('.rep-dn__pc'), ct = host.querySelector('.rep-dn__ct');
    let cur = 0, pausa = false;
    const sel = (i) => {
      cur = i;
      sgs.forEach((c, k) => { c.setAttribute('stroke-width', k === i ? '14' : '10'); c.style.opacity = k === i ? '1' : '.4'; });
      rows.forEach((e, k) => e.classList.toggle('on', k === i));
      pc.textContent = datos[i].p + '%'; pc.style.fill = datos[i].c === '#ec6a2c' ? '#ec6a2c' : '#f4a070';
      ct.textContent = datos[i].v + (datos[i].v === 1 ? ' consulta' : ' consultas');
    };
    if (datos.length) {
      sel(0);
      sgs.forEach(c => { c.onclick = () => sel(+c.dataset.i); });
      rows.forEach(e => { e.onclick = () => sel(+e.dataset.i); });
      host.onmouseenter = () => { pausa = true; }; host.onmouseleave = () => { pausa = false; };
      host._repT = setInterval(() => { if (!host.isConnected) return clearInterval(host._repT); if (!pausa && !document.hidden) sel((cur + 1) % datos.length); }, 3000);
    }
  }

  // Por asesor
  const porAsesor = {};
  filtradas.forEach(c => { if (c.asesor) porAsesor[c.asesor] = (porAsesor[c.asesor] || 0) + 1; });
  const asesorSorted = Object.entries(porAsesor).sort((a, b) => b[1] - a[1]);
  const COLORES_ASESORES = ['#c0392b', '#2d6a2d', '#b45309', '#1a5fa5', '#2d2d8e', '#5f5e5a'];

  const ctxAs = document.getElementById('rep-chart-asesores');
  if (ctxAs) {
    const _oscuro = () => document.documentElement.getAttribute('data-theme') === 'dark';
    const _txt = () => _oscuro() ? '#8d837d' : 'rgba(35,30,34,.55)';
    if (!_repChartAsesores) {
      const _vals = {
        id: 'repVals',
        afterDatasetsDraw(ch) {
          const { ctx } = ch, m = ch.getDatasetMeta(0), d = ch.data.datasets[0].data;
          ctx.save(); ctx.font = '600 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = _oscuro() ? '#f6f1ec' : '#231e22';
          m.data.forEach((b, i) => { if (d[i] > 0) ctx.fillText(d[i], b.x, b.y - 8); });
          ctx.restore();
        },
      };
      _repChartAsesores = new Chart(ctxAs, {
        type: 'bar',
        plugins: [_vals],
        data: { labels: [], datasets: [{ data: [], borderRadius: { topLeft: 10, topRight: 10 }, borderSkipped: 'bottom', maxBarThickness: 84,
          backgroundColor: (c) => {
            const a = c.chart.chartArea; if (!a) return '#ec6a2c';
            const d = c.chart.data.datasets[0].data, lider = d[c.dataIndex] === Math.max.apply(null, d);
            const g = c.chart.ctx.createLinearGradient(0, a.top, 0, a.bottom);
            if (lider) { g.addColorStop(0, '#ec6a2c'); g.addColorStop(1, 'rgba(236,106,44,.35)'); }
            else if (_oscuro()) { g.addColorStop(0, 'rgba(246,241,236,.55)'); g.addColorStop(1, 'rgba(246,241,236,.18)'); }
            else { g.addColorStop(0, 'rgba(35,30,34,.5)'); g.addColorStop(1, 'rgba(35,30,34,.12)'); }
            return g;
          } }] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 22 } },
          plugins: { legend: { display: false }, tooltip: { backgroundColor: 'rgba(22,19,23,.92)', borderColor: 'rgba(255,255,255,.2)', borderWidth: .5, padding: 10, cornerRadius: 10, displayColors: false } },
          scales: {
            y: { beginAtZero: true, grace: '8%', border: { display: false }, grid: { color: () => _oscuro() ? 'rgba(255,255,255,.08)' : 'rgba(35,30,34,.1)', drawTicks: false }, ticks: { color: _txt, font: { size: 10.5 }, maxTicksLimit: 5, precision: 0, padding: 8 } },
            x: { grid: { display: false }, border: { display: false }, ticks: { color: () => _oscuro() ? '#bdb2ab' : 'rgba(35,30,34,.7)', font: { size: 11 } } }
          }
        }
      });
    }
    _repChartAsesores.data.labels          = asesorSorted.map(e => e[0]);
    _repChartAsesores.data.datasets[0].data = asesorSorted.map(e => e[1]);
    _repChartAsesores.update();
  }
}

// ────────── Tabla de detalle ──────────

const REP_TABLA_PAGINA = 10;
let _repTablaLimit = REP_TABLA_PAGINA;
function repTablaVerMas() { _repTablaLimit += REP_TABLA_PAGINA; if (_repUltimoReporte) _renderRepTabla(_repUltimoReporte.filtradas); }

function _renderRepTabla(filtradas) {
  const tbody = document.getElementById('rep-tabla-body');
  if (!tbody) return;

  // Se muestran de a 10; "Ver más" suma otras 10. Excel y PDF siguen exportando todo.
  const visibles = filtradas.slice(0, _repTablaLimit);
  const resto = filtradas.length - visibles.length;
  const mas = document.getElementById('rep-tabla-mas');
  if (mas) mas.innerHTML = resto > 0
    ? `<button class="rep-mas" onclick="repTablaVerMas()">Ver más <span>(${Math.min(resto, REP_TABLA_PAGINA)} de ${resto} restantes)</span></button>`
    : `<div class="rep-mas-fin">${filtradas.length} consulta${filtradas.length !== 1 ? 's' : ''} en total</div>`;

  tbody.innerHTML = visibles.map(c => {
    const fecha     = new Date(c.timestamp).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const tipoLabel = REP_TIPO_LABELS[c.tipoConsulta] || c.tipoConsulta || '—';
    const catLabel  = [_repCatLabel(c.categoria), c.subtema].filter(Boolean).join(' › ') || '—';
    const tiempo    = c.tiempo ? fmtHHMM(c.tiempo) : '—';
    return `<tr class="rep-fila" onclick="_cpAbrirDetalle('${c.id}')" title="Ver el detalle de la consulta">
      <td data-label="Fecha">${escapeHtmlPanel(fecha)}</td>
      <td data-label="Cliente">${escapeHtmlPanel(c.cliente || '—')}</td>
      <td data-label="Asesor">${escapeHtmlPanel(c.asesor || '—')}</td>
      <td data-label="Tipo"><span class="rep-chip">${escapeHtmlPanel(tipoLabel)}</span></td>
      <td data-label="Categoría" class="rep-cat">${escapeHtmlPanel(catLabel)}</td>
      <td data-label="Descripción">${escapeHtmlPanel(c.descripcion || '—')}</td>
      <td data-label="Tiempo" class="rep-t">${escapeHtmlPanel(tiempo)}</td>
    </tr>`;
  }).join('');
}

// ────────── Exportar a Excel ──────────

function exportarReporteExcel() {
  if (!_repUltimoReporte || _repUltimoReporte.filtradas.length === 0) {
    alert('Generá un reporte primero.');
    return;
  }
  if (typeof XLSX === 'undefined') {
    alert('No se pudo cargar la librería de exportación a Excel. Revisá tu conexión e intentá de nuevo.');
    return;
  }

  const { rango, clienteFiltro, filtradas } = _repUltimoReporte;

  const detalle = filtradas.map(c => ({
    Fecha:          new Date(c.timestamp).toLocaleDateString('es-AR'),
    Cliente:        c.cliente || '',
    Asesor:         c.asesor || '',
    Tipo:           REP_TIPO_LABELS[c.tipoConsulta] || c.tipoConsulta || '',
    Categoria:      _repCatLabel(c.categoria) || '',
    Subtema:        c.subtema || '',
    Repetida:       c.repetida === 'si' ? 'Si' : 'No',
    Descripcion:    c.descripcion || '',
    'Tiempo (hs)':  c.tiempo ? fmtHHMM(c.tiempo) : ''
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detalle), 'Detalle');

  const porCategoria = {};
  const porAsesor    = {};
  filtradas.forEach(c => {
    const l = _repCatLabel(c.categoria);
    if (l) porCategoria[l] = (porCategoria[l] || 0) + 1;
    if (c.asesor) porAsesor[c.asesor] = (porAsesor[c.asesor] || 0) + 1;
  });
  const minTotal = sumaMinutos(filtradas);

  const resumen = [
    { Metrica: 'Periodo',           Valor: rango.label },
    { Metrica: 'Cliente',           Valor: clienteFiltro || 'Todos' },
    { Metrica: 'Total consultas',   Valor: filtradas.length },
    { Metrica: 'Tiempo total',      Valor: minTotal > 0 ? fmtMinutos(minTotal) : '—' },
    { Metrica: '', Valor: '' },
    { Metrica: 'Por categoria', Valor: '' },
    ...Object.entries(porCategoria).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ Metrica: k, Valor: v })),
    { Metrica: '', Valor: '' },
    { Metrica: 'Por asesor', Valor: '' },
    ...Object.entries(porAsesor).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ Metrica: k, Valor: v })),
  ];

  if (!clienteFiltro) {
    resumen.push(
      { Metrica: '', Valor: '' },
      { Metrica: 'Por tipo de consulta', Valor: '' },
      ..._repTiposTop(filtradas).map(([k, v]) => ({ Metrica: k, Valor: v })),
    );
  }

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumen), 'Resumen');

  // Hojas extra solo para el reporte de "Todos los clientes" — ranking y
  // clientes sin consultas en el período (mismas secciones que trae el PDF).
  if (!clienteFiltro) {
    const totalGeneral = filtradas.length;
    const ranking = _repPorCliente(filtradas).slice(0, 5).map(([nombre, d]) => ({
      Cliente: nombre,
      Consultas: d.count,
      '% del total': Math.round((d.count / totalGeneral) * 100) + '%',
      Tiempo: d.minutos > 0 ? fmtMinutos(d.minutos) : '—',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ranking), 'Top 5 soporte');

    const inactivos = _repClientesInactivos(filtradas).map(nombre => ({ Cliente: nombre }));
    if (inactivos.length > 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(inactivos), 'Sin consultas');
    }
  }

  const nombreArchivo = 'reporte_' +
    (clienteFiltro ? clienteFiltro.replace(/[^a-zA-Z0-9]/g, '_') + '_' : '') +
    rango.label.replace(/[^a-zA-Z0-9]/g, '_') + '.xlsx';
  XLSX.writeFile(wb, nombreArchivo);
}

// ────────── PDF — modal de notas ──────────
//
// Igual que el reporte semanal de Implementación: al tocar "Descargar PDF"
// se abre un modal chico para sumar una nota opcional antes de generar el
// archivo (no se genera directo al tocar el botón de la tabla).

function abrirModalReporteConsultas() {
  if (!_repUltimoReporte || _repUltimoReporte.filtradas.length === 0) {
    alert('Generá un reporte primero.');
    return;
  }
  const { rango, clienteFiltro } = _repUltimoReporte;
  const subEl = document.getElementById('repc-modal-sub');
  if (subEl) subEl.textContent = (clienteFiltro || 'Todos los clientes') + ' — ' + rango.label;
  const notasEl = document.getElementById('repc-notas');
  if (notasEl) notasEl.value = '';

  const modal = document.getElementById('modal-reporte-consultas');
  if (modal) { modal.style.display = 'flex'; document.body.style.overflow = 'hidden'; }
}

function cerrarModalReporteConsultas() {
  const modal = document.getElementById('modal-reporte-consultas');
  if (modal) { modal.style.display = 'none'; document.body.style.overflow = ''; }
}

// ────────── Texto narrativo automático ──────────

function _repCategoriasTop(arr, n) {
  const porCategoria = {};
  arr.forEach(c => {
    const l = _repCatLabel(c.categoria);
    if (l) porCategoria[l] = (porCategoria[l] || 0) + 1;
  });
  return Object.entries(porCategoria).sort((a, b) => b[1] - a[1]).slice(0, n || 999);
}

// Corta un texto a N caracteres con "…" — usado en las stat cards del PDF,
// que son angostas y no admiten nombres largos de cliente/categoría.
function _repTruncar(str, n) {
  if (!str) return str;
  return str.length > n ? str.slice(0, n - 1) + '…' : str;
}

// ── Helpers para el reporte mensual de "Todos los clientes" ──
// (el reporte individual por cliente no usa nada de esto)

// [cliente, {count, minutos}] ordenado de más a menos consultas.
function _repPorCliente(arr) {
  const map = {};
  arr.forEach(c => {
    const nombre = c.cliente || 'Sin cliente';
    if (!map[nombre]) map[nombre] = { count: 0, minutos: 0 };
    map[nombre].count++;
    map[nombre].minutos += sumaMinutos([c]);
  });
  return Object.entries(map).sort((a, b) => b[1].count - a[1].count);
}

// [tipo, count] ordenado de más a menos, usando REP_TIPO_LABELS.
function _repTiposTop(arr) {
  const porTipo = {};
  arr.forEach(c => {
    const l = REP_TIPO_LABELS[c.tipoConsulta] || c.tipoConsulta;
    if (l) porTipo[l] = (porTipo[l] || 0) + 1;
  });
  return Object.entries(porTipo).sort((a, b) => b[1] - a[1]);
}

// Nombres de clientes (del maestro `clientes`) sin ninguna consulta en el
// período filtrado — señal de posible inactividad o riesgo de abandono.
function _repClientesInactivos(filtradas) {
  const todos = (typeof clientes !== 'undefined') ? clientes : [];
  const conConsultas = new Set(filtradas.map(c => c.cliente).filter(Boolean));
  return todos
    .map(c => c.nombre)
    .filter(Boolean)
    .filter(nombre => !conConsultas.has(nombre))
    .sort((a, b) => a.localeCompare(b, 'es'));
}

// Rango del mes calendario inmediatamente anterior al mes en el que arranca
// `desde` (se usa para comparar contra "el mes pasado").
function _repRangoMesAnterior(desde) {
  const anteriorDesde = new Date(desde.getFullYear(), desde.getMonth() - 1, 1, 0, 0, 0);
  const anteriorHasta = new Date(desde.getFullYear(), desde.getMonth(), 0, 23, 59, 59);
  return { desde: anteriorDesde, hasta: anteriorHasta };
}

// Período inmediatamente anterior, del mismo tipo que el elegido (mes → mes anterior,
// trimestre → trimestre anterior, año → año anterior). Si el período elegido todavía está en
// curso (ej. "este mes hasta hoy" o el año actual), se compara contra el mismo tramo del período
// anterior (mismos días transcurridos) para que la comparación sea justa.
function _repRangoAnterior(rango, periodo) {
  const d = rango.desde;
  let desde, fin, nombre;
  if (periodo === 'anio') {
    desde = new Date(d.getFullYear() - 1, 0, 1, 0, 0, 0);
    fin   = new Date(d.getFullYear() - 1, 11, 31, 23, 59, 59);
    nombre = 'año anterior';
  } else if (periodo === 'trimestre') {
    desde = new Date(d.getFullYear(), d.getMonth() - 3, 1, 0, 0, 0);
    fin   = new Date(d.getFullYear(), d.getMonth(), 0, 23, 59, 59);
    nombre = 'trimestre anterior';
  } else {
    desde = new Date(d.getFullYear(), d.getMonth() - 1, 1, 0, 0, 0);
    fin   = new Date(d.getFullYear(), d.getMonth(), 0, 23, 59, 59);
    nombre = 'mes anterior';
  }
  const ahora = new Date();
  const efectivoHasta = rango.hasta < ahora ? rango.hasta : ahora;
  const parcial = !!rango.finNatural && efectivoHasta < rango.finNatural;
  let hasta = fin;
  if (parcial) {
    const transcurrido = efectivoHasta.getTime() - d.getTime();
    hasta = new Date(Math.min(fin.getTime(), desde.getTime() + transcurrido));
  }
  return { desde, hasta, nombre, parcial, ref: parcial ? `el mismo tramo del ${nombre}` : `el ${nombre}` };
}

// Arma un resumen en prosa, profesional, de qué estuvo consultando el
// cliente en el período y si hay continuidad con el mes anterior. Devuelve
// un array de párrafos.
function _repTextoNarrativo(rango, clienteFiltro, filtradas, periodo) {
  const parrafos = [];
  const total = filtradas.length;
  if (total === 0) return parrafos;

  const topCats = _repCategoriasTop(filtradas, 3);
  const catsTxt = topCats.map(([k, v]) => `${k} (${v})`).join(', ');
  const rangoLabelMin = rango.labelNarr || (rango.label.charAt(0).toLowerCase() + rango.label.slice(1));

  if (clienteFiltro) {
    parrafos.push(
      topCats.length > 0
        ? `Durante ${rangoLabelMin}, ${clienteFiltro} realizó ${total} consulta${total !== 1 ? 's' : ''} a través de nuestro equipo de soporte. Los temas más recurrentes fueron ${catsTxt}.`
        : `Durante ${rangoLabelMin}, ${clienteFiltro} realizó ${total} consulta${total !== 1 ? 's' : ''} a través de nuestro equipo de soporte.`
    );

    // Comparación con el período anterior del mismo tipo (mes, trimestre o año)
    {
      const rangoAnt = _repRangoAnterior(rango, periodo);
      const todas = (typeof consultas !== 'undefined') ? consultas : [];
      const anteriores = todas.filter(c => {
        if (c.cliente !== clienteFiltro) return false;
        const t = new Date(c.timestamp);
        return t >= rangoAnt.desde && t <= rangoAnt.hasta;
      });
      const n = anteriores.length;
      if (n > 0) {
        const catsAntNombres = _repCategoriasTop(anteriores).map(e => e[0]);
        const catsActNombres = topCats.map(e => e[0]);
        const comunes = catsActNombres.filter(c => catsAntNombres.includes(c));
        const dif = total - n;
        const variacion = dif === 0 ? 'la misma cantidad de consultas'
          : `${Math.abs(dif)} consulta${Math.abs(dif) !== 1 ? 's' : ''} ${dif > 0 ? 'más' : 'menos'}`;

        if (comunes.length > 0) {
          parrafos.push(
            `Respecto a ${rangoAnt.ref} (${n} consulta${n !== 1 ? 's' : ''}) hubo ${variacion}. Se observa continuidad: el cliente también había consultado sobre ${comunes.join(', ')}. Puede ser una buena oportunidad para reforzar ese punto con una capacitación puntual o material de apoyo.`
          );
        } else {
          parrafos.push(
            `Respecto a ${rangoAnt.ref} (${n} consulta${n !== 1 ? 's' : ''}) hubo ${variacion}, pero sobre temáticas distintas a las de este período, sin coincidencias relevantes.`
          );
        }
      } else {
        parrafos.push(`No se registran consultas de este cliente en ${rangoAnt.ref}.`);
      }
    }

    const repetidas = filtradas.filter(c => c.repetida === 'si').length;
    if (repetidas > 0) {
      parrafos.push(
        `${repetidas} de estas consultas fueron marcadas como repetidas, lo que puede indicar que conviene reforzar ese tema con el cliente para reducir la cantidad de consultas asociadas a futuro.`
      );
    }
  } else {
    parrafos.push(
      topCats.length > 0
        ? `Durante ${rangoLabelMin} se registraron ${total} consulta${total !== 1 ? 's' : ''} en total entre todos los clientes, principalmente sobre ${topCats.map(e => e[0]).join(', ')}.`
        : `Durante ${rangoLabelMin} se registraron ${total} consulta${total !== 1 ? 's' : ''} en total entre todos los clientes.`
    );

    // Comparación del total con el período anterior del mismo tipo (mes, trimestre o año)
    {
      const rangoAnt = _repRangoAnterior(rango, periodo);
      const todas = (typeof consultas !== 'undefined') ? consultas : [];
      const nAnt = todas.filter(c => {
        if (c.tipoConsulta === 'programacion_interna' || c.tipo_consulta === 'programacion_interna') return false;
        if (!c.cliente) return false;
        const t = new Date(c.timestamp);
        return t >= rangoAnt.desde && t <= rangoAnt.hasta;
      }).length;
      if (nAnt > 0) {
        const dif = total - nAnt;
        const pct = Math.round(Math.abs(dif) / nAnt * 100);
        parrafos.push(
          dif === 0
            ? `Es la misma cantidad que en ${rangoAnt.ref} (${nAnt} consultas).`
            : `Respecto a ${rangoAnt.ref} (${nAnt} consulta${nAnt !== 1 ? 's' : ''}) hubo ${Math.abs(dif)} consulta${Math.abs(dif) !== 1 ? 's' : ''} ${dif > 0 ? 'más' : 'menos'}, una ${dif > 0 ? 'suba' : 'baja'} del ${pct}%.`
        );
      } else {
        parrafos.push(`No hay consultas registradas en ${rangoAnt.ref} para comparar.`);
      }
    }

    const porCliente = _repPorCliente(filtradas);
    if (porCliente.length > 0) {
      const [nombreTop, dataTop] = porCliente[0];
      const empatados = porCliente.filter(([, d]) => d.count === dataTop.count);
      parrafos.push(
        empatados.length === 1
          ? `El cliente que más consultó fue ${nombreTop}, con ${dataTop.count} consulta${dataTop.count !== 1 ? 's' : ''}.`
          : `${empatados.length} clientes empataron en primer lugar con ${dataTop.count} consulta${dataTop.count !== 1 ? 's' : ''} cada uno: ${empatados.map(([n]) => n).join(', ')}.`
      );
    }

    const inactivos = _repClientesInactivos(filtradas);
    if (inactivos.length > 0) {
      parrafos.push(
        `${inactivos.length} cliente${inactivos.length !== 1 ? 's' : ''} no ${inactivos.length !== 1 ? 'registraron' : 'registró'} ninguna consulta en este período (ver detalle al final del reporte).`
      );
    }
  }

  return parrafos;
}

// ────────── Generación del PDF ──────────

// Logo institucional, cargado una sola vez y reutilizado en cada PDF que se
// genere (evita recargarlo de disco cada vez que se apreta "Descargar").
//
// Probamos primero una versión PNG con fondo transparente (mejor para el
// PDF, sin recuadro visible) y si no existe, caemos al JPEG con fondo que
// ya está en assets/img. Cuando subas la versión transparente, guardala
// como assets/img/logoconsultoraferro.png y se usa sola, sin tocar código.
let _repLogo = null; // { img, formato: 'PNG'|'JPEG' }
let _repLogoPromise = null;

function _repCargarImagen(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload  = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function _repCargarLogo() {
  if (_repLogo) return _repLogo;
  if (_repLogoPromise) return _repLogoPromise;

  _repLogoPromise = (async () => {
    const img = await _repCargarImagen('assets/img/consultora-ferro-logo-sin-fondo.png');
    _repLogo = img ? { img, formato: 'PNG' } : null;
    return _repLogo;
  })();

  return _repLogoPromise;
}

async function generarReporteConsultasPDF() {
  if (!_repUltimoReporte || _repUltimoReporte.filtradas.length === 0) {
    alert('Generá un reporte primero.');
    return;
  }
  if (typeof window.jspdf === 'undefined') {
    alert('No se pudo cargar la librería de exportación a PDF. Revisá tu conexión e intentá de nuevo.');
    return;
  }

  const btn = document.getElementById('repc-btn-generar');
  const textoOriginalBtn = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Generando...'; }

  try {
    const notas = ((document.getElementById('repc-notas') || {}).value || '').trim();
    const periodo = document.getElementById('rep-periodo').value;
    const { jsPDF } = window.jspdf;
    const { rango, clienteFiltro, filtradas } = _repUltimoReporte;
    const logo = await _repCargarLogo();

    // Naranja institucional (mismo tono que el badge "Nuevo" del Repositorio)
    const NARANJA = [245, 158, 11];

    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 44;
    let y = margin;

    const checkPageBreak = (alturaNecesaria) => {
      if (y + alturaNecesaria > pageH - margin) {
        doc.addPage('a4', 'landscape');
        y = margin;
      }
    };

    // ── Encabezado ──
    // Logo institucional en su propia fila, arriba a la izquierda, antes de
    // todo el resto del contenido (incluido el título).
    if (logo && logo.img.naturalWidth) {
      const logoX = -8;
      const logoY = -6;
      const logoH = 105;
      const logoW = logoH * (logo.img.naturalWidth / logo.img.naturalHeight);
      doc.addImage(logo.img, logo.formato, logoX, logoY, logoW, logoH);
      y = logoY + logoH + 8;
    }

    // Título en serif (Times), más elegante y distinguible del resto del
    // texto (que sigue en Helvetica, sans-serif) — un contraste tipográfico
    // clásico de reportes corporativos.
    doc.setFont('times', 'bold');
    doc.setFontSize(21);
    doc.setTextColor(48, 48, 52);
    doc.text('Reporte de Consultas', pageW / 2, y, { align: 'center', charSpace: 0.4 }); y += 15;
    doc.setFont('times', 'italic');
    doc.setFontSize(12.5);
    doc.setTextColor(110);
    doc.text('Salario Gestión', pageW / 2, y, { align: 'center' }); y += 12;

    // Línea divisoria naranja debajo del título, para separar el
    // encabezado del resto del documento.
    doc.setDrawColor(NARANJA[0], NARANJA[1], NARANJA[2]);
    doc.setLineWidth(1.6);
    doc.line(pageW / 2 - 90, y, pageW / 2 + 90, y);
    y += 40;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(30);
    doc.text(clienteFiltro || 'Todos los clientes', margin, y); y += 15;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(120);
    doc.text(rango.label, margin, y, { charSpace: 0.2 }); y += 26;

    // ── Métricas ──
    // Tira de estadísticas tipo "stat cards" en texto: etiqueta chica en
    // mayúsculas gris arriba, valor grande y en negrita abajo — más prolijo
    // que una sola línea corrida de texto.
    const minTotal  = sumaMinutos(filtradas);
    const repetidas = filtradas.filter(c => c.repetida === 'si').length;
    const pctRep    = filtradas.length > 0 ? Math.round((repetidas / filtradas.length) * 100) : 0;

    const stats = [
      { label: 'TOTAL CONSULTAS', valor: String(filtradas.length) },
      { label: 'TIEMPO TOTAL',    valor: minTotal > 0 ? fmtMinutos(minTotal) : '—' },
      { label: 'REPETIDAS',       valor: `${repetidas} (${pctRep}%)` },
    ];

    // Extra: solo en el reporte de "todos los clientes" — quién más consultó
    // y sobre qué, para tener la respuesta a simple vista sin leer el resto.
    // Estos dos (y "Repetidas", que si no queda muy angosta al lado) llevan
    // un ancho de columna propio en vez del parejo de siempre, porque un
    // nombre de cliente necesita bastante más lugar que un "16 (7%)".
    let porClienteStats = [];
    if (!clienteFiltro) {
      porClienteStats = _repPorCliente(filtradas);
      const topCliente  = porClienteStats[0];
      const topCategoria = _repCategoriasTop(filtradas, 1)[0];
      stats[0].w = 110; // TOTAL CONSULTAS
      stats[1].w = 120; // TIEMPO TOTAL
      stats[2].w = 85;  // REPETIDAS
      stats.push({
        label: 'CLIENTE QUE MÁS CONSULTÓ',
        valor: topCliente ? `${_repTruncar(topCliente[0], 20)} (${topCliente[1].count})` : '—',
        w: 210,
      });
      stats.push({
        label: 'MÁS CONSULTADO',
        valor: topCategoria ? `${_repTruncar(topCategoria[0], 20)} (${topCategoria[1]})` : '—',
        w: 170,
      });
    }

    const statColW = Math.min(150, (pageW - margin * 2) / stats.length);
    let sx = margin;
    stats.forEach((s, i) => {
      const w = s.w || statColW;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(140);
      doc.text(s.label, sx, y, { charSpace: 0.5 });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14.5);
      doc.setTextColor(NARANJA[0], NARANJA[1], NARANJA[2]);
      doc.text(s.valor, sx, y + 16);
      if (i > 0) {
        doc.setDrawColor(225, 225, 220);
        doc.setLineWidth(0.7);
        doc.line(sx - 14, y - 9, sx - 14, y + 14);
      }
      sx += w;
    });
    y += 34;
    doc.setDrawColor(230, 230, 225);
    doc.setLineWidth(0.7);
    doc.line(margin, y, pageW - margin, y);
    y += 24;

    // alturaExtra: cuando la sección va seguida de un párrafo (u otro
    // contenido) que sabemos de antemano, se pasa su altura acá para que el
    // salto de página se evalúe ANTES de dibujar el título — así nunca
    // queda el título solo al pie de una hoja y el texto en la siguiente.
    const seccion = (titulo, alturaExtra = 0) => {
      checkPageBreak(32 + alturaExtra);
      // Marca de acento naranja a la izquierda del título de sección.
      doc.setFillColor(NARANJA[0], NARANJA[1], NARANJA[2]);
      doc.rect(margin, y - 9, 3, 12, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(40);
      doc.text(titulo.toUpperCase(), margin + 10, y, { charSpace: 0.6 });
      y += 19;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(70);
    };

    const parrafo = (texto) => {
      const wrapped = doc.splitTextToSize(texto, pageW - margin * 2);
      checkPageBreak(wrapped.length * 14 + 8);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 14 + 8;
    };

    // ── Resumen del período (texto narrativo) ──
    const narrativa = _repTextoNarrativo(rango, clienteFiltro, filtradas, periodo);
    if (narrativa.length > 0) {
      const alturaPrimerParrafo = doc.splitTextToSize(narrativa[0], pageW - margin * 2).length * 14 + 8;
      seccion('Resumen del período', alturaPrimerParrafo);
      narrativa.forEach(p => parrafo(p));
    }

    if (clienteFiltro) {
      // ── Reporte individual: queda exactamente como estaba ──
      seccion('Detalle de consultas');
      y -= 5; // el autoTable ya trae su propio espaciado superior

      const rows = filtradas.map(c => [
        new Date(c.timestamp).toLocaleDateString('es-AR'),
        c.cliente || '—',
        c.asesor || '—',
        REP_TIPO_LABELS[c.tipoConsulta] || c.tipoConsulta || '—',
        [_repCatLabel(c.categoria), c.subtema].filter(Boolean).join(' › ') || '—',
        c.descripcion || '—',
        c.tiempo ? fmtHHMM(c.tiempo) : '—'
      ]);

      doc.autoTable({
        startY: y,
        head: [['Fecha', 'Cliente', 'Asesor', 'Tipo', 'Categoría', 'Descripción', 'Tiempo']],
        body: rows,
        styles: { fontSize: 8, cellPadding: 5, lineColor: [235, 231, 222], lineWidth: 0.5 },
        headStyles: { fillColor: NARANJA, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        alternateRowStyles: { fillColor: [250, 247, 241] },
        columnStyles: { 5: { cellWidth: 220 } },
        margin: { left: margin, right: margin }
      });

      y = doc.lastAutoTable.finalY + 20;
    } else {
      // ── Reporte de "Todos los clientes": ranking, distribución por tipo,
      // detalle agrupado por cliente, y clientes inactivos ──

      // Ranking de clientes — solo el top 5, no el listado completo
      seccion('Top 5 clientes que más consumieron soporte');
      y -= 5;
      const totalGeneral = filtradas.length;
      const rankingRows = porClienteStats.slice(0, 5).map(([nombre, d]) => [
        nombre,
        String(d.count),
        `${Math.round((d.count / totalGeneral) * 100)}%`,
        d.minutos > 0 ? fmtMinutos(d.minutos) : '—',
      ]);
      doc.autoTable({
        startY: y,
        head: [['Cliente', 'Consultas', '% del total', 'Tiempo']],
        body: rankingRows,
        styles: { fontSize: 8, cellPadding: 5, lineColor: [235, 231, 222], lineWidth: 0.5 },
        headStyles: { fillColor: NARANJA, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        alternateRowStyles: { fillColor: [250, 247, 241] },
        margin: { left: margin, right: margin }
      });
      y = doc.lastAutoTable.finalY + 24;

      // Clientes inactivos — antes de la distribución por tipo
      const inactivos = _repClientesInactivos(filtradas);
      if (inactivos.length > 0) {
        const textoInactivos = `${inactivos.length} cliente${inactivos.length !== 1 ? 's' : ''} no ${inactivos.length !== 1 ? 'registraron' : 'registró'} ninguna consulta durante ${rango.labelNarr || (rango.label.charAt(0).toLowerCase() + rango.label.slice(1))}: ${inactivos.join(', ')}.`;
        const alturaInactivos = doc.splitTextToSize(textoInactivos, pageW - margin * 2).length * 14 + 8;
        seccion('Clientes sin consultas en el período', alturaInactivos);
        parrafo(textoInactivos);
      }

      // Distribución por tipo de consulta
      seccion('Distribución por tipo de consulta');
      y -= 5;
      const tiposTop = _repTiposTop(filtradas);
      const tiposRows = tiposTop.map(([tipo, cant]) => [
        tipo, String(cant), `${Math.round((cant / totalGeneral) * 100)}%`
      ]);
      doc.autoTable({
        startY: y,
        head: [['Tipo de consulta', 'Cantidad', '% del total']],
        body: tiposRows,
        styles: { fontSize: 8, cellPadding: 5, lineColor: [235, 231, 222], lineWidth: 0.5 },
        headStyles: { fillColor: NARANJA, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        alternateRowStyles: { fillColor: [250, 247, 241] },
        margin: { left: margin, right: margin },
        tableWidth: 320,
      });
      y = doc.lastAutoTable.finalY + 24;

      // Detalle agrupado por cliente — un bloque por cliente (mismo orden
      // que el ranking: de más a menos consultas), con su propio
      // mini-resumen y su tabla de detalle debajo.
      seccion('Detalle por cliente');
      y += 4;

      porClienteStats.forEach(([nombreCliente, d]) => {
        const consultasCliente = filtradas.filter(c => (c.cliente || 'Sin cliente') === nombreCliente);
        const topCatCliente = _repCategoriasTop(consultasCliente, 1)[0];

        checkPageBreak(34);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(30);
        doc.text(nombreCliente, margin, y);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(120);
        const subLinea = `${d.count} consulta${d.count !== 1 ? 's' : ''}` +
          (d.minutos > 0 ? ` · ${fmtMinutos(d.minutos)}` : '') +
          (topCatCliente ? ` · Más consultado: ${topCatCliente[0]}` : '');
        doc.text(subLinea, pageW - margin, y, { align: 'right' });
        y += 10;

        const rowsCliente = consultasCliente.map(c => [
          new Date(c.timestamp).toLocaleDateString('es-AR'),
          c.asesor || '—',
          REP_TIPO_LABELS[c.tipoConsulta] || c.tipoConsulta || '—',
          [_repCatLabel(c.categoria), c.subtema].filter(Boolean).join(' › ') || '—',
          c.descripcion || '—',
          c.tiempo ? fmtHHMM(c.tiempo) : '—'
        ]);

        doc.autoTable({
          startY: y,
          head: [['Fecha', 'Asesor', 'Tipo', 'Categoría', 'Descripción', 'Tiempo']],
          body: rowsCliente,
          styles: { fontSize: 8, cellPadding: 5, lineColor: [235, 231, 222], lineWidth: 0.5 },
          headStyles: { fillColor: [90, 90, 85], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
          alternateRowStyles: { fillColor: [250, 247, 241] },
          columnStyles: { 4: { cellWidth: 240 } },
          margin: { left: margin, right: margin }
        });
        y = doc.lastAutoTable.finalY + 18;
      });
    }

    // ── Cierre ──
    checkPageBreak(40);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(10);
    doc.setTextColor(90);
    parrafo('Ante cualquier consulta sobre este reporte, quedamos a disposición. — Equipo Salario');

    // ── Notas opcionales ──
    // Solo se salta de hoja si no queda lugar en la actual; si hay espacio
    // libre después del cierre, las notas se agregan ahí mismo.
    if (notas) {
      checkPageBreak(40);
      y += 8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(20);
      doc.text('Notas', margin, y); y += 18;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(60);
      parrafo(notas);
    }

    // ── Pie de página en todas las hojas: fecha de generación + autor a la
    // izquierda, numeración "Página X de Y" a la derecha. ──
    const totalPaginas = doc.getNumberOfPages();
    const fechaGen = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const autor = (typeof getCurrentUserName === 'function' && getCurrentUserName()) || '';
    for (let p = 1; p <= totalPaginas; p++) {
      doc.setPage(p);
      doc.setDrawColor(225, 225, 220);
      doc.setLineWidth(0.6);
      doc.line(margin, pageH - 28, pageW - margin, pageH - 28);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(130);
      doc.text(
        `Generado el ${fechaGen}${autor ? ' por ' + autor : ''} — Salario Gestión`,
        margin, pageH - 16
      );
      doc.text(`Página ${p} de ${totalPaginas}`, pageW - margin, pageH - 16, { align: 'right' });
    }

    const nombreArchivo = 'reporte_' +
      (clienteFiltro ? clienteFiltro.replace(/[^a-zA-Z0-9]/g, '_') + '_' : '') +
      rango.label.replace(/[^a-zA-Z0-9]/g, '_') + '.pdf';
    doc.save(nombreArchivo);
    cerrarModalReporteConsultas();
  } catch (e) {
    console.error('Error generando el reporte de consultas', e);
    alert('No se pudo generar el PDF: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = textoOriginalBtn || 'Descargar PDF'; }
  }
}
