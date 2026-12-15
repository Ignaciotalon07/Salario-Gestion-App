// ───────────── Documentos: lo que nos compartió Salario y lo que subió el cliente ─────────────
// "Compartidos por Salario": archivos del equipo que marcaron como visibles para el cliente
// (la base ya filtra: el cliente nunca ve los que el equipo no compartió).
// "Tus archivos": lo que subió él mismo, agrupado por tipo. Puede ver y quitar solo lo suyo.
const TIPOS_DOC = [
  ['logo', 'Logos'], ['firma', 'Firmas'], ['sello', 'Sellos'], ['liquidacion', 'PDF de liquidaciones'], ['control', 'Excel de control'],
  ['formulas', 'Excel de fórmulas'], ['empleados', 'Planilla de empleados'], ['explicativo', 'Documentos explicativos'], ['plan_cuentas', 'Plan de cuentas'], ['asientos', 'Asientos contables'], ['bancos', 'Bancos'], ['ganancias', 'Ganancias'], ['detalle_config', 'Detalle de configuración'], ['pdf', 'PDF'], ['excel', 'Excel'], ['word', 'Word'],
  ['imagen', 'Imágenes'], ['link', 'Links'], ['otro', 'Otros']
];
function tipoDoc(d) {
  if (d.url) return 'link';
  if (['logo', 'firma', 'sello', 'liquidacion', 'control', 'formulas', 'empleados', 'explicativo', 'plan_cuentas', 'asientos', 'bancos', 'ganancias', 'detalle_config'].includes(d.categoria)) return d.categoria;
  const ext = String(d.nombre || '').split('.').pop().toLowerCase();
  if (ext === 'pdf') return 'pdf';
  if (['xlsx', 'xls', 'xlsm', 'csv'].includes(ext)) return 'excel';
  if (['doc', 'docx', 'rtf'].includes(ext)) return 'word';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return 'imagen';
  return 'otro';
}
function gruposDoc(lista, propios) {
  return TIPOS_DOC.map(([k, titulo]) => {
    const items = lista.filter(d => tipoDoc(d) === k);
    if (!items.length) return '';
    return `<details class="up-emp" open><summary><span class="nm">${titulo}</span><span class="cnt">${items.length} ${items.length === 1 ? 'archivo' : 'archivos'}</span></summary>
      ${items.map(d => `<div class="up"><div class="up-i"><b>${esc(d.nombre)}</b><small>${fmtFecha(d.created_at)}${d.tamano_bytes ? ' · ' + kb(d.tamano_bytes) : ''}${d.empresa ? ' · ' + esc(d.empresa) : ''}</small></div>
        <div class="up-f">${propios && !d.url ? htmlArchivoCargado(d) : `<button class="btn sec sm" type="button" data-arch="ver" data-doc="${esc(d.id)}">${d.url ? 'Abrir link' : 'Descargar'}</button>`}</div></div>`).join('')}</details>`;
  }).join('');
}
// Lo que el equipo necesita del cliente. Un estudio contable no sube logo/firma ni liquidaciones (pasos que no le aplican).
function requeridosDoc() {
  const r = [];
  if (pasoAplica(4)) r.push({ cat: 'logo', nombre: 'Logo', ayuda: 'Imagen PNG o JPG, sin fondo', n: 1 }, { cat: 'firma', nombre: 'Firma del empleador', ayuda: 'Imagen PNG o JPG, sin fondo', n: 1 });
  if (pasoAplica(5)) r.push({ cat: 'liquidacion', nombre: 'PDF de liquidaciones', ayuda: 'Dos liquidaciones de meses distintos', n: 2 }, { cat: 'control', nombre: 'Excel de control', ayuda: 'Si lo tenés, con sus fórmulas', n: 1, opcional: true });
  return r;
}
const esEstudio = () => !!(P.cliente && P.cliente.tipo === 'estudio' && tieneImpl());   // el flujo por empresa es solo de implementación
const nombreEmp = e => e.nombre || e.razon_social || 'Empresa';
// Estudio contable: los archivos se suben y se muestran por cada una de las empresas que liquida (sin contar el estudio)
function renderDocumentosEstudio() {
  const otras = P.empresas.filter(e => !e.es_principal);
  const cuenta = id => P.docs.filter(d => d.empresa_id === id).length;
  $('d-check').innerHTML = `<div class="ck-h"><div><h2>Archivos de tus empresas</h2><p>Como estudio contable, subí acá los archivos de cada una de las empresas que liquidás: logo, firma, liquidaciones y lo que quieras compartirnos. Los ordenamos por empresa para que no se mezclen.</p></div>${otras.length ? `<span class="ck-n">${otras.length} ${otras.length === 1 ? 'empresa' : 'empresas'}</span>` : ''}</div>` + (otras.length
    ? otras.map(e => `<div class="ck-i ${cuenta(e.id) ? 'ok' : ''}"><span class="ck-m">${cuenta(e.id) ? '✓' : ''}</span><div class="ck-t"><b>${esc(nombreEmp(e))}</b><small>${cuenta(e.id) ? cuenta(e.id) + (cuenta(e.id) === 1 ? ' archivo subido' : ' archivos subidos') : 'Todavía no subiste archivos de esta empresa'}</small></div><button class="btn ${cuenta(e.id) ? 'sec' : ''} sm" type="button" data-subir-emp="${esc(e.id)}">${cuenta(e.id) ? 'Agregar archivos' : 'Subir archivos'}</button></div>`).join('')
    : '<div class="ck-i"><span class="ck-m"></span><div class="ck-t"><b>Primero cargá tus empresas</b><small>Agregá cada empresa en la pestaña Empresas y después subí sus archivos acá.</small></div><button class="btn sm" type="button" data-ir="empresas">Ir a Empresas</button></div>');
  // Todos los archivos del cliente, agrupados por empresa
  const grupos = otras.map(e => ({ titulo: nombreEmp(e), lista: P.docs.filter(d => d.empresa_id === e.id) }));
  const ids = new Set(otras.map(e => e.id));
  const sueltos = P.docs.filter(d => !ids.has(d.empresa_id));
  if (sueltos.length) grupos.push({ titulo: 'Otros archivos', lista: sueltos });
  $('d-propios').innerHTML = `<div class="pg-t"><b>Archivos por empresa</b><span>${P.docs.length}</span></div>` + (P.docs.length
    ? grupos.filter(g => g.lista.length).map(g => `<details class="up-emp" open><summary><span class="nm">${esc(g.titulo)}</span><span class="cnt">${g.lista.length} ${g.lista.length === 1 ? 'archivo' : 'archivos'}</span></summary>
        ${g.lista.map(d => `<div class="up"><div class="up-i"><b>${esc(d.nombre)}</b><small>${esc((TIPOS_DOC.find(t => t[0] === tipoDoc(d)) || [0, 'Archivo'])[1])} · ${fmtFecha(d.created_at)}${d.tamano_bytes ? ' · ' + kb(d.tamano_bytes) : ''}</small></div><div class="up-f">${d.url ? `<button class="btn sec sm" type="button" data-arch="ver" data-doc="${esc(d.id)}">Abrir link</button>` : htmlArchivoCargado(d)}</div></div>`).join('')}</details>`).join('')
    : '<div class="vacio">Todavía no subiste archivos. Cuando lo hagas, los vas a ver ordenados por empresa.</div>');
  $('d-equipo').innerHTML = `<div class="pg-t"><b>Compartidos por Salario</b><span>${P.docsEquipo.length}</span></div>` + (P.docsEquipo.length
    ? gruposDoc(P.docsEquipo, false)
    : '<div class="vacio">Todavía no te compartimos documentos. Cuando haya algo para vos (guías, plantillas, material), lo vas a ver acá.</div>');
  $('doc-count') && ($('doc-count').textContent = '');
}
// ───────────── Cliente de soporte: qué puede enviarnos, y lo enviado agrupado por empresa ─────────────
const TIPOS_SOPORTE = ['plan_cuentas', 'asientos', 'bancos', 'logo', 'firma', 'ganancias', 'otro'];
const DS_GENERAL = 'General (todas las empresas)';
// Empresas que liquida el cliente en Salario (vienen de Gestión); puede haber 40 o más
function dsEmpresas() { try { return esDatos().lista.map(e => e.nombre); } catch (e) { return []; } }
function renderDocumentosSoporte() {
  const h = $('itp-docs').querySelector('.pg-head');
  h.querySelector('.eye').textContent = 'Soporte';
  h.querySelector('p').textContent = 'Enviános los archivos que necesitemos para ayudarte: plan de cuentas, asientos, bancos, logos y firmas, ganancias y más.';
  // El tipo de archivo y la empresa se eligen en la ventana de "Subir archivos": acá no se repite la lista
  $('d-check').style.display = 'none';
  // Lo enviado y lo compartido por Salario: siempre agrupado por empresa (puede haber 40 o más)
  $('d-propios').parentElement.classList.add('ds-1');
  $('d-propios').innerHTML = dsPanelEmpresas('Archivos por empresa', P.docs, true, 'Todavía no enviaste archivos. Cuando lo hagas, los vas a ver ordenados por empresa.');
  $('d-equipo').innerHTML = dsPanelEmpresas('Compartidos por Salario', P.docsEquipo, false, 'Todavía no te compartimos documentos. Cuando haya algo para vos (guías, plantillas, material), lo vas a ver acá.');
}
// Panel con los archivos agrupados por empresa: cada empresa es un desplegable con su cantidad; con muchas empresas hay buscador y arrancan cerrados
function dsPanelEmpresas(titulo, lista, propios, vacio) {
  const grupos = {};
  lista.forEach(d => { const n = d.empresa || DS_GENERAL; (grupos[n] = grupos[n] || []).push(d); });
  const nombres = Object.keys(grupos).sort((x, y) => x === DS_GENERAL ? -1 : y === DS_GENERAL ? 1 : x.localeCompare(y, 'es'));
  const muchas = nombres.length > 5;
  const fila = d => `<div class="dse-f"><span class="dse-t">${esc(dsTipoNombre(d.categoria))}</span>
    <div class="dse-n"><b>${esc(d.nombre)}</b><small>${fmtFecha(d.created_at)}${d.tamano_bytes ? ' · ' + kb(d.tamano_bytes) : ''}</small></div>
    <div class="dse-a">${propios ? `<span class="fl"><a data-arch="ver" data-doc="${esc(d.id)}">Ver</a><a class="q" data-arch="quitar" data-doc="${esc(d.id)}">Quitar</a></span>` : `<button class="btn sec sm" type="button" data-arch="ver" data-doc="${esc(d.id)}">${d.url ? 'Abrir link' : 'Descargar'}</button>`}</div></div>`;
  return `<div class="pg-t"><b>${titulo}</b><span>${lista.length}</span></div>` + (lista.length
    ? (muchas ? `<input type="search" class="dse-q" placeholder="Buscar empresa…" data-dse-q autocomplete="off" />` : '')
      + nombres.map(n => `<details class="dse-g" data-n="${esc(n.toLowerCase())}" ${muchas ? '' : 'open'}><summary><span class="dse-i">${esc(iniciales(n))}</span><span class="dse-nm">${esc(n)}</span><span class="cnt">${grupos[n].length} ${grupos[n].length === 1 ? 'archivo' : 'archivos'}</span></summary>${grupos[n].map(fila).join('')}</details>`).join('')
    : `<div class="vacio">${vacio}</div>`);
}
// Buscador de empresas dentro de cada panel
document.addEventListener('input', ev => {
  const q = ev.target.closest('[data-dse-q]'); if (!q) return;
  const t = q.value.trim().toLowerCase();
  q.parentElement.querySelectorAll('.dse-g').forEach(g => { g.style.display = !t || g.dataset.n.includes(t) ? '' : 'none'; if (t && g.style.display === '') g.open = true; });
});
const dsTipoNombre = k => (TIPOS_SUBIDA[k] || { nombre: 'Archivo' }).nombre;

function renderDocumentos() {
  if (!P.cliente || !$('d-equipo')) return;
  if (!tieneImpl()) { renderDocumentosSoporte(); return; }
  if (esEstudio()) { renderDocumentosEstudio(); return; }
  const req = requeridosDoc();
  const cats = req.map(x => x.cat);
  const filas = req.map(x => {
    const lista = P.docs.filter(d => d.categoria === x.cat);
    const listo = lista.length >= x.n;
    return `<div class="ck-i ${listo ? 'ok' : ''}"><span class="ck-m">${listo ? '✓' : ''}</span>
      <div class="ck-t"><b>${esc(x.nombre)}${x.opcional ? ' <em>opcional</em>' : ''}</b><small>${lista.length ? lista.length + (lista.length === 1 ? ' archivo subido' : ' archivos subidos') + (x.n > 1 ? ' de ' + x.n : '') : esc(x.ayuda)}</small>
        ${lista.map(d => htmlArchivoCargado(d)).join('')}</div>
      <button class="btn ${listo ? 'sec' : ''} sm" type="button" data-subir-tipo="${x.cat}">${listo ? 'Agregar otro' : 'Subir'}</button></div>`;
  }).join('');
  const oblig = req.filter(x => !x.opcional), hechos = oblig.filter(x => P.docs.filter(d => d.categoria === x.cat).length >= x.n).length;
  $('d-check').innerHTML = req.length
    ? `<div class="ck-h"><div><h2>Lo que necesitamos de vos</h2><p>Subí cada archivo en su lugar y lo tenemos listo para configurar tu sistema.</p></div><span class="ck-n">${hechos} de ${oblig.length} listos</span></div>
       <div class="ck-b"><i style="width:${oblig.length ? Math.round(hechos / oblig.length * 100) : 100}%"></i></div>${filas}`
    : `<div class="ck-h"><div><h2>Lo que necesitamos de vos</h2><p>Para tu tipo de cliente no hace falta subir archivos obligatorios. Si querés compartirnos algo, usá “Subir archivos”.</p></div></div>`;
  const otros = P.docs.filter(x => !cats.includes(x.categoria));
  $('d-propios').innerHTML = `<div class="pg-t"><b>Otros archivos que subiste</b><span>${otros.length}</span></div>` + (otros.length
    ? gruposDoc(otros, true)
    : '<div class="vacio">Todavía no subiste otros archivos.</div>');
  $('d-equipo').innerHTML = `<div class="pg-t"><b>Compartidos por Salario</b><span>${P.docsEquipo.length}</span></div>` + (P.docsEquipo.length
    ? gruposDoc(P.docsEquipo, false)
    : '<div class="vacio">Todavía no te compartimos documentos. Cuando haya algo para vos (guías, plantillas, material), lo vas a ver acá.</div>');
}
RENDERS.push(renderDocumentos);
ALENTRAR.docs = renderDocumentos;

// ───────────── Subir archivos desde Documentos, con selector de tipo ─────────────
const BLOQUEADAS = ['.exe', '.bat', '.cmd', '.msi', '.com', '.scr', '.vbs', '.js', '.ps1', '.jar'];
const TIPOS_SUBIDA = {
  logo:        { ico: '🏷️', nombre: 'Logo', accept: '.png,.jpg,.jpeg', ayuda: 'Imagen PNG o JPG, sin fondo y con buena resolución.' },
  firma:       { ico: '✍️', nombre: 'Firma', accept: '.png,.jpg,.jpeg', ayuda: 'Imagen PNG o JPG de la firma del empleador, sin fondo.' },
  sello:       { ico: '🔖', nombre: 'Sello', accept: '.png,.jpg,.jpeg', ayuda: 'Imagen PNG o JPG del sello, sin fondo.' },
  liquidacion: { ico: '📄', nombre: 'PDF de liquidación', accept: '.pdf', ayuda: 'PDF de una liquidación de sueldos reciente.' },
  control:     { ico: '📊', nombre: 'Excel de control', accept: '.xlsx,.xls,.xlsm', ayuda: 'El Excel con fórmulas que usan hoy para controlar la liquidación.' },
  formulas:    { ico: '🧮', nombre: 'Excel de fórmulas', accept: '.xlsx,.xls,.xlsm', ayuda: 'Excel con las fórmulas (planilla de conceptos): subilo con las fórmulas, no pegado como valores.' },
  empleados:   { ico: '👥', nombre: 'Planilla de empleados', accept: '.xlsx,.xls,.xlsm,.csv', ayuda: 'La planilla de alta de empleados completa.' },
  explicativo: { ico: '📝', nombre: 'Word explicativo', accept: '.doc,.docx,.pdf', ayuda: 'Documento que nos explique algo de tu liquidación.' },
  plan_cuentas:{ ico: '📒', nombre: 'Plan de cuentas', accept: '.xlsx,.xls,.xlsm,.csv,.pdf,.txt', ayuda: 'El plan de cuentas contable de la empresa (Excel, CSV o PDF).' },
  asientos:    { ico: '🧾', nombre: 'Asientos contables', accept: '.xlsx,.xls,.xlsm,.csv,.pdf,.txt', ayuda: 'Modelo o detalle de los asientos contables de sueldos.' },
  bancos:      { ico: '🏦', nombre: 'Bancos', accept: '', ayuda: 'Archivos de bancos: acreditaciones, formatos de pago, convenios (hasta 50 MB).' },
  ganancias:   { ico: '📑', nombre: 'Ganancias', accept: '', ayuda: 'Archivos de Ganancias: F.572, deducciones, planillas o lo que necesites enviarnos.' },
  otro:        { ico: '📁', nombre: 'Otro documento', accept: '', ayuda: 'Cualquier otro archivo que quieras compartirnos (hasta 50 MB).' }
};
let tipoSubida = 'otro';

function subirError(t) { const e = $('s-error'); e.textContent = t || ''; e.hidden = !t; }
function pintarTiposSubida() {
  const permitidos = tieneImpl() ? Object.keys(TIPOS_SUBIDA).filter(k => !['plan_cuentas', 'asientos', 'bancos', 'ganancias'].includes(k)) : TIPOS_SOPORTE;
  $('s-tipos').innerHTML = Object.entries(TIPOS_SUBIDA).filter(([k]) => permitidos.includes(k)).map(([k, t]) =>
    `<button type="button" class="tipo-op ${k === tipoSubida ? 'sel' : ''}" data-tipo="${k}"><span class="ic">${t.ico}</span>${t.nombre}</button>`).join('');
  const t = TIPOS_SUBIDA[tipoSubida];
  $('s-ayuda').innerHTML = `<b>${t.nombre}</b>${t.ayuda}`;
  $('s-file').accept = t.accept;
}
function abrirSubida(tipo, empId) {
  const lista = !tieneImpl() ? [] : esEstudio() ? P.empresas.filter(e => !e.es_principal) : P.empresas;
  if (esEstudio() && !lista.length) { toast('Primero cargá tus empresas en la pestaña Empresas.'); irA('empresas'); return; }
  tipoSubida = TIPOS_SUBIDA[tipo] ? tipo : (tieneImpl() ? 'otro' : TIPOS_SOPORTE[0]); subirError(''); $('s-file').value = '';
  $('s-emp-w').hidden = lista.length < 2;
  // Soporte: la empresa se busca por nombre (puede haber 40 o más) y se pregunta siempre que haya empresas
  const nombresEmp = !tieneImpl() ? dsEmpresas() : [];
  $('s-emp-sop').hidden = !nombresEmp.length; $('s-emp-q').value = '';
  $('s-emp-dl').innerHTML = [DS_GENERAL, ...nombresEmp].map(n => `<option value="${esc(n)}"></option>`).join('');
  const elegida = (lista.find(e => e.id === empId) || (esEstudio() ? lista[0] : (P.principal || lista[0])) || {}).id;
  $('s-emp').innerHTML = lista.map(e => `<option value="${esc(e.id)}" ${e.id === elegida ? 'selected' : ''}>${esc(nombreEmp(e))}</option>`).join('');
  pintarTiposSubida();
  $('s-fondo').hidden = false;
}
function cerrarSubida() { $('s-fondo').hidden = true; }
$('d-subir').addEventListener('click', () => abrirSubida());
$('d-check').addEventListener('click', ev => {
  const b = ev.target.closest('[data-subir-tipo]'); if (b) abrirSubida(b.dataset.subirTipo);
  const e = ev.target.closest('[data-subir-emp]'); if (e) abrirSubida('otro', e.dataset.subirEmp);
});
$('s-cancelar').addEventListener('click', cerrarSubida);
$('s-fondo').addEventListener('mousedown', ev => { if (ev.target === $('s-fondo')) cerrarSubida(); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('s-fondo').hidden) cerrarSubida(); });
$('s-tipos').addEventListener('click', ev => { const b = ev.target.closest('[data-tipo]'); if (b) { tipoSubida = b.dataset.tipo; pintarTiposSubida(); } });

$('s-subir').addEventListener('click', async () => {
  subirError('');
  const files = [...$('s-file').files];
  if (!files.length) { subirError('Elegí al menos un archivo.'); return; }
  const t = TIPOS_SUBIDA[tipoSubida];
  const permitidas = t.accept ? t.accept.split(',') : null;
  for (const f of files) {
    const ext = '.' + (f.name.split('.').pop() || '').toLowerCase();
    if (permitidas && !permitidas.includes(ext)) { subirError(`“${f.name}” no corresponde a ${t.nombre}. Formatos: ${t.accept.replace(/,/g, ' ')}`); return; }
    if (!permitidas && BLOQUEADAS.includes(ext)) { subirError(`“${f.name}”: ese tipo de archivo no se puede subir.`); return; }
    if (f.size > MAX_ARCHIVO) { subirError(`“${f.name}” pesa más de 50 MB. Comprimilo (por ejemplo con WinRAR) y volvé a subirlo.`); return; }
  }
  let empSop = null;                                         // soporte: nombre de la empresa elegida (null = general)
  if (!tieneImpl() && !$('s-emp-sop').hidden) {
    const v = $('s-emp-q').value.trim(), ops = [DS_GENERAL, ...dsEmpresas()], ok = ops.find(n => n.toLowerCase() === v.toLowerCase());
    if (!ok) { subirError('Elegí para qué empresa es: escribí para buscarla y tocala en la lista.'); return; }
    empSop = ok === DS_GENERAL ? null : ok;
  }
  const emp = !tieneImpl() ? null : (P.empresas.find(e => e.id === $('s-emp').value) || (esEstudio() ? null : P.principal));
  if (tieneImpl() && !emp) { subirError('Primero completá los datos de tu empresa.'); return; }
  const { data: u } = await sb.auth.getUser();
  if (!u || !u.user) { subirError('Tu sesión venció. Volvé a ingresar.'); return; }
  const btn = $('s-subir'); btn.disabled = true;
  let ok = 0;
  for (const [i, f] of files.entries()) {
    btn.textContent = `Subiendo ${i + 1} de ${files.length}…`;
    const seguro = f.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]/g, '_');
    const ruta = `${P.cliente.id}/${Date.now()}_${seguro}`;
    const { error: e1 } = await sb.storage.from('cliente-documentos').upload(ruta, f);
    if (e1) { toast(`No se pudo subir “${f.name}”.`); continue; }
    const { error: e2 } = await sb.from('cliente_documentos').insert({
      cliente_id: P.cliente.id, nombre: f.name, categoria: tipoSubida, empresa_id: emp ? emp.id : null, empresa: emp ? emp.razon_social : empSop,
      storage_path: ruta, tipo_mime: f.type || null, tamano_bytes: f.size || null,
      origen: 'cliente', subido_por_user: u.user.id, subido_por: 'Cliente (portal)'
    });
    if (e2) { await sb.storage.from('cliente-documentos').remove([ruta]); toast(`No se pudo registrar “${f.name}”.`); continue; }
    ok++;
  }
  btn.disabled = false; btn.textContent = 'Subir';
  if (ok) { cerrarSubida(); toast(ok === 1 ? 'Archivo subido.' : ok + ' archivos subidos.'); await cargarTodo(false); }
});

