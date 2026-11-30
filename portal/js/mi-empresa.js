// ───────────── Mi empresa: datos, empresas, usuarios de Salario y archivos ─────────────
const CAMPOS_DATOS = [
  ['razon_social', 'Razón social', true], ['cuit', 'CUIT'], ['cant_legajos', 'Cant. de legajos'],
  ['domicilio', 'Domicilio', true], ['tipo_empleador', 'Tipo de empleador'], ['obra_social', 'Obra social'], ['art', 'ART'],
  ['actividad_principal', 'Actividad principal', true], ['convenios', 'Convenios', true]
];
const vacioDato = v => v === null || v === undefined || String(v).trim() === '';
const empresaCompleta = e => CAMPOS_DATOS.every(([k]) => !vacioDato(e[k]));

// Datos del cliente tal como los tiene el equipo en Salario Gestión (solo lectura)
const TIPO_CLI_TXT = { empresa: 'Empresa', estudio: 'Estudio contable', colegio: 'Colegio', municipalidad: 'Municipalidad' };
// Empresas de Salario: llegan como texto ("NOMBRE-860 Empleados") o como objeto {nombre, cuit}
function parsearEmpresasSalario(arr) {
  return (Array.isArray(arr) ? arr : []).map(e => {
    const obj = e && typeof e === 'object' ? e : null;
    const texto = String(obj ? (obj.nombre || obj.razon_social || obj.empresa || '') : (e || '')).trim();
    // El nombre puede traer pegada la cantidad: "NOMBRE S.A.-860 Empleados" (en texto o dentro del objeto)
    const t = texto.match(/(\d+)\s*(?:empleados?|legajos?)\s*$/i);
    let nombre = texto, cant = obj ? (obj.empleados ?? obj.legajos ?? obj.cantidad ?? null) : null;
    if (t) { nombre = texto.slice(0, t.index).replace(/[\s\-–—‐‑−:|(]+$/, '').trim(); if (cant === null || cant === '') cant = +t[1]; }
    return { nombre, cuit: obj ? (obj.cuit || '') : '', empleados: cant === null || cant === '' ? null : Number(cant) };
  }).filter(e => e.nombre);
}
const normEmp = n => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').toUpperCase();
// Variación de cada empresa contra el mes anterior del historial: { 'NOMBRE': +3 }, y el nombre del mes anterior
function variacionEmpresas() {
  const porMes = {};
  (P.historial || []).forEach(h => {
    const k = h.anio + '-' + String(h.mes).padStart(2, '0'), g = porMes[k] || (porMes[k] = {});
    parsearEmpresasSalario(h.empresas).forEach(e => { if (e.empleados !== null) g[normEmp(e.nombre)] = (g[normEmp(e.nombre)] || 0) + e.empleados; });
  });
  const claves = Object.keys(porMes).sort();
  if (claves.length < 2) return null;
  const act = porMes[claves[claves.length - 1]], prev = porMes[claves[claves.length - 2]], [y, m] = claves[claves.length - 2].split('-');
  const delta = {}; Object.keys(act).forEach(n => { if (n in prev) delta[n] = act[n] - prev[n]; else delta[n] = 'nueva'; });
  return { delta, mes: new Date(+y, +m - 1, 1).toLocaleDateString('es-AR', { month: 'long' }) };
}
// ───────────── Tus empresas (cliente de soporte): las empresas que liquida en Salario, mes a mes ─────────────
let _esSel = null, _esFiltro = '';
const MES_LARGO = (k) => { const [y, m] = k.split('-'); return new Date(+y, +m - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase()); };
const MES_CORTO = (k) => { const [y, m] = k.split('-'); return new Date(+y, +m - 1, 1).toLocaleDateString('es-AR', { month: 'short' }).replace('.', '').replace(/^./, c => c.toUpperCase()); };
const nfmt = n => Number(n).toLocaleString('es-AR');
const signo = d => d > 0 ? '▲ +' + nfmt(d) : d < 0 ? '▼ ' + nfmt(d) : '＝ 0';
const claseD = d => d > 0 ? 'up' : d < 0 ? 'dn' : 'eq';

// Serie mensual por empresa a partir del historial de Salario (varias bases del mismo mes se suman)
function esDatos() {
  const meses = {}, empresas = {};
  (P.historial || []).forEach(h => {
    const k = h.anio + '-' + String(h.mes).padStart(2, '0'); meses[k] = true;
    parsearEmpresasSalario(h.empresas).forEach(e => {
      if (e.empleados === null) return;
      const n = normEmp(e.nombre), o = empresas[n] || (empresas[n] = { nombre: e.nombre, cuit: e.cuit || '', vals: {} });
      o.vals[k] = (o.vals[k] || 0) + e.empleados; if (e.cuit && !o.cuit) o.cuit = e.cuit;
    });
  });
  const claves = Object.keys(meses).sort();
  // Si todavía no hay historial, se usa el dato actual de Salario como único mes
  if (!claves.length && P.misDatos) {
    const k = new Date().toISOString().slice(0, 7); claves.push(k);
    parsearEmpresasSalario(P.misDatos.empresas).forEach(e => { if (e.empleados !== null) empresas[normEmp(e.nombre)] = { nombre: e.nombre, cuit: e.cuit || '', vals: { [k]: e.empleados } }; });
  }
  const ultimo = claves[claves.length - 1];
  const lista = Object.values(empresas).filter(e => ultimo && e.vals[ultimo] !== undefined).sort((a, b) => b.vals[ultimo] - a.vals[ultimo]);
  return { claves, ultimo, lista };
}

let _esOrden = 'legajos', _esCache = null;
// Mini línea de evolución (últimos 6 meses) para cada fila
function esSpark(e, claves) {
  const ks = claves.slice(-6), vs = ks.map(k => e.vals[k] === undefined ? null : e.vals[k]);
  const pts = vs.map((v, i) => v === null ? null : [i, v]).filter(Boolean);
  if (pts.length < 2) return '<span class="es-sp-na">—</span>';
  const mn = Math.min(...pts.map(p => p[1])), mx = Math.max(...pts.map(p => p[1])), r = (mx - mn) || 1;
  const xy = pts.map(p => `${(p[0] / (ks.length - 1) * 96 + 2).toFixed(1)},${(26 - (p[1] - mn) / r * 22).toFixed(1)}`);
  const ult = xy[xy.length - 1].split(',');
  return `<svg class="es-sp" viewBox="0 0 100 30" preserveAspectRatio="none"><polyline points="${xy.join(' ')}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${ult[0]}" cy="${ult[1]}" r="2.6" fill="currentColor"/></svg>`;
}

function esFilasHtml() {
  const { claves, ultimo, lista } = _esCache, prevK = claves[claves.length - 2], q = normEmp(_esFiltro);
  const delta = e => prevK && e.vals[prevK] !== undefined ? e.vals[ultimo] - e.vals[prevK] : null;
  let vis = lista.filter(e => !q || normEmp(e.nombre).includes(q));
  if (_esOrden === 'cambio') vis = vis.slice().sort((x, y) => Math.abs(delta(y) || 0) - Math.abs(delta(x) || 0));
  else if (_esOrden === 'az') vis = vis.slice().sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
  if (!vis.length) return '<p class="es-none">No hay empresas que coincidan con la búsqueda.</p>';
  return vis.map(e => { const d = delta(e);
    const pill = d === null ? (prevK ? '<u class="es-d nu">Nueva</u>' : '<u class="es-d eq">—</u>') : `<u class="es-d ${claseD(d)}">${signo(d)}</u>`;
    return `<button type="button" class="es-r ${d === null ? 'eq' : claseD(d)}" data-es-sel="${esc(e.nombre)}"><i>${esc(iniciales(e.nombre))}</i><span class="es-rn"><b>${esc(e.nombre)}</b>${e.cuit ? `<small>CUIT ${esc(e.cuit)}</small>` : ''}</span><span class="es-rl"><strong>${nfmt(e.vals[ultimo])}</strong><small>legajos</small></span>${pill}<span class="es-rs">${esSpark(e, claves)}</span><s>›</s></button>`; }).join('')
    + `<p class="es-cnt">${vis.length} de ${lista.length} empresas</p>`;
}

function renderEmpresasSoporte() {
  const cont = $('e-empresas'); if (!cont) return;
  cont.classList.add('es-on');
  const head = document.querySelector('#itp-empresas .pg-head');
  if (head) { head.querySelector('.eye').textContent = 'Soporte'; head.querySelector('p').textContent = 'Las empresas que liquidás en Salario: legajos de cada una y cómo cambiaron mes a mes.'; const b = head.querySelector('[data-emp="nueva"]'); if (b) b.style.display = 'none'; }
  _esCache = esDatos();
  const { claves, ultimo, lista } = _esCache;
  if (!lista.length) { cont.innerHTML = '<div class="md-d es-vacio"><b>Todavía no recibimos las empresas de Salario</b><p>Cuando Salario nos envíe los datos de tu base, vas a ver acá cada empresa con sus legajos y su evolución.</p></div>'; return; }
  const prevK = claves[claves.length - 2];
  const totAct = lista.reduce((a, e) => a + e.vals[ultimo], 0);
  const totPrev = prevK ? lista.reduce((a, e) => a + (e.vals[prevK] || 0), 0) : null;
  const dTot = totPrev === null ? null : totAct - totPrev;
  cont.innerHTML = `
    <div class="es-strip">
      <div><b>${lista.length}</b><small>${lista.length === 1 ? 'empresa' : 'empresas'}</small></div>
      <div><b>${nfmt(totAct)}</b><small>legajos · ${esc(MES_LARGO(ultimo))}</small></div>
      <div>${dTot === null ? '<b class="es-na">—</b>' : `<b class="${claseD(dTot)}">${signo(dTot)}</b>`}<small>${prevK ? 'vs. ' + esc(MES_LARGO(prevK)) : 'sin mes anterior'}</small></div>
    </div>
    <div class="es-bar">
      <input id="es-q" type="search" placeholder="Buscar empresa o CUIT…" autocomplete="off" value="${esc(_esFiltro)}" />
      <select id="es-ord"><option value="legajos">Más legajos</option><option value="cambio">Mayor cambio</option><option value="az">A – Z</option></select>
    </div>
    <div class="es-rows" id="es-rows">${esFilasHtml()}</div>`;
  $('es-ord').value = _esOrden;
}

// Modal con el detalle mes a mes de una empresa
function esAbrirModal(nombre) {
  const { claves, ultimo, lista } = _esCache || esDatos(), sel = lista.find(e => e.nombre === nombre); if (!sel) return;
  const prevK = claves[claves.length - 2], totAct = lista.reduce((a, e) => a + e.vals[ultimo], 0);
  const ks = claves.slice(-12), cur = sel.vals[ultimo];
  const valEn = k => sel.vals[k] === undefined ? null : sel.vals[k];
  const dif = k => (k && valEn(k) !== null) ? cur - valEn(k) : null;
  const k3 = claves[claves.length - 4], kPrim = claves.find(k => valEn(k) !== null && k !== ultimo);
  const tile = (t, k) => { const d = dif(k); return `<div class="es-k"><small>${t}</small>${d === null ? '<b class="es-na">—</b><em>Sin dato</em>' : `<b class="${claseD(d)}">${signo(d)}</b><em>${esc(MES_LARGO(k))}: ${nfmt(valEn(k))}</em>`}</div>`; };
  const maxV = Math.max(1, ...ks.map(k => valEn(k) || 0));
  const cols = ks.map((k, i) => { const v = valEn(k), ant = i > 0 ? valEn(ks[i - 1]) : null, d = v !== null && ant !== null ? v - ant : null;
    return `<div class="es-c${k === ultimo ? ' hoy' : ''}"><em>${v === null ? '' : nfmt(v)}</em><i><b style="height:${v === null ? 0 : Math.max(4, Math.round(v / maxV * 100))}%"></b></i><span>${esc(MES_CORTO(k))}</span><u class="${d === null ? '' : claseD(d)}">${d === null ? '' : (d > 0 ? '+' : '') + d}</u></div>`; }).join('');
  const filas = ks.slice().reverse().map(k => { const v = valEn(k), idx = ks.indexOf(k), ant = idx > 0 ? valEn(ks[idx - 1]) : null, d = v !== null && ant !== null ? v - ant : null, pc = d !== null && ant ? d / ant * 100 : null;
    return `<tr><td>${esc(MES_LARGO(k))}</td><td>${v === null ? '—' : nfmt(v)}</td><td>${d === null ? '—' : `<u class="es-d ${claseD(d)}">${signo(d)}</u>`}</td><td>${pc === null ? '—' : (pc > 0 ? '+' : '') + pc.toFixed(1).replace('.', ',') + '%'}</td></tr>`; }).join('');
  let ov = $('es-modal');
  if (!ov) { ov = document.createElement('div'); ov.id = 'es-modal'; ov.className = 'es-ov'; document.body.appendChild(ov);
    ov.addEventListener('click', ev => { if (ev.target === ov || ev.target.closest('[data-es-x]')) ov.classList.remove('on'); });
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape') ov.classList.remove('on'); }); }
  ov.innerHTML = `<div class="es-box"><button type="button" class="es-x" data-es-x aria-label="Cerrar">×</button>
    <div class="es-dh"><i>${esc(iniciales(sel.nombre))}</i><div><h2>${esc(sel.nombre)}</h2><p>${sel.cuit ? 'CUIT ' + esc(sel.cuit) + ' · ' : ''}${totAct ? Math.round(cur / totAct * 100) : 0}% de tus legajos</p></div>
      <div class="es-big"><strong>${nfmt(cur)}</strong><span>legajos</span></div></div>
    <div class="es-ks">${tile('Vs. mes anterior', prevK)}${tile('Vs. hace 3 meses', k3)}${tile('Vs. primer registro', kPrim)}</div>
    <h3 class="es-h3">Evolución mes a mes</h3><div class="es-cols">${cols}</div>
    <h3 class="es-h3">Detalle por mes</h3>
    <table class="es-tb"><thead><tr><th>Mes</th><th>Legajos</th><th>Diferencia</th><th>Variación</th></tr></thead><tbody>${filas}</tbody></table></div>`;
  ov.classList.add('on');
}
$('e-empresas').addEventListener('click', ev => { const b = ev.target.closest('[data-es-sel]'); if (b) esAbrirModal(b.dataset.esSel); });
$('e-empresas').addEventListener('input', ev => { if (ev.target.id === 'es-q') { _esFiltro = ev.target.value; $('es-rows').innerHTML = esFilasHtml(); } });
$('e-empresas').addEventListener('change', ev => { if (ev.target.id === 'es-ord') { _esOrden = ev.target.value; $('es-rows').innerHTML = esFilasHtml(); } });

// ── Empresas a liquidar: pocas → tarjetas; muchas (más de 6) → lista compacta con buscador, orden y scroll ──
let _egEmp = [], _egVari = null, _egFiltro = '', _egOrden = 'legajos';
const egPill = (e, vari) => {
  const d = vari && vari.delta[normEmp(e.nombre)]; if (d === undefined || d === null) return '';
  const mes = esc(vari.mes);
  return d === 'nueva' ? `<span class="eg-d nu">Nueva</span><small>no estaba en ${mes}</small>`
    : d > 0 ? `<span class="eg-d up">▲ +${d}</span><small>vs ${mes}</small>`
    : d < 0 ? `<span class="eg-d dn">▼ ${d}</span><small>vs ${mes}</small>`
    : `<span class="eg-d eq">＝ Sin cambios</span><small>vs ${mes}</small>`;
};
function egFilas() {
  const tot = _egEmp.reduce((a, e) => a + (Number(e.empleados) || 0), 0), max = Math.max(1, ...(_egEmp.map(e => Number(e.empleados) || 0)));
  const q = normEmp(_egFiltro);
  let lista = _egEmp.filter(e => !q || normEmp(e.nombre).includes(q));
  lista = lista.slice().sort((a, b) => _egOrden === 'nombre' ? a.nombre.localeCompare(b.nombre, 'es') : (Number(b.empleados) || 0) - (Number(a.empleados) || 0));
  const filas = lista.map(e => { const n = Number(e.empleados) || 0, pc = totEmpPct(n, tot);
    return `<div class="eg-r"><i>${esc(iniciales(e.nombre))}</i><b title="${esc(e.nombre)}">${esc(e.nombre)}</b><span class="eg-rb"><u style="width:${Math.round(n / max * 100)}%"></u></span><span class="eg-rp">${pc}%</span><strong>${e.empleados === null ? '—' : esc(String(n))}</strong><span class="eg-rd">${egPill(e, _egVari)}</span></div>`; }).join('');
  return { html: filas || '<p class="muted sm" style="padding:18px 6px">No encontramos empresas con ese nombre.</p>', n: lista.length };
}
const totEmpPct = (n, tot) => tot ? Math.round(n / tot * 100) : 0;
function egHtml(emp, vari) {
  _egEmp = emp; _egVari = vari;
  const tot = emp.reduce((a, e) => a + (Number(e.empleados) || 0), 0);
  if (emp.length <= 6) {
    return `<div class="eg-h"><span>Empresas a liquidar</span><b>${emp.length}</b></div>
      <div class="eg-grid">${emp.map(e => { const n = Number(e.empleados) || 0, pc = totEmpPct(n, tot); return `<div class="eg-t">
        <div class="eg-n"><i>${esc(iniciales(e.nombre))}</i><b>${esc(e.nombre)}</b></div>
        ${e.cuit ? '<div class="eg-c">CUIT ' + esc(e.cuit) + '</div>' : ''}
        <div class="eg-v"><strong>${e.empleados === null ? '—' : esc(String(n))}</strong><span>${n === 1 ? 'legajo' : 'legajos'}</span></div>
        <div class="eg-b"><u style="width:${pc}%"></u></div>
        <div class="eg-f"><span>${pc}% del total</span><div>${egPill(e, vari)}</div></div></div>`; }).join('')}</div>`;
  }
  const f = egFilas();
  return `<div class="eg-h"><span>Empresas a liquidar</span><b>${emp.length}</b><em>${tot} legajos en total</em></div>
    <div class="eg-tools"><input id="eg-q" type="search" placeholder="Buscar empresa…" autocomplete="off" value="${esc(_egFiltro)}" />
      <select id="eg-o"><option value="legajos"${_egOrden === 'legajos' ? ' selected' : ''}>Más legajos primero</option><option value="nombre"${_egOrden === 'nombre' ? ' selected' : ''}>Orden alfabético</option></select></div>
    <div class="eg-lista"><div class="eg-scroll" id="eg-scroll">${f.html}</div><div class="eg-pie" id="eg-pie">${f.n === emp.length ? emp.length + ' empresas' : f.n + ' de ' + emp.length + ' empresas'}</div></div>`;
}
// Buscador y orden de la lista compacta: solo se redibuja la lista (así no se pierde el foco)
document.addEventListener('input', ev => { if (ev.target.id === 'eg-q') { _egFiltro = ev.target.value; egRefrescar(); } });
document.addEventListener('change', ev => { if (ev.target.id === 'eg-o') { _egOrden = ev.target.value; egRefrescar(); } });
function egRefrescar() {
  const f = egFilas(), sc = document.getElementById('eg-scroll'), pie = document.getElementById('eg-pie'); if (!sc) return;
  sc.innerHTML = f.html; pie.textContent = f.n === _egEmp.length ? _egEmp.length + ' empresas' : f.n + ' de ' + _egEmp.length + ' empresas';
}

function _datosGestionHtml() {
  const m = P.misDatos;
  if (!m) return '<div class="vacio">Todavía no hay datos cargados.</div>';
  const lista = a => (Array.isArray(a) ? a : []).filter(Boolean);
  const emp = parsearEmpresasSalario(m.empresas), vari = variacionEmpresas();
  const motor = { mysql: 'MySQL', dbf: 'DBF' }[m.motor] || m.motor;
  const filas = [
    ['Razón social', m.razon_social, true], ['CUIT', m.cuit], ['Tipo de cliente', TIPO_CLI_TXT[m.tipo] || m.tipo],
    ['Teléfono', m.telefono], ['Servicio', m.area === 'impl' ? 'Implementación' : 'Soporte'],
    ['Versión de Salario', m.version], ['Base de datos', motor],
    ['Legajos', m.legajos], ['Personas (CUIL)', m.cuiles === m.legajos ? null : m.cuiles],   // si coinciden, solo se muestra Legajos
    ['Convenios', lista(m.convenios).join(', '), true]
  ].filter(([, v]) => !vacioDato(v));
  return `<div class="card-title" style="margin:0">Mis datos</div>
    <div class="datos" style="margin-top:14px">${filas.map(([l, v, ancho]) => `<div${ancho ? ' style="grid-column:1/-1"' : ''}><span>${l}</span>${esc(String(v))}</div>`).join('')}</div>
    ${emp.length ? egHtml(emp, vari) : ''}
    <p class="muted sm" style="margin-top:14px">Son los datos que tenemos cargados de tu empresa. Si algo cambió, escribinos por el chat y lo actualizamos.</p>`;
}

let _empSel = null;
let _uEdit = null;   // usuario de Salario que se está editando   // empresa elegida en la lista (se conserva al redibujar)
function renderMiEmpresa() {
  if (!P.cliente) return;
  const p = P.principal;

  // Datos
  $('e-datos').innerHTML = p
    ? `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div class="card-title" style="margin:0">Mis datos</div><button class="btn sec sm" type="button" data-emp="editar" data-id="${esc(p.id)}">✏️ Editar</button></div>
       <div class="datos" style="margin-top:14px">${CAMPOS_DATOS.map(([k, l, ancho]) => `<div${ancho ? ' style="grid-column:1/-1"' : ''}><span>${l}</span>${vacioDato(p[k]) ? '<i class="chip-vacio">Sin completar</i>' : esc(p[k])}</div>`).join('')}</div>`
    : _datosGestionHtml();

  // Empresas (pestaña de Implementación): se pueden cargar en cualquier momento
  const declaradas = P.prep && P.prep.empresas_declaradas;
  const otras = P.empresas.filter(e => !e.es_principal);
  // La empresa del cliente (con la que ingresa) no va en esta lista: se ve y se edita en "Mi perfil".
  // Un estudio no se cuenta a sí mismo entre las empresas que liquida; el resto de los clientes sí.
  const base = P.cliente && P.cliente.tipo === 'estudio' ? otras.length : P.empresas.length;
  const falta = declaradas ? Math.max(0, declaradas - base) : 0;
  // Maestro-detalle: a la izquierda la lista de empresas, a la derecha el detalle de la elegida
  if (!otras.some(e => e.id === _empSel)) _empSel = (otras[0] || {}).id || null;
  const titulo = e => e.nombre || e.razon_social || 'Empresa';
  const items = otras.map(e => `<button type="button" class="md-i${e.id === _empSel ? ' on' : ''}" data-emp-sel="${esc(e.id)}"><span class="av">${esc(iniciales(titulo(e)))}</span><span class="md-t"><b>${esc(titulo(e))}</b><small>${e.es_principal ? 'Empresa del cliente' : 'Empresa'}</small></span><i class="md-e ${empresaCompleta(e) ? 'ok' : 'wa'}" title="${empresaCompleta(e) ? 'Datos completos' : 'Faltan datos'}"></i></button>`).join('')
    + (falta ? `<button type="button" class="md-i md-falta" data-emp="nueva"><span class="av">+</span><span class="md-t"><b>Falta cargar ${falta} ${falta === 1 ? 'empresa' : 'empresas'}</b><small>Indicaste ${declaradas} en total</small></span></button>` : '');
  const sel = otras.find(e => e.id === _empSel);
  let det;
  if (!sel) det = '<div class="vacio"><b style="display:block;font-size:18px;margin-bottom:6px">Todavía no cargaste otras empresas</b>Acá van las empresas que liquidás, sin contar la tuya. Tu empresa la ves en Mi perfil.<br><br><button class="btn" type="button" data-emp="nueva">+ Agregar empresa</button></div>';
  else {
    const archivos = (P.docs || []).filter(d => d.empresa_id === sel.id);
    const cargados = CAMPOS_DATOS.filter(([k]) => !vacioDato(sel[k])).length;
    det = `<div class="md-dh"><div><h2>${esc(titulo(sel))}</h2><p>${sel.nombre && sel.nombre !== sel.razon_social ? 'Razón social: ' + esc(sel.razon_social) : (sel.es_principal ? 'Empresa del cliente' : 'Empresa')}${sel.cuit ? ' · CUIT ' + esc(sel.cuit) : ''}</p></div>
      <div class="md-ac"><span class="chip ${empresaCompleta(sel) ? 'c-ok' : 'c-wa'}">${empresaCompleta(sel) ? 'Datos completos' : 'Faltan datos'}</span>
      <button class="btn sec sm" type="button" data-emp="editar" data-id="${esc(sel.id)}">${empresaCompleta(sel) ? 'Editar' : 'Completar'}</button>
      ${!sel.es_principal ? `<button class="btn sec sm" type="button" data-emp="borrar" data-id="${esc(sel.id)}">Quitar</button>` : ''}</div></div>
      <div class="md-pr"><i><b style="width:${Math.round(cargados / CAMPOS_DATOS.length * 100)}%"></b></i><span>${cargados} de ${CAMPOS_DATOS.length} datos</span></div>
      <div class="md-datos">${CAMPOS_DATOS.map(([k, l, ancho]) => `<div${ancho ? ' class="w"' : ''}><span>${l}</span>${vacioDato(sel[k]) ? '<i class="chip-vacio">Sin completar</i>' : esc(sel[k])}</div>`).join('')}</div>
      <div class="md-ar"><h3>Archivos de esta empresa · ${archivos.length}</h3>${archivos.length ? archivos.map(d => `<div class="up"><div class="up-i"><b>${esc(d.nombre)}</b><small>${esc(NOMBRE_CAT[d.categoria] || 'Archivo')} · ${fmtFecha(d.created_at)}</small></div><div class="up-f"><button class="btn sec sm" type="button" data-arch="ver" data-doc="${esc(d.id)}">Ver</button></div></div>`).join('') : '<p class="muted sm">Todavía no subiste archivos para esta empresa.</p>'}</div>`;
  }
  $('e-empresas').innerHTML = `<aside class="md-l">${items}</aside><section class="md-d">${det}</section>`;
  if (!tieneImpl()) renderEmpresasSoporte();

  // Usuarios de Salario
  $('e-usuarios').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px;flex-wrap:wrap"><div class="card-title" style="margin:0">Personas con acceso a Salario · ${P.usuarios.length}</div><button class="btn sm" type="button" id="u-mas">+ Pedir un usuario nuevo</button></div>
    ${P.usuarios.map(u => _uEdit === u.id
      ? `<div class="emp u-fila"><div class="av">${esc(iniciales(u.nombre))}</div><div class="t"><input id="u-edit-nom" maxlength="120" value="${esc(u.nombre)}" placeholder="Nombre y apellido" /></div><button class="btn sm" type="button" data-u-save="${esc(u.id)}">Guardar</button><button class="btn sec sm" type="button" data-u-cancel="1">Cancelar</button></div>`
      : `<div class="emp u-fila"><div class="av">${esc(iniciales(u.nombre))}</div><div class="t"><b>${esc(u.nombre)}</b><small>Usuario de Salario</small></div><span class="chip ${u.creado ? 'c-ok' : 'c-wa'}">${u.creado ? 'Acceso creado' : '⏳ Acceso pendiente'}</span><button class="btn sec sm" type="button" data-u-edit="${esc(u.id)}">Editar</button><button class="btn sec sm u-del" type="button" data-u-del="${esc(u.id)}">Quitar</button></div>`).join('') || '<div class="vacio">Todavía no indicaste quiénes van a usar Salario.</div>'}
    <div class="ep" id="u-nuevo" style="margin-top:10px;padding:12px;border:1px solid var(--orline);background:var(--orb);border-radius:var(--radius)">
      <label style="margin-top:0">Nombre y apellido</label><input id="u-nom" maxlength="120" placeholder="Nombre y apellido" />
      <button class="btn sm" type="button" id="u-enviar" style="margin-top:10px">Enviar pedido</button></div>`;

  // Archivos
  const grupo = (titulo, lista, cliente) => `<details class="up-emp" ${cliente ? 'open' : ''}><summary><span class="nm">${esc(titulo)}</span><span class="cnt">${lista.length} ${lista.length === 1 ? 'archivo' : 'archivos'}</span></summary>
    ${lista.map(d => `<div class="up"><div class="up-i"><b>${esc(d.nombre)}</b><small>${esc(NOMBRE_CAT[d.categoria] || (cliente ? 'Archivo' : 'Compartido por tu equipo'))}</small></div>
      <div class="up-f">${cliente ? htmlArchivoCargado(d) : `<button class="btn sec sm" type="button" data-arch="ver" data-doc="${esc(d.id)}">Descargar</button>`}</div></div>`).join('') || '<div class="up"><div class="up-i"><small>Todavía no hay archivos.</small></div></div>'}</details>`;
  $('e-archivos').innerHTML = `<div class="card-title">Archivos que subiste · ${P.docs.length}</div>` +
    grupo(p ? p.razon_social : 'Tus archivos', P.docs, true) + grupo('Documentos de Salario para vos', P.docsEquipo, false);
}
const NOMBRE_CAT = { logo: 'Logo', firma: 'Firma', liquidacion: 'Liquidación', control: 'Excel de control' };
RENDERS.push(renderMiEmpresa);
ALENTRAR.empresa = renderMiEmpresa;

// Pestañas y acciones
// Acciones de la pestaña Empresas (dentro de Implementación)
$('itp-empresas').addEventListener('click', ev => {
  const b = ev.target.closest('[data-emp]');
  if (!b) {
    // Tocar una empresa de la lista muestra su detalle
    const s = ev.target.closest('[data-emp-sel]'); if (s) { _empSel = s.dataset.empSel; renderMiEmpresa(); }
    return;
  }
  const e = P.empresas.find(x => x.id === b.dataset.id);
  if (b.dataset.emp === 'editar' && e) abrirFormulario(e, !!e.es_principal);
  else if (b.dataset.emp === 'nueva') abrirFormulario(null, false);
  else if (b.dataset.emp === 'borrar' && e) borrarEmpresa(e);
});
$('v-empresa').addEventListener('click', async ev => {
  const b = ev.target.closest('[data-emp]');
  if (b) {
    const e = P.empresas.find(x => x.id === b.dataset.id);
    if (b.dataset.emp === 'editar' && e) abrirFormulario(e, !!e.es_principal);
    else if (b.dataset.emp === 'nueva') abrirFormulario(null, false);
    else if (b.dataset.emp === 'borrar' && e) borrarEmpresa(e);
    return;
  }
  // Usuarios de Salario: editar o quitar uno que ya existe (la función de la base reemplaza la lista completa)
  const uE = ev.target.closest('[data-u-edit]'), uD = ev.target.closest('[data-u-del]'), uS = ev.target.closest('[data-u-save]');
  if (uE) { _uEdit = uE.dataset.uEdit; renderMiEmpresa(); const i = $('u-edit-nom'); if (i) { i.focus(); i.select(); } return; }
  if (ev.target.closest('[data-u-cancel]')) { _uEdit = null; renderMiEmpresa(); return; }
  const guardarLista = async (nombres, msg) => {
    const { error } = await sb.rpc('portal_guardar_usuarios', { p_nombres: nombres });
    if (error) { toast(error.message || 'No se pudo guardar el cambio.'); return; }
    _uEdit = null; toast(msg); await cargarTodo(false);
  };
  if (uS) {
    const nom = ($('u-edit-nom').value || '').trim();
    if (nom.length < 2) { toast('Escribí el nombre y apellido.'); return; }
    const u = P.usuarios.find(x => x.id === uS.dataset.uSave);
    if (u && nom === u.nombre) { _uEdit = null; renderMiEmpresa(); return; }
    await guardarLista(P.usuarios.map(x => x.id === uS.dataset.uSave ? nom : x.nombre),
      u && u.creado ? 'Nombre actualizado. Como este usuario ya tenía acceso, avisanos por el chat para que lo ajustemos en Salario.' : 'Nombre actualizado.');
    return;
  }
  if (uD) {
    const u = P.usuarios.find(x => x.id === uD.dataset.uDel); if (!u) return;
    if (P.usuarios.length < 2) { toast('Tiene que quedar al menos una persona con acceso.'); return; }
    if (!confirm('¿Querés quitar a ' + u.nombre + ' de la lista?' + (u.creado ? '\n\nYa tiene acceso creado en Salario: avisanos por el chat para que también lo demos de baja.' : ''))) return;
    await guardarLista(P.usuarios.filter(x => x.id !== u.id).map(x => x.nombre), 'Quitamos a ' + u.nombre + ' de la lista.');
    return;
  }
  if (ev.target.id === 'u-mas') { $('u-nuevo').classList.toggle('on'); return; }
  if (ev.target.id === 'u-enviar') {
    const nom = $('u-nom').value.trim();
    if (nom.length < 2) { toast('Escribí el nombre y apellido.'); return; }
    // La función reemplaza la lista completa: se manda la actual más la persona nueva
    const { error } = await sb.rpc('portal_guardar_usuarios', { p_nombres: [...P.usuarios.map(u => u.nombre), nom] });
    if (error) { toast(error.message || 'No se pudo enviar el pedido.'); return; }
    toast('Listo. Avisamos a nuestro equipo de programación para que cree el usuario y la clave.');
    await cargarTodo(false);
  }
});
