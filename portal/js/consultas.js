// ───────────── Mis consultas: todo lo que el cliente consultó por soporte ─────────────
// Sale de la vista segura portal_mis_consultas (solo SUS consultas de soporte, sin métricas internas).
const _abiertasCons = new Set();   // consultas desplegadas (se conservan al redibujar)
const ESTADO_CONS = { si: ['Resuelta', 'c-ok'], parcial: ['Parcialmente', 'c-wa'], no: ['Sin resolver', 'c-ko'] };

// En la plataforma del equipo el tiempo se guarda como HORAS.MINUTOS (0.05 = 5 min · 1.30 = 1 h 30 min · 2.45 = 2 h 45 min),
// no como horas decimales. Se convierte a horas reales antes de sumar o mostrar.
function horasDe(c) {
  const v = parseFloat(String((c && c.tiempo_horas) ?? '').replace(',', '.')) || 0;
  const h = Math.floor(v), m = Math.round((v - h) * 100);
  return (h * 60 + m) / 60;
}

// Horas (decimal) a texto: 1.5 → "1 h 30 min", 0.25 → "15 min"
function fmtHoras(h) {
  const min = Math.round((Number(h) || 0) * 60);
  if (min <= 0) return '0 min';
  const hh = Math.floor(min / 60), mm = min % 60;
  return hh ? hh + ' h' + (mm ? ' ' + mm + ' min' : '') : mm + ' min';
}

// Reloj analógico con las manecillas en el tiempo consumido (horas % 12)
function relojSvg(horas) {
  const min = Math.round((Number(horas) || 0) * 60), hh = Math.floor(min / 60) % 12, mm = min % 60;
  const aH = (hh + mm / 60) * 30, aM = mm * 6;
  const ticks = Array.from({ length: 12 }, (_, i) => { const a = i * 30 * Math.PI / 180, r1 = i % 3 === 0 ? 43 : 47, r2 = 51; return `<line x1="${60 + Math.sin(a) * r1}" y1="${60 - Math.cos(a) * r1}" x2="${60 + Math.sin(a) * r2}" y2="${60 - Math.cos(a) * r2}" stroke="currentColor" stroke-width="${i % 3 === 0 ? 2.4 : 1.2}" stroke-linecap="round" opacity="${i % 3 === 0 ? .8 : .4}"/>`; }).join('');
  return `<svg class="cm-reloj" viewBox="0 0 120 120"><circle cx="60" cy="60" r="56" fill="var(--surface2)" stroke="rgba(249,115,22,.55)" stroke-width="3"/>${ticks}
    <line x1="60" y1="60" x2="60" y2="30" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" transform="rotate(${aH} 60 60)"/>
    <line x1="60" y1="60" x2="60" y2="17" stroke="#f97316" stroke-width="3" stroke-linecap="round" transform="rotate(${aM} 60 60)"/>
    <circle cx="60" cy="60" r="4.5" fill="#f97316"/></svg>`;
}

// Cliente sin Implementación: "Mis registros" abre su menú lateral con Registros · Métricas · Empresas
let consTab = 'registros';   // 'registros' | 'metricas'
function renderNavCliente() {
  if (!P.cliente) return;
  const imp = tieneImpl();
  $('sn-impl').style.display = imp ? '' : 'none';
  $('sn-cons').style.display = imp ? 'none' : '';   // Mis registros: solo clientes de soporte
  $('snav-sub').classList.toggle('sop', !imp);      // qué botones muestra el menú lateral
  if (imp) $('snav-sub').style.display = '';
}
RENDERS.push(renderNavCliente);

// Qué sección de "Mis registros" se ve (los clientes con Implementación ven todo junto) y qué botón del menú queda marcado
function aplicarTabCons() {
  const sop = !tieneImpl();
  $('cons-sec-met').hidden = sop && consTab !== 'metricas';
  $('cons-sec-reg').hidden = sop && consTab !== 'registros';
  $('cons-h1').innerHTML = sop && consTab === 'metricas' ? 'Mis <em>métricas</em>' : 'Mis <em>registros</em>';
  $('cons-sub').textContent = sop && consTab === 'metricas' ? 'Cómo viene tu soporte: cuánto consultás, sobre qué y cómo se resolvió.' : 'Todo lo que nos consultaste por soporte, con su respuesta.';
  marcarRailSop('consultas');
}
function marcarRailSop(v) {
  if (tieneImpl()) return;
  const k = v === 'impl' ? (tabImpl === 'docs' ? 'docs' : 'empresas') : consTab;
  document.querySelectorAll('#snav-sub [data-stab]').forEach(b => b.classList.toggle('on', b.dataset.stab === k));
}
$('snav-sub').addEventListener('click', ev => {
  const b = ev.target.closest('[data-stab]'); if (!b) return;
  if (b.dataset.stab === 'empresas') { irA('empresas'); return; }
  if (b.dataset.stab === 'docs') { irA('docs'); return; }
  consTab = b.dataset.stab; irA('consultas');
});
$('sn-cons').addEventListener('click', () => { consTab = 'registros'; });

// Métricas: comparación con el mes anterior, evolución de 12 meses, temas que se repiten, día de la semana y más
function renderMetricasCons() {
  const todas = P.consultas || [], el = $('cons-met');
  if (!el) return;
  if (!todas.length) { el.innerHTML = '<div class="cm-c cm-vacio"><h3>Todavía no hay métricas</h3><p class="muted">Cuando registremos consultas de soporte, acá vas a ver cómo viene tu mes, qué temas se repiten y cuándo consultás más.</p></div>'; return; }
  const clave = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const hoy = new Date();
  const cuentaMes = k => todas.filter(c => String(c.created_at).slice(0, 7) === k).length;
  const ahora = cuentaMes(clave(hoy)), previo = cuentaMes(clave(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)));
  const dif = ahora - previo, difPct = previo ? Math.round(Math.abs(dif) / previo * 100) : null;
  const flecha = dif === 0 ? '＝' : dif > 0 ? '▲' : '▼';
  const nCons = n => n + (n === 1 ? ' consulta' : ' consultas');
  const textoDif = ahora === 0 && previo === 0 ? 'Sin consultas en los dos meses'
    : dif === 0 ? 'Igual que el mes pasado (' + previo + ')' : nCons(Math.abs(dif)) + (dif > 0 ? ' más' : ' menos') + ' que el mes pasado (' + previo + ')';
  // Últimos 12 meses (columnas)
  const doce = []; for (let i = 11; i >= 0; i--) { const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1); doce.push([clave(d), d.toLocaleDateString('es-AR', { month: 'short' }).replace('.', ''), cuentaMes(clave(d))]); }
  const maxM = Math.max(1, ...doce.map(x => x[2]));
  const activos = doce.filter(x => x[2] > 0).length;
  const prom = activos ? (doce.reduce((a, x) => a + x[2], 0) / doce.length) : 0;
  const mejor = doce.slice().sort((a, b) => b[2] - a[2])[0];
  const cols = doce.map(([k, l, n]) => `<div class="cm-col${k === clave(hoy) ? ' hoy' : ''}"><em>${n || ''}</em><i><b style="height:${Math.round(n / maxM * 100)}%"></b></i><span>${esc(l)}</span></div>`).join('');
  // Temas que se repiten (categoría · subtema con 2 o más consultas)
  const temas = {}; todas.forEach(c => { if (c.categoria) { const k = c.categoria + (c.subtema ? ' · ' + c.subtema : ''); temas[k] = (temas[k] || 0) + 1; } });
  // Tiempo de soporte (horas) por mes y totales
  const horasMes = k => todas.filter(c => String(c.created_at).slice(0, 7) === k).reduce((a, c) => a + horasDe(c), 0);
  const hMes = horasMes(clave(hoy)), hPrev = horasMes(clave(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)));
  const hDif = hMes - hPrev, hDifPct = hPrev ? Math.round(Math.abs(hDif) / hPrev * 100) : null;
  const hTexto = hPrev === 0 && hMes === 0 ? 'Sin tiempo registrado' : hDif === 0 ? 'Igual que el mes pasado' : fmtHoras(Math.abs(hDif)) + (hDif > 0 ? ' más' : ' menos') + ' que el mes pasado';
  const horasDoce = doce.map(([k, l]) => [k, l, horasMes(k)]);
  const hAnio = horasDoce.reduce((a, x) => a + x[2], 0);
  const hAcum = todas.reduce((a, c) => a + horasDe(c), 0);   // acumulado de todo el historial del cliente
  const conTiempo = todas.filter(c => horasDe(c) > 0);
  const hProm = conTiempo.length ? conTiempo.reduce((a, c) => a + horasDe(c), 0) / conTiempo.length : 0;
  // Temas repetidos: los que el equipo marcó como "repetida"; si no hay marcadas, los que aparecen 2 veces o más
  const marcadas = todas.filter(c => c.repetida === 'si');
  const temasRep = {}; marcadas.forEach(c => { if (c.categoria) { const k = c.categoria + (c.subtema ? ' · ' + c.subtema : ''); temasRep[k] = (temasRep[k] || 0) + 1; } });
  const rep = marcadas.length ? Object.entries(temasRep).sort((a, b) => b[1] - a[1]).slice(0, 5)
    : Object.entries(temas).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const pctRep = Math.round(marcadas.length / todas.length * 100);
  const repMes = marcadas.filter(c => String(c.created_at).slice(0, 7) === clave(hoy)).length;
  const repDoce = doce.map(([k, l]) => [l, marcadas.filter(c => String(c.created_at).slice(0, 7) === k).length]);
  const barras = (filas, color, vacio) => {
    const max = Math.max(1, ...filas.map(f => f[1]));
    return filas.length ? filas.map(([k, n]) => `<div class="cm-r"><span title="${esc(k)}">${esc(k)}</span><i><b style="width:${Math.round(n / max * 100)}%;background:${color}"></b></i><em>${n}</em></div>`).join('') : `<p class="muted sm">${vacio || 'Sin datos.'}</p>`;
  };
  const cuenta = campo => { const o = {}; todas.forEach(c => { const v = c[campo]; if (v) o[v] = (o[v] || 0) + 1; }); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
  // Anillo (torta fina) con el total al centro: las 5 categorías principales y el resto en "Otras". Paleta naranja del portal.
  const COL_T = ['#f97316', '#fb923c', '#fdba74', '#c98a5a', '#8c7766', '#565b68'];
  const torta = filas => {
    if (!filas.length) return '<p class="muted sm">Sin datos.</p>';
    const top = filas.slice(0, 5), resto = filas.slice(5).reduce((a, f) => a + f[1], 0);
    const partes = resto ? [...top, ['Otras', resto]] : top, tot = partes.reduce((a, f) => a + f[1], 0);
    const R = 55, C = 2 * Math.PI * R, GAP = partes.length > 1 ? 3 : 0;
    let acc = 0;
    const arcos = partes.map(([, n], i) => {
      const largo = n / tot * C, seg = Math.max(0.5, largo - GAP), off = -acc; acc += largo;
      return `<circle cx="70" cy="70" r="${R}" fill="none" stroke="${COL_T[i]}" stroke-width="13" stroke-dasharray="${seg} ${C - seg}" stroke-dashoffset="${off}" transform="rotate(-90 70 70)" class="cm-arc" data-i="${i}" data-k="${esc(partes[i][0])}" data-n="${n}" data-p="${Math.round(n / tot * 100)}"></circle>`;
    }).join('');
    return `<div class="cm-pie"><div class="cm-pie-g"><svg viewBox="0 0 140 140"><circle cx="70" cy="70" r="${R}" fill="none" stroke="var(--surface2)" stroke-width="13"/>${arcos}</svg><div class="cm-pie-c" data-def="<b>${tot}</b><small>${tot === 1 ? 'consulta' : 'consultas'}</small>"><b>${tot}</b><small>${tot === 1 ? 'consulta' : 'consultas'}</small></div></div>
      <ul>${partes.map(([k, n], i) => `<li data-i="${i}" data-k="${esc(k)}" data-n="${n}" data-p="${Math.round(n / tot * 100)}"><i style="background:${COL_T[i]}"></i><span>${esc(k)}</span><em>${n}</em><b>${Math.round(n / tot * 100)}%</b></li>`).join('')}</ul></div>`;
  };
  // Día de la semana
  const dias = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'], porDia = [1, 2, 3, 4, 5].map(i => [dias[i], todas.filter(c => new Date(c.created_at).getDay() === i).length]);
  // Cómo te ayudamos
  const remota = todas.filter(c => c.conexion_remota && c.conexion_remota !== 'no').length;
  const mat = todas.filter(c => c.material && !['ninguno', 'no'].includes(c.material)).length;
  const pc = n => Math.round(n / todas.length * 100) + '%';
  el.innerHTML = `
    <div class="cm-top">
      <div class="cm-hero"><small>Este mes</small><strong>${ahora}<span>${ahora === 1 ? 'consulta' : 'consultas'}</span></strong><p class="${dif > 0 ? 'up' : dif < 0 ? 'dn' : ''}">${flecha} ${esc(textoDif)}</p></div>
      <div class="cm-hero cm-hero--rep" title="Una consulta es repetida cuando ya habías preguntado algo parecido antes"><small>Consultas repetidas</small><strong>${pctRep}<span>% · ${marcadas.length} de ${todas.length}</span></strong><p>${repMes} este mes · cuanto más baja, mejor</p></div>
      <div class="cm-hero cm-hero--t"><small>Tiempo consumido este mes</small><strong>${esc(fmtHoras(hMes))}</strong><p>${esc(hTexto)}</p><p class="cm-acum">Acumulado: <b>${esc(fmtHoras(hAcum))}</b></p></div>
      <div class="cm-hero"><small>Última consulta</small><strong class="cm-uh">${todas[0] ? esc(hace(todas[0].created_at)) : '—'}</strong><p>${todas[0] ? esc([todas[0].categoria, todas[0].subtema].filter(Boolean).join(' · ')) : ''}</p></div>
      <div class="cm-hero"><small>Mes con más consultas</small><strong>${mejor && mejor[2] ? esc(mejor[1].replace(/^./, c => c.toUpperCase())) : '—'}<span>${mejor && mejor[2] ? mejor[2] + ' consultas' : ''}</span></strong><p>En el último año</p></div>
    </div>
    <div class="cm-c cm-wide"><h3>Evolución de los últimos 12 meses</h3><div class="cm-cols">${cols}</div></div>
    <div class="cm-c tp-card"><h3>Temas que se repiten</h3>
      ${rep.length ? `<div class="tp-lista">${rep.map(([k, n], i) => { const [cat, sub] = k.split(' · '); const mx = Math.max(...rep.map(x => x[1])); return `<div class="tp-i"><span class="tp-n">${i + 1}</span><div class="tp-t"><small>${esc(cat)}</small><b>${esc(sub || cat)}</b><i><u style="width:${Math.round(n / mx * 100)}%"></u></i></div><em>${n}<small>${n === 1 ? 'vez' : 'veces'}</small></em></div>`; }).join('')}</div>` : '<p class="muted sm">No hay temas repetidos: cada consulta fue distinta.</p>'}
      ${rep.length ? '<div class="tp-tip"><span class="tp-ico">💡</span><p>Si un tema se repite, podemos armarte una capacitación o un material para evitarlo.</p><button type="button" class="tp-btn" id="tp-cap">Ver capacitaciones →</button></div>' : ''}</div>
    <div class="cm-c"><h3>Sobre qué consultás</h3>${torta(cuenta('categoria'))}</div>
    <div class="cm-c cm-tiempo tz"><h3>Tiempo de soporte</h3>
      <div class="tz-top"><div class="tz-clock">${relojSvg(hAcum)}</div>
        <div class="tz-main"><div class="tz-k">Acumulado total</div><div class="tz-big">${esc(fmtHoras(hAcum))}</div><div class="tz-n">Todo el tiempo de soporte consumido hasta hoy</div></div></div>
      <div class="tz-row">
        <div class="tz-t"><div class="tz-k">Este mes</div><div class="tz-v">${esc(fmtHoras(hMes))}</div></div>
        <div class="tz-t"><div class="tz-k">Vs. mes pasado</div><div class="tz-v ${hDif > 0 ? 'up' : hDif < 0 ? 'dn' : ''}">${hPrev === 0 && hMes === 0 ? '—' : hDif === 0 ? 'Igual' : (hDif > 0 ? '▲ ' : '▼ ') + esc(fmtHoras(Math.abs(hDif)))}</div></div>
        <div class="tz-t"><div class="tz-k">Promedio por consulta</div><div class="tz-v">${esc(fmtHoras(hProm))}</div></div>
      </div></div>
    <div class="cm-c ds-card"><h3>En qué momento del mes consultás</h3>
      ${(() => {
        const SEM = [['1ª semana', 'Días 1 al 7', 1, 7], ['2ª semana', 'Días 8 al 14', 8, 14], ['3ª semana', 'Días 15 al 21', 15, 21], ['4ª semana', 'Día 22 al cierre', 22, 31]];
        const cant = SEM.map(([, , d1, d2]) => todas.filter(c => { const d = new Date(c.created_at).getDate(); return d >= d1 && d <= d2; }).length);
        const tot = cant.reduce((a, n) => a + n, 0), mx = Math.max(0, ...cant);
        if (!tot) return '<p class="muted sm">Todavía no hay datos.</p>';
        const tops = SEM.filter((_, i) => cant[i] === mx).map(x => x[0].toLowerCase());
        const pct = Math.round(mx / tot * 100);
        const frase = tops.length === 1 ? 'Concentrás el <b>' + pct + '%</b> de tus consultas en la <b>' + tops[0] + '</b> del mes.' : 'Tus consultas se reparten parejo entre la <b>' + tops.join('</b> y la <b>') + '</b>.';
        return '<div class="ds-wrap"><div class="ds-strip ds-strip--4">' + SEM.map(([n, r], i) => `<div class="ds-c${cant[i] === mx ? ' top' : ''}"><span>${n}</span><b>${cant[i]}</b><small>${r}</small></div>`).join('') + '</div><p class="ds-f">' + frase + '</p></div>';
      })()}</div>
    <div class="cm-c"><h3>Cómo te ayudamos</h3><div class="cm-ay"><div><b>${pc(remota)}</b><span>con conexión remota</span><small>${remota} de ${todas.length}</small></div><div><b>${pc(mat)}</b><span>con material (video, PDF)</span><small>${mat} de ${todas.length}</small></div></div></div>
    <div class="cm-c qc-card"><h3>Quiénes consultan más</h3><div class="qc-body">${barras(cuenta('contacto').slice(0, 5), '#3b82f6', 'No se registró quién consultó.')}</div></div>`;
}

function consultasFiltradas() {
  const q = ($('cons-q').value || '').trim().toLowerCase(), cat = $('cons-cat').value, mes = $('cons-mes').value;
  return (P.consultas || []).filter(c =>
    (!cat || c.categoria === cat) && (!mes || String(c.created_at).slice(0, 7) === mes) &&
    (!q || [c.categoria, c.subtema, c.descripcion, c.solucion, c.contacto, c.asesor].some(x => String(x || '').toLowerCase().includes(q))));
}

function renderConsultas() {
  if (!P.cliente || !$('cons-lista')) return;
  const todas = P.consultas || [];
  // Categorías para el filtro (se conserva la elegida)
  const sel = $('cons-cat'), actual = sel.value;
  const cats = [...new Set(todas.map(c => c.categoria).filter(Boolean))].sort();
  sel.innerHTML = '<option value="">Todas las categorías</option>' + cats.map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join('');
  sel.value = cats.includes(actual) ? actual : '';

  // Meses con registros para el filtro (se conserva el elegido)
  const selM = $('cons-mes'), actM = selM.value;
  const meses = [...new Set(todas.map(c => String(c.created_at).slice(0, 7)))].sort().reverse();
  selM.innerHTML = '<option value="">Todos los meses</option>' + meses.map(k => { const [y, m] = k.split('-'); const t = new Date(+y, +m - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }); return `<option value="${k}">${t.replace(/^./, x => x.toUpperCase())}</option>`; }).join('');
  selM.value = meses.includes(actM) ? actM : '';

  // Resumen (arriba de la lista de registros)
  const mes = new Date().toISOString().slice(0, 7);
  const delMes = todas.filter(c => String(c.created_at).slice(0, 7) === mes).length;
  const ult = todas[0];   // la más nueva primero
  const cuenta0 = {}; todas.forEach(c => { if (c.categoria) cuenta0[c.categoria] = (cuenta0[c.categoria] || 0) + 1; });
  const top = Object.entries(cuenta0).sort((a, b) => b[1] - a[1])[0];
  $('cons-kpi').innerHTML = [
    ['Registros en total', String(todas.length), todas.length === 1 ? 'registro' : 'registros', 'Todo tu historial de soporte'],
    ['Consultas este mes', String(delMes), delMes === 1 ? 'consulta' : 'consultas', 'En lo que va del mes'],
    ['Lo que más consultás', top ? top[0] : '—', '', top ? top[1] + (top[1] === 1 ? ' consulta' : ' consultas') : ''],
    ['Tiempo de soporte este mes', fmtHoras(todas.filter(c => String(c.created_at).slice(0, 7) === mes).reduce((a, c) => a + horasDe(c), 0)), '', 'Tiempo consumido en el mes']
  ].map(([t, v, u, sub], i) => `<div class="cm-hero${i === 3 ? ' cm-hero--t' : ''}"><small>${esc(t)}</small><strong class="${v.length > 12 ? 'ck-long' : ''}">${esc(v)}${u ? '<span>' + u + '</span>' : ''}</strong><p>${esc(sub)}</p></div>`).join('');
  renderMetricasCons();
  pintarConsultas();
  aplicarTabCons();
}

function pintarConsultas() {
  const lista = consultasFiltradas();
  const todas = P.consultas || [];
  $('cons-cant').textContent = todas.length ? (lista.length === todas.length ? todas.length + (todas.length === 1 ? ' registro' : ' registros') : 'Mostrando ' + lista.length + ' de ' + todas.length + ' registros') : '';
  if (!todas.length) { $('cons-lista').innerHTML = '<div class="card vacio" style="padding:34px">Todavía no hay consultas registradas. Cuando nos escribas por soporte, vas a ver acá cada consulta con su respuesta.</div>'; return; }
  if (!lista.length) { $('cons-lista').innerHTML = '<div class="vacio">No encontramos consultas con esos filtros.</div>'; return; }
  let mesAct = '', html = '';
  lista.forEach(c => {
    const d = new Date(c.created_at);
    const mes = d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
    if (mes !== mesAct) { mesAct = mes; html += `<div class="cons-mes">${esc(mes.replace(/^./, x => x.toUpperCase()))}</div>`; }
    const [et, cl] = ESTADO_CONS[c.resuelto] || [null, ''];
    const meta = [c.contacto ? 'Consultó ' + esc(c.contacto) : '', c.asesor ? 'Te atendió ' + esc(c.asesor) : ''].filter(Boolean).join(' · ');
    html += `<div class="cn" data-cons="${esc(c.id)}" tabindex="0">
      <div class="cn-h"><div class="cn-d"><b>${d.getDate()}</b><small>${d.toLocaleDateString('es-AR', { month: 'short' }).replace('.', '')}</small></div>
        <div class="cn-t"><b>${esc(c.categoria || 'Consulta')}${c.subtema ? ' · ' + esc(c.subtema) : ''}</b>${c.descripcion ? '<small>' + esc(c.descripcion.length > 130 ? c.descripcion.slice(0, 130) + '…' : c.descripcion) + '</small>' : ''}${meta ? '<em class="cn-m">' + meta + '</em>' : ''}</div>
        ${c.repetida === 'si' ? '<span class="chip c-wa cn-rep" title="Ya habías consultado algo parecido antes">↻ Repetida</span>' : ''}<span class="cn-c">›</span></div></div>`;
  });
  $('cons-lista').innerHTML = html;
}
RENDERS.push(renderConsultas);
ALENTRAR.consultas = renderConsultas;

$('cons-q').addEventListener('input', pintarConsultas);
$('cons-cat').addEventListener('change', pintarConsultas);
$('cons-mes').addEventListener('change', pintarConsultas);
// Modal con el detalle de un registro
function abrirModalConsulta(id) {
  const c = (P.consultas || []).find(x => x.id === id); if (!c) return;
  const d = new Date(c.created_at), [et, cl] = ESTADO_CONS[c.resuelto] || [null, ''];
  const tile = (k, v) => v ? `<div class="tm-ti"><small>${k}</small><b>${v}</b></div>` : '';
  const remota = c.conexion_remota && c.conexion_remota !== 'no' ? 'Sí' : '';
  const mat = c.material && c.material !== 'ninguno' && c.material !== 'no' ? esc(c.material) : '';
  // Cómo se resolvió: pasos de la Base de soluciones (numerados) o, si no hay, el texto guardado en la consulta
  const pasos = Array.isArray(c.solucion_pasos) ? c.solucion_pasos.map(x => String(x).trim()).filter(Boolean) : [];
  const solHtml = pasos.length
    ? `<div class="tm-sec"><h4>Cómo se resolvió</h4><div class="cm-sol"><ol class="cm-pasos">${pasos.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div></div>`
    : (c.solucion ? `<div class="tm-sec"><h4>Cómo se resolvió</h4><div class="cm-sol"><p class="cm-tx">${esc(c.solucion)}</p></div></div>` : '');
  let m = document.getElementById('cm-over');
  if (!m) {
    m = document.createElement('div'); m.id = 'cm-over'; m.className = 'tm-over';
    m.addEventListener('click', ev => { if (ev.target === m || ev.target.closest('[data-cm-cerrar]')) m.classList.remove('on'); });
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape') m.classList.remove('on'); });
    document.body.appendChild(m);
  }
  m.innerHTML = `<div class="tm-box" role="dialog" aria-modal="true"><button class="tm-x" type="button" data-cm-cerrar aria-label="Cerrar">✕</button>
    <div class="tm-eb">Consulta · ${esc(d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' }))}</div>
    <h2 class="tm-t">${esc(c.subtema || c.categoria || 'Consulta')}</h2>
    <div class="tm-ch">${c.categoria ? `<span class="chip c-gr">${esc(c.categoria)}</span>` : ''}${c.repetida === 'si' ? '<span class="chip c-wa">↻ Consulta repetida</span>' : ''}</div>
    <div class="tm-grid">${tile('Consultó', esc(c.contacto || ''))}${tile('Te atendió', esc(c.asesor || ''))}${tile('Conexión remota', remota)}${tile('Material', mat)}${tile('Tiempo dedicado', horasDe(c) > 0 ? esc(fmtHoras(horasDe(c))) : '')}</div>
    ${c.descripcion ? `<div class="tm-sec"><h4>Qué consultaste</h4><p class="cm-tx">${esc(c.descripcion)}</p></div>` : ''}
    ${solHtml}</div>`;
  m.classList.add('on');
}
$('cons-lista').addEventListener('click', ev => { const n = ev.target.closest('[data-cons]'); if (n) abrirModalConsulta(n.dataset.cons); });
$('cons-lista').addEventListener('keydown', ev => { if (ev.key === 'Enter') { const n = ev.target.closest('[data-cons]'); if (n) abrirModalConsulta(n.dataset.cons); } });

// Torta de categorías: al pasar el mouse por una porción (o por su fila) el centro dice cuál es
function _tortaResaltar(ev, entrando) {
  const el = ev.target.closest('.cm-arc, .cm-pie li'); if (!el) return;
  const pie = el.closest('.cm-pie'), c = pie.querySelector('.cm-pie-c');
  pie.querySelectorAll('.cm-arc').forEach(a => a.classList.toggle('dim', entrando && a.dataset.i !== el.dataset.i));
  pie.querySelectorAll('li').forEach(l => l.classList.toggle('on', entrando && l.dataset.i === el.dataset.i));
  c.innerHTML = entrando ? `<span class="cm-pie-k">${esc(el.dataset.k)}</span><b>${esc(el.dataset.n)}</b><small class="pc">${esc(el.dataset.p)}% del total</small>` : c.dataset.def;
}
$('cons-met').addEventListener('mouseover', ev => _tortaResaltar(ev, true));
$('cons-met').addEventListener('mouseout', ev => { if (ev.target.closest('.cm-arc, .cm-pie li')) _tortaResaltar(ev, false); });


// Capacitaciones: el botón todavía no lleva a ningún lado (se define más adelante)
$('cons-met').addEventListener('click', ev => { if (ev.target.closest('#tp-cap')) toast('Muy pronto vas a poder ver acá las capacitaciones.'); });
