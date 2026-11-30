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
function _datosGestionHtml() {
  const m = P.misDatos;
  if (!m) return '<div class="vacio">Todavía no hay datos cargados.</div>';
  const lista = a => (Array.isArray(a) ? a : []).filter(Boolean);
  const emp = lista(m.empresas).map(e => typeof e === 'string' ? e : [e.nombre, e.cuit ? 'CUIT ' + e.cuit : ''].filter(Boolean).join(' · '));
  const motor = { mysql: 'MySQL', dbf: 'DBF' }[m.motor] || m.motor;
  const filas = [
    ['Razón social', m.razon_social, true], ['CUIT', m.cuit], ['Tipo de cliente', TIPO_CLI_TXT[m.tipo] || m.tipo],
    ['Teléfono', m.telefono], ['Servicio', m.area === 'impl' ? 'Implementación' : 'Soporte'],
    ['Versión de Salario', m.version], ['Base de datos', motor],
    ['Legajos', m.legajos], ['Personas (CUIL)', m.cuiles === m.legajos ? null : m.cuiles],   // si coinciden, solo se muestra Legajos
    ['Convenios', lista(m.convenios).join(', '), true], ['Empresas', emp.join(' | '), true]
  ].filter(([, v]) => !vacioDato(v));
  return `<div class="card-title" style="margin:0">Mis datos</div>
    <div class="datos" style="margin-top:14px">${filas.map(([l, v, ancho]) => `<div${ancho ? ' style="grid-column:1/-1"' : ''}><span>${l}</span>${esc(String(v))}</div>`).join('')}</div>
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
