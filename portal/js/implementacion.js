// ───────────── Implementación: tus tareas y las nuestras ─────────────
// El cliente solo ve la vista segura portal_etapas. Marcar una tarea como hecha va por una
// función de la base que valida que sea de su cliente y de responsable "cliente".
const NOMBRE_FASE = { relevamiento: 'Relevamiento', analisis: 'Análisis', configuracion: 'Configuración', pruebas: 'Pruebas', golive: 'Go-live' };
const ORDEN_FASE = ['relevamiento', 'analisis', 'configuracion', 'pruebas', 'golive'];
let _filtroTareas = 'todas';
const _abiertas = new Set();   // tareas desplegadas (se conservan al redibujar)

const hoyISO = () => new Date().toISOString().slice(0, 10);
const esMia = e => e.responsable_tipo === 'cliente' || e.responsable_tipo === 'ambos';
const esNuestra = e => e.responsable_tipo === 'equipo' || e.responsable_tipo === 'ambos';
const hecha = e => e.estado === 'completada';
const esAmbos = e => e.responsable_tipo === 'ambos';
const yoConfirme = e => esAmbos(e) && !!e.confirm_cliente_at && !hecha(e);       // ya confirmé mi lado, falta el equipo
const equipoConfirmo = e => esAmbos(e) && !!e.confirm_equipo_at && !hecha(e);    // el equipo ya confirmó, falta mi lado
const puedoConfirmar = e => e.le_toca_cliente && !hecha(e) && !e.bloqueada && !yoConfirme(e);
const atrasada = e => !hecha(e) && e.fecha_fin && String(e.fecha_fin).slice(0, 10) < hoyISO();
const diasAtraso = e => Math.max(1, Math.round((new Date(hoyISO()) - new Date(String(e.fecha_fin).slice(0, 10))) / 86400000));

function pct(lista) { return lista.length ? Math.round(lista.filter(hecha).length / lista.length * 100) : 0; }

function renderImpl() {
  const et = P.etapas;
  const corriendo = iniciada();
  $('impl-pre').hidden = corriendo; $('impl-run').hidden = !corriendo;
  if (!corriendo) { if (typeof renderImplPre === 'function') renderImplPre(); return; }
  const total = pct(et), mias = et.filter(esMia), nuestras = et.filter(esNuestra);
  const fin = et.map(e => e.fecha_fin).filter(Boolean).sort().pop();
  $('impl-sub').innerHTML = fin ? 'Fin estimado: <b>' + esc(fmtFechaLarga(fin)) + '</b>' : 'Tu plan de trabajo con Salario';
  $('impl-ring').style.setProperty('--p', total); $('impl-pct').textContent = total + '%';

  $('impl-metrics').innerHTML = [
    ['Avance general', total, 'var(--or)'], ['Tu parte', pct(mias), 'var(--text2)'], ['Nuestra parte', pct(nuestras), 'var(--green)']
  ].map(([t, v, c]) => `<div class="metric"><small>${t}</small><strong>${v}%</strong><div class="bar"><i style="width:${v}%;background:${c}"></i></div></div>`).join('');

  renderProximas(et);

  // Banner de "arrancó" (hasta que el cliente lo cierra)
  const clave = 'portal-inicio-visto-' + P.cliente.id;
  let visto = false; try { visto = !!localStorage.getItem(clave); } catch (e) { /* sin almacenamiento */ }
  $('inicio-b').hidden = visto;
  $('inicio-tx').innerHTML = 'Salario ya armó tu plan de trabajo: tenés <b>' + et.length + ' tareas</b> listas para revisar y empezar. Las tuyas están marcadas en naranja y las nuestras en gris.' +
    (fin ? ' Fin estimado: ' + esc(fmtFechaLarga(fin)) + '.' : '');

  // Alerta de atrasadas (solo las del cliente)
  const tarde = mias.filter(atrasada);
  $('impl-alerta').innerHTML = tarde.length
    ? `<div class="alerta">⚠️ <div class="sp"><b>Tenés ${tarde.length} ${tarde.length === 1 ? 'tarea atrasada' : 'tareas atrasadas'}:</b> “${esc(tarde[0].tarea)}” venció hace ${diasAtraso(tarde[0])} ${diasAtraso(tarde[0]) === 1 ? 'día' : 'días'}${tarde.length > 1 ? ' y ' + (tarde.length - 1) + ' más' : ''}. ¿Necesitás ayuda? Escribinos.</div></div>`
    : '';

  // Tareas agrupadas por lo que importa: qué hago yo, qué hace el equipo, qué viene después, qué ya está listo
  const grupos = [
    ['yo', 'Te toca a vos', et.filter(e => !hecha(e) && esMia(e) && !e.bloqueada)],
    ['eq', 'En manos de nuestro equipo', et.filter(e => !hecha(e) && !esMia(e) && !e.bloqueada)],
    ['sig', 'Más adelante', et.filter(e => !hecha(e) && e.bloqueada)],
    ['ok', 'Completadas', et.filter(hecha)]
  ].filter(g => g[2].length);
  // Igual que en Gestión: barra con Lista / Gantt y las fases como filas plegables
  const fases = [...new Set([...ORDEN_FASE, ...et.map(e => e.fase || 'relevamiento')])].filter(f => et.some(e => (e.fase || 'relevamiento') === f));
  const actualF = (et.find(e => !hecha(e)) || {}).fase || null;
  const bloques = fases.map((f, i) => {
    const todas = et.filter(e => (e.fase || 'relevamiento') === f);
    const lista = _soloMio ? todas.filter(esMia) : todas;
    if (!lista.length) return '';
    const n = todas.filter(hecha).length, p = Math.round(n / todas.length * 100), completa = p === 100, activa = f === actualF;
    const abierto = (f in _fasesTog) ? _fasesTog[f] : activa;
    const badge = completa ? '<span class="ph2-ok">✓ Completa</span>' : activa ? `<span class="ph2-act">${n}/${todas.length}</span>` : `<span class="ph2-cnt">${n}/${todas.length}</span>`;
    return `<section class="ph2${completa ? ' ok' : ''}${activa ? ' cur' : ''}${abierto ? ' open' : ''}">
      <header class="ph2-h" data-bl-t="${esc(f)}"><span class="ph2-n">FASE ${i + 1}</span><span class="ph2-ic">${ICONO_FASE[f] || '📌'}</span><b>${esc(nombreFase(f))}</b><span class="ph2-sp"></span>
        ${badge}<span class="ph2-bar"><i style="width:${p}%"></i></span><span class="ph2-c">▾</span></header>
      <div class="ph2-b">${lista.map(htmlTarea).join('')}</div></section>`;
  }).join('');
  const barra = `<div class="tools"><div class="seg2 seg2-v"><button type="button" data-vista="lista" class="${_vistaT === 'lista' ? 'on' : ''}">📋 Lista</button><button type="button" data-vista="gantt" class="${_vistaT === 'gantt' ? 'on' : ''}">📊 Gantt</button></div><span class="sp"></span><div class="seg2"><button type="button" data-solo="0" class="${_soloMio ? '' : 'on'}">Todo</button><button type="button" data-solo="1" class="${_soloMio ? 'on' : ''}">Lo mío</button></div></div>`;
  $('impl-tareas').innerHTML = et.length ? barra + (_vistaT === 'gantt' ? ganttHtml(_soloMio ? et.filter(esMia) : et) : `<div class="ph2-lista">${bloques}</div>`) : '<div class="vacio">Todavía no hay tareas para mostrar.</div>';
  // En Gantt se oculta la actividad del equipo y el tablero ocupa todo el ancho
  const cols = document.querySelector('.impl-cols'); if (cols) cols.classList.toggle('gantt', _vistaT === 'gantt');
  $('impl-run').classList.toggle('gantt-on', _vistaT === 'gantt');
  renderActividadEquipo();
  refrescarModalTarea();
}
let _vistaT = 'lista';     // 'lista' | 'gantt'

// Gantt de solo lectura: una barra por tarea, agrupadas por fase
function ganttHtml(et) {
  const d = x => new Date(String(x).slice(0, 10) + 'T00:00:00');
  const con = et.filter(e => e.fecha_inicio && e.fecha_fin);
  if (!con.length) return '<div class="vacio">Todavía no hay fechas definidas para mostrar el Gantt.</div>';
  const DAY = 86400000;
  const ini = new Date(Math.min(...con.map(e => d(e.fecha_inicio)))), fin = new Date(Math.max(...con.map(e => d(e.fecha_fin))));
  ini.setDate(ini.getDate() - ini.getDay() + 1);                       // arranca en lunes
  const dias = Math.round((fin - ini) / DAY) + 8;
  // El ancho de cada día se ajusta para que el Gantt llene la pantalla
  const libre = Math.max(600, (($('impl-tareas').clientWidth || 1200) - 232));
  const DW = Math.max(14, Math.floor(libre / dias)), ancho = dias * DW;
  const pos = x => Math.round((d(x) - ini) / DAY) * DW;
  // Cabecera de meses
  let meses = '', cur = new Date(ini);
  while (cur < new Date(ini.getTime() + dias * DAY)) {
    const sig = new Date(cur.getFullYear(), cur.getMonth() + 1, 1), hasta = Math.min(sig, new Date(ini.getTime() + dias * DAY));
    meses += `<div class="gt-m" style="width:${Math.round((hasta - cur) / DAY) * DW}px">${cur.toLocaleDateString('es-AR', { month: 'short', year: '2-digit' })}</div>`;
    cur = sig;
  }
  const hoyX = Math.round((d(hoyISO()) - ini) / DAY) * DW;
  const fases = [...new Set([...ORDEN_FASE, ...et.map(e => e.fase || 'relevamiento')])];
  const filas = fases.map(f => {
    const l = et.filter(e => (e.fase || 'relevamiento') === f); if (!l.length) return '';
    return `<div class="gt-f"><div class="gt-l"><b>${ICONO_FASE[f] || '📌'} ${esc(nombreFase(f))}</b></div><div class="gt-tr" style="width:${ancho}px"></div></div>` + l.map(e => {
      const cl = hecha(e) ? 'ok' : atrasada(e) ? 'late' : e.estado === 'en_progreso' ? 'cur' : e.bloqueada ? 'lock' : 'pen';
      const bar = (e.fecha_inicio && e.fecha_fin) ? `<i class="gt-b gt-${cl}${esMia(e) ? ' mia' : ''}" style="left:${pos(e.fecha_inicio)}px;width:${Math.max(DW, pos(e.fecha_fin) - pos(e.fecha_inicio) + DW)}px" title="${esc(e.tarea)}"></i>` : '';
      return `<div class="gt-r"><div class="gt-l" title="${esc(e.tarea)}">${esc(e.tarea)}${esMia(e) && !hecha(e) ? (esAmbos(e) ? ' <span class="tr-yo tr-amb">Ambos</span>' : ' <span class="tr-yo">Vos</span>') : ''}</div><div class="gt-tr" style="width:${ancho}px">${bar}</div></div>`;
    }).join('');
  }).join('');
  return `<div class="gt"><div class="gt-in" style="--w:${ancho}px"><div class="gt-h"><div class="gt-l"></div><div class="gt-ms" style="width:${ancho}px">${meses}</div></div>${filas}<i class="gt-hoy" style="left:calc(230px + ${hoyX}px)" title="Hoy"></i></div>
    <div class="gt-ley"><span><i class="gt-ok"></i>Completa</span><span><i class="gt-cur"></i>En curso</span><span><i class="gt-late"></i>Demorada</span><span><i class="gt-pen"></i>Pendiente</span></div></div>`;
}
const ICONO_FASE = { relevamiento: '🔍', analisis: '📊', configuracion: '⚙️', pruebas: '✅', golive: '🚀' };

// Lo que fue haciendo el equipo (al revés de Gestión, donde se ve lo que hace el cliente)
function renderActividadEquipo() {
  const ev = [];
  const porId = Object.fromEntries(P.etapas.map(e => [e.id, e]));
  const conAviso = new Set((P.avisos || []).filter(a => a.tipo === 'tarea_completada' && a.ref_id).map(a => a.ref_id));
  P.etapas.filter(e => hecha(e) && e.fecha_completada && e.responsable_tipo !== 'cliente' && !conAviso.has(e.id))
    .forEach(e => ev.push({ t: e.fecha_completada, i: '✅', x: 'Completamos «' + e.tarea + '»' }));
  (P.avisos || []).filter(a => a.tipo !== 'nota_tarea').forEach(a => ev.push({ t: a.created_at, i: ICONO_AVISO[a.tipo] || '🔔', x: (a.titulo || '') + ' ' + (a.detalle || '') }));
  (P.notasTarea || []).forEach(n => ev.push({ t: n.created_at, i: '📝', x: 'Nota en «' + ((porId[n.tarea_id] || {}).tarea || 'una tarea') + '»: ' + n.texto, q: n.autor }));
  ev.sort((a, b) => new Date(b.t) - new Date(a.t));
  $('impl-act').innerHTML = '<div class="card-title">Lo que hizo el equipo</div>' + (ev.length
    ? '<div class="act-l">' + ev.slice(0, 25).map(e => `<div class="act-i"><span class="act-d">${e.i}</span><div><div class="act-x">${esc(e.x.trim())}</div><small>${e.q ? esc(e.q) + ' · ' : ''}${esc(hace(e.t))}</small></div></div>`).join('') + '</div>'
    : '<div class="vacio" style="padding:14px">Cuando avancemos con tus tareas lo vas a ver acá.</div>');
}
const COLOR_FASE = { relevamiento: '#14b8c4', analisis: '#8b5cf6', configuracion: '#f97316', pruebas: '#ec4899', golive: '#22c55e' };
const _fasesTog = {};      // fases abiertas o cerradas a mano (se conserva al redibujar)
let _soloMio = false;      // mostrar solo las tareas del cliente
// ── Tu próxima tarea / lo que hacemos nosotros ahora / recorrido por fases ──
function renderProximas(et) {
  const pend = et.filter(e => !hecha(e));
  const prox = pend.find(e => esMia(e) && !e.bloqueada && e.responsable_tipo === 'cliente') || pend.find(esMia);
  let a;
  if (!prox) {
    a = `<div class="px px-ok"><small>Tu próxima tarea</small><h3>🎉 No tenés tareas pendientes</h3><p class="muted">Ahora nos toca a nosotros. Te avisamos acá cuando haya algo para vos.</p></div>`;
  } else {
    const lista = !prox.bloqueada;
    const tarde = atrasada(prox);
    const cuando = prox.fecha_inicio ? 'Previsto: ' + fmtFecha(prox.fecha_inicio) + (prox.fecha_fin ? ' al ' + fmtFecha(prox.fecha_fin) : '') : '';
    a = `<div class="px ${lista ? 'px-on' : 'px-off'}"><small>Tu próxima tarea</small>
      <h3>${esc(prox.tarea)}</h3>
      <div class="px-st">${lista ? '<span class="chip c-ok">✅ Habilitada: ya podés hacerla</span>' : '<span class="chip c-gr">🔒 Todavía no habilitada</span>'}${tarde ? ' <span class="chip c-ko">Atrasada · ' + diasAtraso(prox) + ' d</span>' : ''}${esAmbos(prox) ? ' <span class="chip c-az">Tarea de ambos</span>' : ''}${yoConfirme(prox) ? ' <span class="chip c-ok">✓ Confirmaste · falta el equipo</span>' : ''}${equipoConfirmo(prox) ? ' <span class="chip c-ok">El equipo ya confirmó · falta tu confirmación</span>' : ''}</div>
      <p class="muted sm">${lista ? esc(cuando) : (prox.espera_a ? 'Se habilita cuando se complete: <b>' + esc(prox.espera_a) + '</b>.' : 'Se habilita cuando se complete una tarea anterior.') + (cuando ? ' ' + esc(cuando) + '.' : '')}</p>
      <div class="px-ac">${lista && puedoConfirmar(prox) ? `<button class="btn sm" type="button" data-hecha="${esc(prox.id)}">${esAmbos(prox) ? 'Confirmar de mi lado' : 'Marcar como hecha'}</button>` : ''}<button class="btn sec sm" type="button" data-ver="${esc(prox.id)}">Ver la tarea</button></div></div>`;
  }
  const nos = pend.find(e => esNuestra(e) && !esMia(e) && e.estado === 'en_progreso') || pend.find(e => esNuestra(e) && !esMia(e) && !e.bloqueada);
  const b = nos
    ? `<div class="px px-eq"><small>Lo que hacemos nosotros ahora</small><h3>${esc(nos.tarea)}</h3><div class="px-st"><span class="chip ${nos.estado === 'en_progreso' ? 'c-az' : 'c-gr'}">${nos.estado === 'en_progreso' ? 'En curso' : 'Siguiente del equipo'}</span></div><p class="muted sm">${nos.fecha_fin ? 'Prevista para el ' + esc(fmtFecha(nos.fecha_fin)) + '.' : ''} Es una tarea de nuestro equipo: no tenés que hacer nada.</p></div>`
    : `<div class="px px-eq"><small>Lo que hacemos nosotros ahora</small><h3>Sin tareas nuestras en curso</h3><p class="muted sm">Cuando haya algo de nuestro lado lo vas a ver acá.</p></div>`;
  $('impl-prox').innerHTML = a + b;

  // Recorrido por fases: línea minimalista, un punto por fase (verde completa · rojo demorada · azul en curso · gris sin tocar)
  const fases = [...new Set([...ORDEN_FASE, ...et.map(e => e.fase || 'relevamiento')])].filter(f => et.some(e => (e.fase || 'relevamiento') === f));
  const actual = (pend[0] && (pend[0].fase || 'relevamiento')) || null;
  $('impl-fases').innerHTML = '<div class="frec">' + fases.map((f, i) => {
    const l = et.filter(e => (e.fase || 'relevamiento') === f), n = l.filter(hecha).length, p = Math.round(n / l.length * 100);
    const cl = p === 100 ? 'ok' : l.some(atrasada) ? 'late' : (f === actual || n > 0 || l.some(e => e.estado === 'en_progreso')) ? 'cur' : '';
    const col = { ok: '#22c55e', late: '#ef4444', cur: '#3b82f6', '': '#8b909c' }[cl];
    return `<div class="fp ${cl}" style="--p:${p}%;--c:${col}" title="${n} de ${l.length} tareas${cl === 'late' ? ' · con tareas demoradas' : ''}"><div class="fp-d"><i>${p === 100 ? '✓' : ''}</i></div><b>${esc((NOMBRE_FASE[f] || f).replace(/^./, c => c.toUpperCase()))}</b><small>${n}/${l.length}</small></div>`;
  }).join('') + '</div>';
}
RENDERS.push(renderImpl);
ALENTRAR.impl = renderImpl;

// Notas que el equipo dejó (y compartió) en la tarea
function htmlNotasTarea(id) {
  const ns = (P.notasTarea || []).filter(n => n.tarea_id === id);
  if (!ns.length) return '';
  return '<div class="notas-eq"><b>Notas del equipo</b>' + ns.map(n => `<div class="nota-eq"><div>${esc(n.texto)}</div><small>${esc(n.autor)} · ${esc(fmtFecha(n.created_at))}</small></div>`).join('') + '</div>';
}

// Notas del cliente en la tarea: conversación con el equipo + cuadro para escribir
const _borradorNota = {};   // texto a medio escribir por tarea (se conserva al redibujar)
function htmlConversacionTarea(e) {
  const hilo = (P.hilos || []).find(h => h.tarea_id === e.id);
  const ms = hilo ? (P.mensajes || []).filter(m => m.hilo_id === hilo.id) : [];
  const lista = ms.length ? '<div class="cv-l">' + ms.map(m => `<div class="cv-m ${m.autor_tipo === 'equipo' ? 'eq' : 'yo'}"><div>${esc(m.texto)}</div><small>${m.autor_tipo === 'equipo' ? 'Equipo de Salario' : 'Vos'} · ${esc(hace(m.created_at))}</small></div>`).join('') + '</div>' : '';
  return `<div class="cv"><b>Tus notas y consultas</b>${lista}
    <textarea class="cv-t" data-nota-t="${esc(e.id)}" rows="2" maxlength="4000" placeholder="Dejá una nota o consulta sobre esta tarea…">${esc(_borradorNota[e.id] || '')}</textarea>
    <div class="tk-ac"><button class="btn sm" type="button" data-nota-env="${esc(e.id)}">Enviar nota</button><small class="muted">El equipo la ve y te responde acá.</small></div></div>`;
}
async function enviarNotaTarea(bt) {
  const id = bt.dataset.notaEnv, ta = document.querySelector('[data-nota-t="' + id + '"]');
  const txt = (ta && ta.value || '').trim();
  if (!txt) { toast('Escribí tu nota primero.'); return; }
  bt.disabled = true; bt.textContent = 'Enviando…';
  const { error } = await sb.rpc('portal_enviar_mensaje', { p_texto: txt, p_tarea: id });
  if (error) { toast(error.message || 'No se pudo enviar la nota.'); bt.disabled = false; bt.textContent = 'Enviar nota'; return; }
  delete _borradorNota[id];
  toast('Nota enviada. El equipo la va a ver.');
  await cargarTodo(false);
}

// ── Modal de la tarea (mismo estilo que Gestión): datos, notas del equipo y conversación ──
let _modalTarea = null;
function _fechaCorta(x) { const d = String(x || '').slice(0, 10).split('-'); return d.length === 3 ? d[2] + '/' + d[1] + '/' + d[0].slice(2) : '—'; }
function htmlModalTarea(e) {
  const resp = { cliente: 'Vos (cliente)', equipo: 'Equipo de Salario', ambos: 'Ambos (vos y el equipo)' }[e.responsable_tipo] || '—';
  const estado = hecha(e) ? 'Completada' : e.bloqueada ? 'Todavía no habilitada' : e.estado === 'en_progreso' ? 'En curso' : 'Pendiente';
  const dur = e.duracion_dias ? e.duracion_dias + (e.duracion_dias === 1 ? ' día' : ' días') : '—';
  const pred = e.bloqueada ? esc(e.espera_a || 'Una tarea anterior') : 'Sin pendientes previos';
  const tile = (k, v, cl) => `<div class="tm-ti${cl ? ' ' + cl : ''}"><small>${k}</small><b>${v}</b></div>`;
  const puede = puedoConfirmar(e);
  const chip = hecha(e) ? 'c-ok' : e.bloqueada ? 'c-gr' : e.estado === 'en_progreso' ? 'c-az' : 'c-ok';
  return `<div class="tm-box" role="dialog" aria-modal="true">
    <button class="tm-x" type="button" data-tm-cerrar aria-label="Cerrar">✕</button>
    <div class="tm-eb">${ICONO_FASE[e.fase || 'relevamiento'] || '📌'} Fase · ${esc(nombreFase(e.fase))} <span class="tm-n">Tarea ${String(e.orden || '').padStart(2, '0')}</span></div>
    <h2 class="tm-t">${esc(e.tarea)}</h2>
    <div class="tm-ch"><span class="chip ${chip}">${esc(estado)}</span>${atrasada(e) ? '<span class="chip c-ko">Atrasada · ' + diasAtraso(e) + ' d</span>' : ''}</div>
    <div class="tm-grid">${tile('Responsable', esc(resp), esMia(e) ? 'or' : '')}${tile('Duración', esc(dur))}
      ${tile('Fechas previstas', e.fecha_inicio && e.fecha_fin ? esc(_fechaCorta(e.fecha_inicio)) + ' → ' + esc(_fechaCorta(e.fecha_fin)) : 'Sin definir')}${tile('Se habilita tras', pred)}</div>
    ${esAmbos(e) && !hecha(e) ? `<div class="tm-conf"><div class="${e.confirm_cliente_at ? 'ok' : ''}">${e.confirm_cliente_at ? '✓' : '○'} Tu confirmación</div><div class="${e.confirm_equipo_at ? 'ok' : ''}">${e.confirm_equipo_at ? '✓' : '○'} Confirmación del equipo</div></div>
      <p class="muted sm" style="margin:8px 2px 0">${yoConfirme(e) ? 'Ya confirmaste de tu lado. La tarea se completa cuando el equipo también la confirme.' : equipoConfirmo(e) ? 'El equipo de Salario ya confirmó esta tarea de su lado. Falta tu confirmación para completarla.' : 'Esta tarea es de ambos: se completa cuando confirman los dos lados (vos desde acá y el equipo desde Salario).'}</p>` : ''}
    ${puede ? `<button class="btn tm-ok" type="button" data-hecha="${esc(e.id)}">${esAmbos(e) ? '✓ Confirmar de mi lado' : '✓ Marcar como hecha'}</button>` : ''}
    <div class="tm-sec"><h4>Notas y consultas</h4>${htmlNotasTarea(e.id)}${htmlConversacionTarea(e)}</div></div>`;
}
function abrirModalTarea(id) {
  const e = P.etapas.find(x => x.id === id); if (!e) return;
  _modalTarea = id;
  let m = document.getElementById('tm-over');
  if (!m) {
    m = document.createElement('div'); m.id = 'tm-over'; m.className = 'tm-over';
    m.addEventListener('click', async ev => {
      if (ev.target === m || ev.target.closest('[data-tm-cerrar]')) { cerrarModalTarea(); return; }
      const nb = ev.target.closest('[data-nota-env]'); if (nb) { enviarNotaTarea(nb); return; }
      const bt = ev.target.closest('[data-hecha]'); if (bt) { cerrarModalTarea(); marcarHecha(bt); }
    });
    m.addEventListener('input', ev => { const t = ev.target.closest('[data-nota-t]'); if (t) _borradorNota[t.dataset.notaT] = t.value; });
    document.body.appendChild(m);
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && _modalTarea) cerrarModalTarea(); });
  }
  m.innerHTML = htmlModalTarea(e); m.classList.add('on');
}
function cerrarModalTarea() { _modalTarea = null; const m = document.getElementById('tm-over'); if (m) m.classList.remove('on'); }
// Si llegan datos nuevos con el modal abierto, se refresca su contenido
function refrescarModalTarea() {
  if (!_modalTarea) return;
  const m = document.getElementById('tm-over'), e = P.etapas.find(x => x.id === _modalTarea);
  if (!m || !e) { cerrarModalTarea(); return; }
  const sc = m.querySelector('.tm-box'), top = sc ? sc.scrollTop : 0;
  m.innerHTML = htmlModalTarea(e); const nb = m.querySelector('.tm-box'); if (nb) nb.scrollTop = top;
}

const nombreFase = f => (NOMBRE_FASE[f || 'relevamiento'] || f).replace(/^./, c => c.toUpperCase());
function htmlTarea(e) {
  const tarde = atrasada(e) && !hecha(e), mia = esMia(e);
  let fecha = '';
  if (hecha(e) && e.fecha_completada) fecha = 'Completada ' + fmtFecha(e.fecha_completada);
  else if (e.fecha_fin) fecha = tarde ? 'Venció hace ' + diasAtraso(e) + (diasAtraso(e) === 1 ? ' día' : ' días') : 'Vence ' + fmtFecha(e.fecha_fin);
  const puede = puedoConfirmar(e);
  let icono;
  if (hecha(e)) icono = '<span class="tr-i tr-ok">✓</span>';
  else if (puede) icono = `<button class="tr-ck" type="button" data-hecha="${esc(e.id)}" title="${esAmbos(e) ? 'Confirmar de mi lado' : 'Marcar como hecha'}" aria-label="Confirmar""></button>`;
  else if (e.bloqueada) icono = '<span class="tr-i tr-lock">🔒</span>';
  else icono = '<span class="tr-i tr-eq" title="Tarea de nuestro equipo">S</span>';
  const sub = [mia && !hecha(e) ? (esAmbos(e) ? '<span class="tr-yo tr-amb">Ambos</span>' : '<span class="tr-yo">Vos</span>') : '', yoConfirme(e) ? '<span class="tr-cf">✓ Confirmaste</span>' : '', equipoConfirmo(e) ? '<span class="tr-cf eq">El equipo ya confirmó</span>' : '', e.estado === 'en_progreso' && !hecha(e) ? '<span class="tr-cur">En curso</span>' : '', fecha ? '<span class="tr-f' + (tarde ? ' late' : '') + '">' + esc(fecha) + '</span>' : ''].filter(Boolean).join('');
  const abierta = _abiertas.has(e.id);
  const nNotas = (P.notasTarea || []).filter(n => n.tarea_id === e.id).length;
  const hilo = (P.hilos || []).find(h => h.tarea_id === e.id);
  const nMsj = hilo ? (P.mensajes || []).filter(m => m.hilo_id === hilo.id).length : 0;
  const nota = (nNotas ? ` <span class="tr-nota" title="Tiene notas del equipo">📝 ${nNotas}</span>` : '') + (nMsj ? ` <span class="tr-nota" title="Conversación con el equipo">💬 ${nMsj}</span>` : '');
  return `<div class="tk tr${hecha(e) ? ' done' : ''}${puede ? ' go' : ''}${abierta ? ' open' : ''}" data-id="${esc(e.id)}">
    <div class="tr-h" data-tk="${esc(e.id)}">${icono}
      <div class="tr-t"><b>${esc(e.tarea)}${nota}</b>${sub ? '<small>' + sub + '</small>' : ''}</div><span class="tr-c">›</span></div></div>`;
}
async function marcarHecha(bt) {
  const e = P.etapas.find(x => x.id === bt.dataset.hecha);
  if (!e || !confirm((esAmbos(e) ? '¿Confirmás tu parte de esta tarea?\n(Se completa cuando el equipo también la confirme.)' : '¿Confirmás que completaste esta tarea?') + '\n\n' + e.tarea)) return;
  bt.disabled = true; bt.textContent = 'Guardando…';
  const { data: res, error } = await sb.rpc('portal_completar_etapa', { p_tarea_id: e.id });
  if (error) { toast(error.message || 'No se pudo marcar la tarea.'); bt.disabled = false; bt.textContent = esAmbos(e) ? '✓ Confirmar de mi lado' : '✓ Marcar como hecha'; return; }
  toast(res && res.esperando ? 'Confirmaste de tu lado. Falta la confirmación del equipo.' : '¡Listo! Avisamos al equipo.');
  await cargarTodo(false);
}
$('impl-tareas').addEventListener('click', async ev => {
  const nb = ev.target.closest('[data-nota-env]');
  if (nb) { enviarNotaTarea(nb); return; }
  const bt = ev.target.closest('[data-hecha]');
  if (bt) { marcarHecha(bt); return; }
  const bt2 = ev.target.closest('[data-bl-t]');
  if (bt2) { const f = bt2.dataset.blT; _fasesTog[f] = !bt2.parentElement.classList.contains('open'); bt2.parentElement.classList.toggle('open'); return; }
  const vv = ev.target.closest('[data-vista]');
  if (vv) { _vistaT = vv.dataset.vista; renderImpl(); return; }
  const so = ev.target.closest('[data-solo]');
  if (so) { _soloMio = so.dataset.solo === '1'; renderImpl(); return; }
  const h = ev.target.closest('[data-tk]');
  if (h) abrirModalTarea(h.dataset.tk);
});
$('impl-prox').addEventListener('click', ev => {
  const vt = ev.target.closest('[data-ver]'); if (vt) { abrirModalTarea(vt.dataset.ver); return; }
  const bt = ev.target.closest('[data-hecha]'); if (bt) marcarHecha(bt);
});
function cerrarBanner() { try { localStorage.setItem('portal-inicio-visto-' + P.cliente.id, '1'); } catch (e) { /* idem */ } $('inicio-b').hidden = true; }
$('inicio-x').addEventListener('click', cerrarBanner);
$('inicio-ver').addEventListener('click', () => { cerrarBanner(); $('i-tareas').scrollIntoView({ behavior: 'smooth' }); });

// Al cambiar el tamaño de la ventana, el Gantt se vuelve a ajustar al ancho
let _rsz; window.addEventListener('resize', () => { if (_vistaT !== 'gantt') return; clearTimeout(_rsz); _rsz = setTimeout(() => { try { renderImpl(); } catch (e) { /* sin datos todavía */ } }, 200); });

// Desde la campanita: ir a la tarea del aviso (se abre su fase y la tarea, y destella para que se vean las notas)
function irATareaPortal(id, aNotas) {
  const e = P.etapas.find(x => x.id === id);
  if (!e) { toast('Esa tarea ya no está disponible.'); return; }
  $('notis').classList.remove('on');
  _vistaT = 'lista'; _soloMio = false;
  irA('impl');
  setTimeout(() => {
    abrirModalTarea(id);
    // Si el aviso es una nota o respuesta del equipo: se baja hasta las notas y se resaltan
    if (aNotas) setTimeout(() => { const sec = document.querySelector('#tm-over .tm-sec'); if (sec) { sec.scrollIntoView({ behavior: 'smooth', block: 'center' }); sec.classList.add('tm-flash'); setTimeout(() => sec.classList.remove('tm-flash'), 3200); } }, 250);
  }, 350);
}
$('notis-lista').addEventListener('click', ev => { const n = ev.target.closest('[data-tarea]'); if (n) irATareaPortal(n.dataset.tarea, n.dataset.avisoTipo === 'nota_tarea' || n.dataset.avisoTipo === 'respuesta_equipo'); });

// ── Secciones de Implementación (Inicio · Empresas · Documentos): se despliegan en la barra lateral solo estando en Implementación ──
function aplicarTabImpl() {
  document.querySelectorAll('#snav-sub [data-itab]').forEach(b => b.classList.toggle('on', b.dataset.itab === tabImpl));
  ['inicio', 'empresas', 'docs'].forEach(k => $('itp-' + k).classList.toggle('on', k === tabImpl));
  window.scrollTo(0, 0);
}
$('snav-sub').addEventListener('click', ev => {
  const b = ev.target.closest('[data-itab]'); if (!b) return;
  tabImpl = b.dataset.itab; aplicarTabImpl();
});
$('sn-impl').addEventListener('click', () => { tabImpl = 'inicio'; if (vistaActual === 'impl') aplicarTabImpl(); });
