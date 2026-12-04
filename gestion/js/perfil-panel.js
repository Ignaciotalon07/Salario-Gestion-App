// ─────────────────────────────────────────────────────────────────────────────
// PERFIL (panel lateral derecho): se abre al tocar el círculo de iniciales del
// Panel general. Muestra un resumen corto del mes de la persona logueada.
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = id => document.getElementById(id);

  function datos() {
    const m = (typeof currentMember !== 'undefined' && currentMember) ? currentMember : {};
    const nombre = m.nombre || (typeof getCurrentUserName === 'function' && getCurrentUserName()) || '';
    const ahora = new Date();
    const todas = (typeof consultas !== 'undefined' ? consultas : []).filter(c => c.asesor === nombre && !String(c.id).startsWith('_temp_'));
    const delMes = todas.filter(c => { const d = new Date(c.timestamp); return d.getMonth() === ahora.getMonth() && d.getFullYear() === ahora.getFullYear(); });
    const hoy = todas.filter(c => new Date(c.timestamp).toDateString() === ahora.toDateString());
    // "Registros" = consultas de clientes (sin horas internas), igual que en el detalle del asesor
    const esInt = c => c.tipoConsulta === 'programacion_interna' || c.tipo_consulta === 'programacion_interna';
    const regMes = delMes.filter(c => !esInt(c));
    const min = (typeof sumaMinutos === 'function') ? sumaMinutos(delMes) : 0;
    const pend = (typeof pendientes !== 'undefined' ? pendientes : []).filter(p => p.asesor === nombre && !p.resuelto);
    return { m, nombre, mes: ahora.toLocaleDateString('es-AR', { month: 'long' }), regMes: regMes.length, hoy: hoy.filter(c => !esInt(c)).length, horas: (typeof fmtMinutos === 'function') ? fmtMinutos(min) : '—', pend: pend.length };
  }

  function render() {
    const d = datos(), ini = d.nombre.trim().split(/\s+/).filter(Boolean).map(x => x[0]).slice(0, 2).join('').toUpperCase() || '·';
    $('gperfil-sub').textContent = d.m.rol || 'Equipo';
    const tile = (n, l, extra) => `<div class="gp-t"><b>${n}</b><span>${l}</span>${extra ? `<small>${extra}</small>` : ''}</div>`;
    $('gperfil-body').innerHTML = `
      <div class="gp-id"><span class="gp-av">${esc(ini)}</span><div><h5>${esc(d.nombre)}</h5><small>${esc(d.m.email || '')}</small></div></div>
      <div class="gp-sec">Tu ${esc(d.mes)}</div>
      <div class="gp-grid">
        ${tile(esc(d.horas), 'Horas del mes')}
        ${tile(d.regMes, 'Registros del mes')}
        ${tile(d.hoy, 'Registros de hoy')}
        ${tile(d.pend, 'Pendientes abiertos')}
      </div>
      <div class="gp-acc">
        <button type="button" class="gp-b gp-b--p" data-gp="ver">Ver mi detalle</button>
        <button type="button" class="gp-b" data-gp="cfg">Configuración</button>
        <button type="button" class="gp-b gp-b--d" data-gp="out">Cerrar sesión</button>
      </div>`;
  }
  const abrir = () => { render(); $('gperfil').classList.add('on'); };
  const cerrar = () => { const p = $('gperfil'); if (p) p.classList.remove('on'); };
  window.perfilPanelAbrir = abrir; window.perfilPanelCerrar = cerrar;

  document.addEventListener('click', ev => {
    if (ev.target.closest('#rd-av')) { ev.stopPropagation(); const p = $('gperfil'); p.classList.contains('on') ? cerrar() : abrir(); return; }
    if (ev.target.closest('#gperfil-x') || ev.target.id === 'gperfil-fondo') { cerrar(); return; }
    const b = ev.target.closest('[data-gp]');
    if (!b) return;
    const a = b.dataset.gp; cerrar();
    if (a === 'ver') { const n = datos().nombre; if (typeof goAsesorDetail === 'function') goAsesorDetail(n); }
    else if (a === 'cfg') { const nav = document.querySelector('.nav-item[onclick*=configuracion]'); if (nav) nav.click(); setTimeout(() => { if (typeof cfgIr === 'function') cfgIr('perfil'); }, 30); }   // abre Configuración → Perfil
    else if (a === 'out') { if (typeof signOut === 'function') signOut(); }
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') cerrar();
    if (ev.key === 'Enter' && ev.target.id === 'rd-av') ev.target.click();
  });
})();
