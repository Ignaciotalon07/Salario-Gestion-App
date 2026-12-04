// ALERTAS DINÁMICAS
// Genera alertas reales a partir de los arrays globales: clientes, consultas, pendientes.
// refreshAlertas() se llama desde charts.js (refreshPanelMetrics / refreshClientMetrics)
// y desde pendientes.js (handlePendienteChange / initPendientes).

// ────────── Helpers locales ──────────

function _alEscHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// "hace 5 min", "hace 1 hora", "hace 3 horas", "hace 2 días"… a partir de una fecha ISO
function _alHace(iso) {
  const min = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 1) return 'hace instantes';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`;
  const d = Math.floor(h / 24);
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
}

// Mientras haya alertas con "hace X", se refresca cada minuto para que el tiempo avance solo
setInterval(() => {
  const pag = document.getElementById('alertas');
  if (pag && pag.classList.contains('active') && document.querySelector('.alert__hace')) {
    try { refreshAlertas(); } catch (e) { /* se recalcula luego */ }
  }
}, 60000);

function _alDiasDesde(dateStr) {
  if (!dateStr) return 0;
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24));
}

// ────────── Función principal ──────────

function refreshAlertas() {
  const ahora       = new Date();
  const allConsultas  = (typeof consultas  !== 'undefined') ? consultas  : [];
  const allClientes   = (typeof clientes   !== 'undefined') ? clientes   : [];
  const allPendientes = (typeof pendientes !== 'undefined') ? pendientes : [];

  const alertas = []; // [{ tipo, titulo, texto, accion?, onClick? }]

  // Consultas de este mes
  const mesActual = allConsultas.filter(c => {
    const d = new Date(c.timestamp);
    return d.getMonth() === ahora.getMonth() && d.getFullYear() === ahora.getFullYear();
  });

  // ── 1. REPETICIÓN ELEVADA por cliente (>= 40% repetidas, mínimo 3 consultas) ──
  const statsMes = {};
  mesActual.forEach(c => {
    if (!c.cliente) return;
    if (!statsMes[c.cliente]) statsMes[c.cliente] = { total: 0, rep: 0 };
    statsMes[c.cliente].total++;
    if (c.repetida === 'si') statsMes[c.cliente].rep++;
  });
  // Todos los clientes con repetición elevada se juntan en UNA sola alerta (con listado desplegable)
  const repetidos = [];
  Object.entries(statsMes).forEach(([nombre, s]) => {
    if (s.total < 3) return;
    const pct = Math.round((s.rep / s.total) * 100);
    if (pct < 40) return;
    const cli = allClientes.find(c => c.nombre === nombre);
    repetidos.push({ nombre, pct, rep: s.rep, total: s.total, onClick: cli ? `goClienteDetail('${cli.id}')` : null });
  });
  repetidos.sort((a, b) => b.pct - a.pct || b.total - a.total);
  if (repetidos.length === 1) {
    const r = repetidos[0];
    alertas.push({
      tipo:    'red',
      titulo:  r.nombre + ' — repetición elevada',
      texto:   `${r.pct}% de consultas repetidas este mes (${r.rep} de ${r.total}). Algo no se está resolviendo de raíz.`,
      accion:  'Ver cliente',
      onClick: r.onClick
    });
  } else if (repetidos.length > 1) {
    alertas.push({
      tipo:    'red',
      titulo:  `${repetidos.length} clientes con repetición elevada`,
      texto:   'Tienen 40% o más de consultas repetidas este mes: algo no se está resolviendo de raíz.',
      listaKey: 'repeticion',
      lista:   repetidos.map(r => ({ nombre: r.nombre, detalle: `${r.pct}% repetidas (${r.rep} de ${r.total})`, onClick: r.onClick })),
    });
  }

  // ── 2. SCORE BAJO (> 0 y < 4) ──
  const bajosScore = allClientes.filter(c => c.score > 0 && c.score < 4);
  if (bajosScore.length === 1) {
    const c = bajosScore[0];
    alertas.push({
      tipo:    'red',
      titulo:  c.nombre + ' — score de riesgo bajo',
      texto:   `Score ${c.score}/10. Autonomía ${c.autonomia || '—'} y adopción del ${c.adopcion || 0}%. Requiere atención.`,
      accion:  'Ver cliente',
      onClick: `goClienteDetail('${c.id}')`
    });
  } else if (bajosScore.length > 1) {
    alertas.push({
      tipo:    'red',
      titulo:  bajosScore.length + ' clientes con score bajo',
      texto:   bajosScore.map(c => `${c.nombre} (${c.score}/10)`).join(', ') + '. Revisá su situación.',
      accion:  'Ver clientes',
      onClick: `goTo(document.querySelector('.nav-item[onclick*=clientes]'), 'clientes')`
    });
  }

  // ── 3. ADOPCIÓN BAJA (soporte, ≤ 25%) ──
  const bajaAdopcion = allClientes.filter(c => c.area === 'soporte' && (c.adopcion || 0) <= 25);
  if (bajaAdopcion.length === 1) {
    const c = bajaAdopcion[0];
    alertas.push({
      tipo:    'amber',
      titulo:  c.nombre + ' — adopción baja',
      texto:   `Solo el ${c.adopcion || 0}% de adopción de herramientas. No están aprovechando el sistema al máximo.`,
      accion:  'Ver cliente',
      onClick: `goClienteDetail('${c.id}')`
    });
  } else if (bajaAdopcion.length > 1) {
    alertas.push({
      tipo:    'amber',
      titulo:  bajaAdopcion.length + ' clientes con adopción baja',
      texto:   bajaAdopcion.map(c => `${c.nombre} (${c.adopcion || 0}%)`).join(', ') + '.',
      accion:  'Ver clientes',
      onClick: `goTo(document.querySelector('.nav-item[onclick*=clientes]'), 'clientes')`
    });
  }

  // ── 4. SIN ACTIVIDAD RECIENTE (soporte, autonomía baja/media, sin consulta en 60+ días) ──
  const sinActividad = allClientes.filter(c => {
    if (c.area !== 'soporte' || c.autonomia === 'alta') return false;
    const consultasCli = allConsultas
      .filter(q => q.cliente === c.nombre)
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    if (consultasCli.length === 0) return false; // nunca llamaron → cliente nuevo, no alertar
    return _alDiasDesde(consultasCli[0].timestamp) > 60;
  });
  if (sinActividad.length === 1) {
    const c = sinActividad[0];
    const ultima = allConsultas
      .filter(q => q.cliente === c.nombre)
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0];
    alertas.push({
      tipo:    'amber',
      titulo:  c.nombre + ' — sin actividad reciente',
      texto:   `Última consulta hace ${_alDiasDesde(ultima.timestamp)} días. Autonomía ${c.autonomia}. Puede ser señal de desconexión.`,
      accion:  'Ver cliente',
      onClick: `goClienteDetail('${c.id}')`
    });
  } else if (sinActividad.length > 1) {
    alertas.push({
      tipo:    'amber',
      titulo:  sinActividad.length + ' clientes sin actividad en 60+ días',
      texto:   sinActividad.map(c => c.nombre).join(', ') + '. Revisá si siguen activos.',
      accion:  'Ver clientes',
      onClick: `goTo(document.querySelector('.nav-item[onclick*=clientes]'), 'clientes')`
    });
  }

  // ── 5. PENDIENTES VENCIDOS (pasaron el plazo de su prioridad) ──
  const _venc = p => (typeof vencimientoInfo === 'function') ? vencimientoInfo(p) : null;
  const _prioLbl = p => (typeof prioridadInfo === 'function') ? prioridadInfo(p.prioridad).label : p.prioridad;
  const pendVencidos = allPendientes
    .filter(p => !p.resuelto && !p.interno && _venc(p) && _venc(p).urgente)
    .sort((a, b) => _venc(b).exceso - _venc(a).exceso);
  if (pendVencidos.length > 0) {
    const masViejo  = pendVencidos[0];
    const sufijo    = pendVencidos.length > 1 ? ` y ${pendVencidos.length - 1} más.` : '.';
    // Los "Muy urgente" vencidos se destacan aparte
    const muyUrg = pendVencidos.filter(p => prioridadInfo(p.prioridad) === PRIORIDADES.muy_urgente).length;
    alertas.push({
      tipo:    'red',
      titulo:  pendVencidos.length + ' pendiente' + (pendVencidos.length !== 1 ? 's' : '') + ' vencido' + (pendVencidos.length !== 1 ? 's' : ''),
      texto:   `El más pasado de plazo es de ${masViejo.cliente || '—'} (${masViejo.asesor || 'sin asesor'}, ${_prioLbl(masViejo)}): ${_venc(masViejo).label.toLowerCase()}${sufijo}`
               + (muyUrg ? ` ${muyUrg} ${muyUrg !== 1 ? 'son' : 'es'} Muy urgente${muyUrg !== 1 ? 's' : ''}.` : ''),
      accion:  'Ver pendientes',
      onClick: `goTo(document.querySelector('.nav-item[onclick*=pendientes]'), 'pendientes')`
    });
  }

  // ── 6. PENDIENTES POR VENCER (llegaron al 75% del plazo de su prioridad) ──
  const pendPorVencer = allPendientes.filter(p => !p.resuelto && !p.interno && _venc(p) && _venc(p).porVencer);
  if (pendPorVencer.length > 0) {
    const clientesAfectados = [...new Set(pendPorVencer.map(p => p.cliente).filter(Boolean))];
    const listaClientes = clientesAfectados.slice(0, 3).join(', ') + (clientesAfectados.length > 3 ? ' y más' : '');
    alertas.push({
      tipo:    'amber',
      titulo:  pendPorVencer.length + ' pendiente' + (pendPorVencer.length !== 1 ? 's' : '') + ' por vencer',
      texto:   `Están por cumplir el plazo de su prioridad: ${listaClientes}.`,
      accion:  'Ver pendientes',
      onClick: `goTo(document.querySelector('.nav-item[onclick*=pendientes]'), 'pendientes')`
    });
  }

  // ── 7. ASESOR SOBRECARGADO (>= 2x el promedio del equipo, mínimo 5 consultas) ──
  const ASESORES_BASE = ['Ignacio Talon', 'Matias Ferro', 'Daniel Colomer', 'Renzo Moretti'];
  const contAsesor = {};
  ASESORES_BASE.forEach(a => { contAsesor[a] = 0; });
  mesActual.forEach(c => { if (c.asesor && contAsesor.hasOwnProperty(c.asesor)) contAsesor[c.asesor]++; });
  const totalesConDatos = Object.values(contAsesor).filter(v => v > 0);
  if (totalesConDatos.length > 1) {
    const promedio = totalesConDatos.reduce((s, v) => s + v, 0) / totalesConDatos.length;
    Object.entries(contAsesor).forEach(([nombre, count]) => {
      if (count >= 2 * promedio && count >= 5) {
        alertas.push({
          tipo:    'blue',
          titulo:  'Sobrecarga detectada — ' + nombre,
          texto:   `${count} consultas este mes vs promedio del equipo de ${Math.round(promedio)}. Revisá la distribución de clientes.`,
          accion:  'Ver equipo',
          onClick: `goTo(document.querySelector('.nav-item[onclick*=equipo]'), 'equipo')`
        });
      }
    });
  }

  // ── ALERTAS DE IMPLEMENTACIÓN ──
  const allImplTareas = (typeof implTareas !== 'undefined') ? implTareas : [];

  if (allImplTareas.length > 0) {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    // ── A. TAREAS VENCIDAS (fecha_estimada < hoy, no completadas) ──
    const tareasVencidas = allImplTareas.filter(t => {
      if (t.estado === 'completada') return false;
      if (!t.fecha_estimada) return false;
      return new Date(t.fecha_estimada) < hoy;
    });
    if (tareasVencidas.length > 0) {
      // Agrupar por cliente
      const porCliente = {};
      tareasVencidas.forEach(t => {
        const cli = allClientes.find(c => c.id === t.cliente_id);
        const nombre = cli ? cli.nombre : 'cliente desconocido';
        if (!porCliente[nombre]) porCliente[nombre] = { count: 0, id: cli?.id };
        porCliente[nombre].count++;
      });
      const clientesAfectados = Object.entries(porCliente);
      if (clientesAfectados.length === 1) {
        const [nombre, info] = clientesAfectados[0];
        alertas.push({
          tipo:    'red',
          titulo:  nombre + ' — ' + info.count + ' tarea' + (info.count !== 1 ? 's' : '') + ' de impl. vencida' + (info.count !== 1 ? 's' : ''),
          texto:   `La${info.count !== 1 ? 's' : ''} fecha${info.count !== 1 ? 's' : ''} estimada${info.count !== 1 ? 's' : ''} ya pasaron y la${info.count !== 1 ? 's' : ''} tarea${info.count !== 1 ? 's' : ''} sigue${info.count === 1 ? '' : 'n'} sin completarse.`,
          accion:  'Ver implementación',
          onClick: `goTo(document.querySelector('.nav-item[onclick*=implementacion]'), 'implementacion')`
        });
      } else {
        const resumen = clientesAfectados.map(([n, i]) => `${n} (${i.count})`).join(', ');
        alertas.push({
          tipo:    'red',
          titulo:  tareasVencidas.length + ' tareas de implementación vencidas',
          texto:   `En ${clientesAfectados.length} clientes: ${resumen}.`,
          accion:  'Ver implementación',
          onClick: `goTo(document.querySelector('.nav-item[onclick*=implementacion]'), 'implementacion')`
        });
      }
    }

    // ── B. IMPLEMENTACIONES CERCA DEL DEADLINE (fecha_fin_objetivo en ≤14 días) ──
    const clientesCercaDeadline = allClientes.filter(c => {
      if (c.area !== 'impl' || !c.fecha_fin_objetivo) return false;
      const diff = (new Date(c.fecha_fin_objetivo) - hoy) / (1000 * 60 * 60 * 24);
      return diff >= 0 && diff <= 14;
    });
    clientesCercaDeadline.forEach(c => {
      const diasRestantes = Math.round((new Date(c.fecha_fin_objetivo) - hoy) / (1000 * 60 * 60 * 24));
      const tareasInc = allImplTareas.filter(t => t.cliente_id === c.id && t.estado !== 'completada').length;
      alertas.push({
        tipo:    'amber',
        titulo:  c.nombre + ' — deadline en ' + diasRestantes + ' día' + (diasRestantes !== 1 ? 's' : ''),
        texto:   `La implementación vence el ${new Date(c.fecha_fin_objetivo).toLocaleDateString('es-AR')} y quedan ${tareasInc} tarea${tareasInc !== 1 ? 's' : ''} sin completar.`,
        accion:  'Ver implementación',
        onClick: `goTo(document.querySelector('.nav-item[onclick*=implementacion]'), 'implementacion')`
      });
    });

    // ── C. TAREAS MARCADAS COMO DEMORADAS ──
    const tareasDemoradas = allImplTareas.filter(t => t.estado === 'demorada');
    if (tareasDemoradas.length > 0) {
      const porClienteDem = {};
      tareasDemoradas.forEach(t => {
        const cli = allClientes.find(c => c.id === t.cliente_id);
        const nombre = cli ? cli.nombre : 'desconocido';
        if (!porClienteDem[nombre]) porClienteDem[nombre] = 0;
        porClienteDem[nombre]++;
      });
      const resumenDem = Object.entries(porClienteDem).map(([n, c]) => `${n} (${c})`).join(', ');
      alertas.push({
        tipo:    'amber',
        titulo:  tareasDemoradas.length + ' tarea' + (tareasDemoradas.length !== 1 ? 's' : '') + ' de implementación demorada' + (tareasDemoradas.length !== 1 ? 's' : ''),
        texto:   resumenDem + '.',
        accion:  'Ver implementación',
        onClick: `goTo(document.querySelector('.nav-item[onclick*=implementacion]'), 'implementacion')`
      });
    }

    // ── D. TAREAS DEL EQUIPO SIN ASESOR ASIGNADO ──
    const sinAsesor = allImplTareas.filter(t =>
      t.responsable_tipo === 'equipo' && !t.asesor && t.estado === 'pendiente'
    );
    if (sinAsesor.length > 0) {
      const clientesSinAsesor = [...new Set(sinAsesor.map(t => {
        const cli = allClientes.find(c => c.id === t.cliente_id);
        return cli ? cli.nombre : null;
      }).filter(Boolean))];
      alertas.push({
        tipo:    'blue',
        titulo:  sinAsesor.length + ' tarea' + (sinAsesor.length !== 1 ? 's' : '') + ' de impl. sin asesor asignado',
        texto:   `En ${clientesSinAsesor.join(', ')}. Asigná un responsable para que avancen.`,
        accion:  'Ver implementación',
        onClick: `goTo(document.querySelector('.nav-item[onclick*=implementacion]'), 'implementacion')`
      });
    }

    // ── E. HITOS DE PROGRESO Y COMPLETADO ──
    // Incluye clientes en 'impl' y también los de 'soporte' que aún tienen tareas de impl
    const idsConTareasImpl = new Set(allImplTareas.map(t => t.cliente_id));
    const clientesImpl = allClientes.filter(c =>
      c.area === 'impl' || (c.area === 'soporte' && idsConTareasImpl.has(c.id))
    );
    clientesImpl.forEach(c => {
      const tareasCli = allImplTareas.filter(t => t.cliente_id === c.id);
      if (tareasCli.length === 0) return;
      const total = tareasCli.length;
      const completas = tareasCli.filter(t => t.estado === 'completada').length;
      const pct = Math.round((completas / total) * 100);

      if (tareasCli.every(t => t.estado === 'completada')) {
        // 100% — implementación completa
        alertas.push({
          tipo:    'green',
          titulo:  c.nombre + ' — implementación completa 🎉',
          texto:   `Las ${total} etapas están completadas. ¡Listo para pasar a soporte!`,
          accion:  null,
          onClick: null
        });
      } else if (pct >= 75) {
        // 75% — hito avanzado
        alertas.push({
          tipo:    'green',
          titulo:  c.nombre + ' — superó el 75% de implementación 💪',
          texto:   `${completas} de ${total} tareas completadas (${pct}%). ¡Ya está en la recta final!`,
          accion:  'Ver implementación',
          onClick: `goTo(document.querySelector('.nav-item[onclick*=implementacion]'), 'implementacion')`
        });
      } else if (pct >= 50) {
        // 50% — hito intermedio
        alertas.push({
          tipo:    'green',
          titulo:  c.nombre + ' — superó el 50% de implementación 🔥',
          texto:   `${completas} de ${total} tareas completadas (${pct}%). ¡Va por la mitad del camino!`,
          accion:  'Ver implementación',
          onClick: `goTo(document.querySelector('.nav-item[onclick*=implementacion]'), 'implementacion')`
        });
      } else if (pct >= 30) {
        // 30% — primer hito de avance
        alertas.push({
          tipo:    'green',
          titulo:  c.nombre + ' — superó el 30% de implementación 🚀',
          texto:   `${completas} de ${total} tareas completadas (${pct}%). ¡Buen ritmo, el equipo está avanzando!`,
          accion:  'Ver implementación',
          onClick: `goTo(document.querySelector('.nav-item[onclick*=implementacion]'), 'implementacion')`
        });
      }

      // ── Hito de fase: alerta cuando el cliente está en una fase nueva ──
      // La "fase activa" es la primera fase con tareas incompletas.
      const IMPL_FASES_KEYS = ['relevamiento', 'configuracion', 'analisis', 'pruebas', 'golive'];
      const IMPL_FASES_NOMBRES = ['Relevamiento', 'Configuración', 'Análisis', 'Pruebas', 'Go-live'];
      const faseActivaIdx = IMPL_FASES_KEYS.findIndex(fk => {
        const tf = tareasCli.filter(t => (t.fase || 'relevamiento') === fk);
        return tf.length > 0 && tf.some(t => t.estado !== 'completada');
      });

      if (faseActivaIdx > 0) {
        // Solo mostrar alerta si el cliente avanzó más allá de la fase 1
        const faseNombre = IMPL_FASES_NOMBRES[faseActivaIdx];
        const numFase    = faseActivaIdx + 1;
        const esGoLive   = faseActivaIdx === 4;
        const tareasFase = tareasCli.filter(t => (t.fase || 'relevamiento') === IMPL_FASES_KEYS[faseActivaIdx]);
        const pendFase   = tareasFase.filter(t => t.estado !== 'completada').length;

        alertas.push({
          tipo:    esGoLive ? 'green' : 'blue',
          titulo:  esGoLive
            ? `${c.nombre} — ¡Entró en Go-live! 🎯`
            : `${c.nombre} — Fase ${numFase}: ${faseNombre}`,
          texto:   esGoLive
            ? `¡Las 4 fases anteriores están completas! Quedan ${pendFase} tarea${pendFase !== 1 ? 's' : ''} para terminar la implementación.`
            : `Avanzó a la Fase ${numFase} (${faseNombre}). Quedan ${pendFase} tarea${pendFase !== 1 ? 's' : ''} en esta fase.`,
          accion:  'Ver implementación',
          onClick: `goTo(document.querySelector('.nav-item[onclick*=implementacion]'), 'implementacion')`
        });
      }
    });
  }

  // ── 8. CLIENTES MODELO (score >= 9, autonomía alta, < 15% repetición histórica, mínimo 3 consultas) ──
  const clientesModelo = allClientes.filter(c => {
    if (c.score < 9 || c.autonomia !== 'alta') return false;
    const hist = allConsultas.filter(q => q.cliente === c.nombre);
    if (hist.length < 3) return false;
    const pctRep = hist.filter(q => q.repetida === 'si').length / hist.length;
    return pctRep < 0.15;
  });
  if (clientesModelo.length > 0) {
    alertas.push({
      tipo:   'green',
      titulo: clientesModelo.length === 1
        ? clientesModelo[0].nombre + ' — cliente modelo'
        : clientesModelo.length + ' clientes modelo',
      texto:  clientesModelo.map(c => `${c.nombre} (score ${c.score}/10)`).join(', ') +
              '. Alta autonomía y baja repetición. Usalos como benchmark para clientes nuevos.',
      accion:  null,
      onClick: null
    });
  }

  // ── 9. AVANCE DEL EQUIPO: hito de registros del año (misma cuenta y mismo
  // texto que el cartel de festejo en js/hitos.js — cada 500 registros
  // cargados). Se muestra solo durante los 7 días posteriores a haber
  // alcanzado el hito; pasada esa semana, desaparece de Alertas (el cartel
  // modal en cambio ya se mostró una vez y no vuelve a salir). ──
  if (typeof _hitoConsultasEsteAnio === 'function' && typeof getConsultasAnio === 'function') {
    const pasoHito    = (typeof HITO_PASO !== 'undefined') ? HITO_PASO : 500;
    const totalAnio   = _hitoConsultasEsteAnio();
    const hitoActual  = Math.floor(totalAnio / pasoHito) * pasoHito;
    if (hitoActual >= pasoHito) {
      // Fecha en la que se alcanzó el hito: el registro N° `hitoActual` del
      // año, ordenado cronológicamente.
      const registrosAnio = getConsultasAnio(new Date().getFullYear())
        .filter(c => c.timestamp)
        .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      const registroHito = registrosAnio[hitoActual - 1];
      const diasDesdeHito = registroHito
        ? (Date.now() - new Date(registroHito.timestamp).getTime()) / 86400000
        : Infinity;

      if (diasDesdeHito <= 7) {
        // Si el total es exactamente el hito, "Llegamos a los X". Si ya lo
        // pasamos (por ej. hito=1000 y total=1001), "Superamos los X".
        const verboHito = totalAnio > hitoActual ? 'Superamos' : 'Llegamos a';
        alertas.push({
          tipo:    'green',
          titulo:  `¡${verboHito} los ${hitoActual.toLocaleString('es-AR')} registros! 🎉`,
          texto:   `Entre todo el equipo llevamos ${totalAnio.toLocaleString('es-AR')} registros cargados este año.`,
          accion:  null,
          onClick: null
        });
      }
    }
  }

  // ── 10. PROYECTOS: meses sin lugar en Implementación (una sola alerta). Queda acá aunque ya
  // se haya visto en el Panel general; desaparece cuando el problema se resuelve. ──
  if (typeof proyCapacidadAlerta === 'function') {
    const capa = proyCapacidadAlerta();
    if (capa) {
      alertas.push({
        tipo: 'amber', titulo: '📊 Capacidad de Implementación:', texto: capa.texto,
        accion: 'Ver Disponibilidad →',
        onClick: "goTo(_saludoNavBtn('implementacion'), 'implementacion'); setTimeout(() => abrirDisponibilidadImpl(), 50)"
      });
    }
  }

  // ── 11. AUSENCIAS: quién sale en los próximos días (queda acá aunque ya se haya visto en el Panel general) ──
  if (typeof ausSalidasProximas === 'function' && typeof AUS_VENTANA_SALIDAS !== 'undefined') {
    const tipoTxt = { vacaciones: 'de vacaciones', licencia: 'de licencia', dia_suelto: 'un día', puente: 'de puente' };
    ausSalidasProximas(AUS_VENTANA_SALIDAS).forEach(a => {
      const cuando = a.faltan === 0 ? 'Hoy' : (a.faltan === 1 ? 'Mañana' : `En ${a.faltan} días`);
      const fechas = a.dias === 1 ? `el ${_ausFmt(a.fecha_desde)}` : `del ${_ausFmt(a.fecha_desde)} al ${_ausFmt(a.fecha_hasta)}`;
      alertas.push({
        tipo: 'blue', titulo: `🏖️ ${cuando}, ${a.miembro_nombre} sale ${tipoTxt[a.tipo] || 'de vacaciones'}:`, texto: fechas + '.',
        accion: 'Ver ausencias →', onClick: "goTo(_saludoNavBtn('equipo'), 'equipo'); setTimeout(() => eqTab('ausencias'), 50)"
      });
    });
  }

  // ── 12. API DE SALARIO: clientes que dejaron de recibir datos (3 días o más desde la última vez) ──
  // (Las alertas 12, 13 y 14 son de la API de Salario: solo las ve Ignacio.)
  const _verApi = (typeof esAdminApiSalario === 'function') && esAdminApiSalario();
  if (_verApi && window.salarioSync && typeof salarioDiasSinDatos === 'function') {
    const DIAS_ALERTA = 3;
    const viejos = [];
    Object.keys(window.salarioSync).forEach(cid => {
      const filas = window.salarioSync[cid] || [];
      const ult = filas.map(f => f.updated_at).filter(Boolean).sort().pop();
      const dias = salarioDiasSinDatos(ult);
      if (dias !== null && dias >= DIAS_ALERTA) {
        const cli = allClientes.find(c => String(c.id) === String(cid));
        viejos.push({ nombre: cli ? cli.nombre : 'Cliente', dias, cuando: salarioFechaHora(ult), generada: new Date(new Date(ult).getTime() + DIAS_ALERTA * 86400000).toISOString() });
      }
    });
    if (viejos.length) {
      viejos.sort((a, b) => b.dias - a.dias);
      // viejos[0] es el que más días lleva: la alerta se generó cuando él cruzó el umbral
      alertas.push({
        tipo: 'violet',
        hace: viejos[0].generada,
        titulo: `🔄 ${viejos.length} cliente${viejos.length !== 1 ? 's' : ''} sin recibir datos de Salario:`,
        texto: viejos.slice(0, 10).map(v => `${v.nombre} (hace ${v.dias} días, ${v.cuando})`).join(' · ')
               + (viejos.length > 10 ? ` · y ${viejos.length - 10} más` : '') + '. Avisale al programador.',
        accion: null, onClick: null
      });
    }
  }

  // ── 13. API DE SALARIO: envíos rechazados por no tener un id_api válido (ej. id_api 0). Hay que cargarle el
  // id_api a esa instalación de Salario. Se quita con "Marcar resuelto". ──
  (_verApi ? (window.salarioRechazos || []) : []).slice(0, 8).forEach(r => {
    const d = r.detalle || {};
    const conv = Array.isArray(d.convenios) && d.convenios.length
      ? `${d.convenios.length} convenio${d.convenios.length !== 1 ? 's' : ''} (${d.convenios.slice(0, 4).join(', ')}${d.convenios.length > 4 ? '…' : ''})` : '';
    const emp = Array.isArray(d.empresas) && d.empresas.length ? `empresas: ${d.empresas.slice(0, 4).join(', ')}` : '';
    const pistas = [r.base ? `base «${r.base}»` : '', conv, emp, d.legajos != null ? `${d.legajos} legajos` : ''].filter(Boolean).join(' · ');
    alertas.push({
      tipo: 'violet', prio: true,   // color propio (violeta) de la API; va siempre primera y parpadea
      titulo: '🚫 Salario envió datos de un cliente sin ID válido:',
      texto: `Instalación «${r.instalacion || 'sin identificar'}» · id_api enviado: ${r.id_api_enviado || '—'}. ${r.motivo}.`
        + (pistas ? ` Datos que mandaba: ${pistas}.` : '')
        + ` Último intento: ${typeof salarioFechaHora === 'function' ? salarioFechaHora(r.ultimo_at) : r.ultimo_at}`
        + (r.cantidad > 1 ? ` (se repitió ${r.cantidad} veces)` : '')
        + '. Averiguá de qué cliente es y cargale su id_api en Salario.',
      hace: r.primero_at,
      accion: 'Marcar resuelto',
      onClick: `salarioRechazoResolver('${r.id}')`
    });
  });

  // ── 13b. Clientes nuevos en preparación que no avanzan hace PREP_DIAS_SIN_AVANCE días ──
  if (typeof prepSinAvance === 'function') prepSinAvance().forEach(x => {
    alertas.push({
      tipo: 'amber',
      titulo: x.nombre + ' — sin avances en su preparación',
      texto: `${x.nunca ? 'Todavía no completó nada' : 'No completa nada'} hace ${x.dias} días (lleva ${x.completos} de 8 pasos). Conviene escribirle para ayudarlo a avanzar.`,
      accion: 'Ver cliente',
      onClick: `prepAvisoIr('${x.cid}')`
    });
  });

  // ── 14. Clientes de Gestión sin id_api: Salario no puede mandarles datos ──
  const sinId = _verApi ? allClientes.filter(c => !c.idApi) : [];
  if (sinId.length) {
    alertas.push({
      tipo: 'violet',
      titulo: `🆔 ${sinId.length} cliente${sinId.length !== 1 ? 's' : ''} sin ID de Salario:`,
      texto: sinId.slice(0, 10).map(c => c.nombre).join(' · ') + (sinId.length > 10 ? ` · y ${sinId.length - 10} más` : '')
        + '. Sin id_api no pueden recibir datos de Salario.',
      accion: null, onClick: null
    });
  }

  // ── Render ──
  _renderAlertas(alertas);
}

// ────────── Render ──────────

window._alListasAbiertas = window._alListasAbiertas || {};
function alToggleLista(key) {
  window._alListasAbiertas[key] = !window._alListasAbiertas[key];
  if (typeof refreshAlertas === 'function') refreshAlertas();
}

function _renderAlertas(alertas) {
  const cont  = document.getElementById('alertas-container');
  const sub   = document.getElementById('alertas-page-sub');
  const badge = document.getElementById('alert-nav-badge');
  if (!cont) return;

  // Contar solo las no-verdes para el badge
  const criticas = alertas.filter(a => a.tipo !== 'green').length;

  if (badge) {
    badge.textContent = criticas > 0 ? criticas : '';
    badge.style.display = criticas > 0 ? '' : 'none';
  }
  if (sub) {
    sub.textContent = criticas > 0
      ? criticas + ' alerta' + (criticas !== 1 ? 's' : '') + ' activa' + (criticas !== 1 ? 's' : '') + ' — revisá estas situaciones'
      : 'Sin alertas críticas activas';
  }

  if (alertas.length === 0) {
    cont.innerHTML = `
      <div class="alert alert-green">
        <div style="flex:1">
          <strong>Todo en orden.</strong>&nbsp;No hay situaciones que requieran atención en este momento.
        </div>
      </div>`;
    return;
  }

  // Ordenar: red → amber → blue → green
  const ORDEN = { red: 0, violet: 0.5, amber: 1, blue: 2, green: 3 };
  alertas.sort((a, b) => ((b.prio ? 1 : 0) - (a.prio ? 1 : 0)) || ((ORDEN[a.tipo] ?? 9) - (ORDEN[b.tipo] ?? 9)));

  // ── Rediseño: severidad (u / a / m / i), categoría e ícono de cada alerta ──
  const SEV = {
    u: { n: 'Urgentes',     c1: '#ff7b6b', c2: '#e5483b', dot: '#f87171' },
    a: { n: 'Atención',     c1: '#f59a4a', c2: '#e5702e', dot: '#ec6a2c' },
    m: { n: 'Para revisar', c1: '#efc65c', c2: '#d4a02e', dot: '#e4b54f' },
    i: { n: 'Información',  c1: '#6aa8ff', c2: '#3f7be0', dot: '#6ea0ff' },
  };
  const ICO = {
    down: '<path d="m3 7 6 6 4-4 8 8"/><path d="M21 10v7h-7"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    rocket: '<path d="M4 13a8 8 0 0 1 7 7 6 6 0 0 0 3-5 9 9 0 0 0 6-8 3 3 0 0 0-3-3 9 9 0 0 0-8 6 6 6 0 0 0-5 3"/><path d="M7 14a6 6 0 0 0-3 6 6 6 0 0 0 6-3"/><path d="M15 9h.01"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.9-3M4 5v3h3"/><path d="M4 13a8 8 0 0 0 14.9 3M20 19v-3h-3"/>',
    bars: '<path d="M3 12h4v8H3zM10 4h4v16h-4zM17 9h4v11h-4z"/>',
    moon: '<path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z"/>',
    hourglass: '<path d="M6 4h12M6 20h12M7 4c0 4 5 5 5 8s-5 4-5 8M17 4c0 4-5 5-5 8s5 4 5 8"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M6 21v-2a4 4 0 0 1 4-4h2M19 16v3M19 22v.01"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
    bell: '<path d="M10 5a2 2 0 1 1 4 0 7 7 0 0 1 4 6v3a4 4 0 0 0 2 3H4a4 4 0 0 0 2-3v-3a7 7 0 0 1 4-6M9 17v1a3 3 0 0 0 6 0v-1"/>',
  };
  const limpiarTitulo = (t) => String(t || '').replace(/^[^\p{L}\p{N}"'¡¿(]+/u, '').replace(/[:\s]+$/, '');
  const clasificar = (a) => {
    const t = limpiarTitulo(a.titulo), tl = t.toLowerCase(), todo = (t + ' ' + (a.texto || '') + ' ' + (a.accion || '') + ' ' + (a.onClick || '')).toLowerCase();
    let sev = a.tipo === 'red' || a.tipo === 'violet' ? 'u' : a.tipo === 'amber' ? 'a' : 'i';
    if (sev === 'a' && /sin actividad|capacidad|sin avances|preparaci/.test(tl)) sev = 'm';
    let ap = 'General', ic = 'bell';
    if (/pendiente/.test(tl)) { ap = 'Pendientes'; ic = 'clock'; }
    else if (/salario/.test(tl)) { ap = 'Salario'; ic = 'refresh'; }
    else if (/preparaci|sin avances/.test(tl)) { ap = 'Preparación'; ic = 'user'; }
    else if (/soluci/.test(tl)) { ap = 'Soluciones'; ic = 'bulb'; }
    else if (/implementaci|tarea|fase|capacidad|go-live|impl\./.test(tl) || /disponibilidad|implementacion/.test(todo)) { ap = 'Implementación'; ic = /capacidad/.test(tl) ? 'hourglass' : (/fase|avanz|complet|finaliz|go-live/.test(todo) && sev === 'i' ? 'check' : 'rocket'); }
    else if (/score|adopci|actividad|repetici|cliente/.test(tl) || /goclientedetail|clientes/.test(todo)) { ap = 'Clientes'; ic = /score/.test(tl) ? 'down' : /adopci/.test(tl) ? 'bars' : /actividad/.test(tl) ? 'moon' : 'refresh'; }
    return { sev, ap, ic, titulo: t };
  };
  const items = alertas.map(a => Object.assign({ a }, clasificar(a)));
  const cnt = { t: items.length, u: 0, a: 0, m: 0, i: 0 };
  items.forEach(x => cnt[x.sev]++);
  const f = window._alFiltro || 't';

  const segHost = document.getElementById('alertas-seg');
  if (segHost) {
    const L = [['t', 'Todas', null], ['u', 'Urgentes', '#f87171'], ['a', 'Atención', '#ec6a2c'], ['m', 'Revisar', '#e4b54f'], ['i', 'Info', '#6ea0ff']];
    const _html = L.map(l => `<button class="${f === l[0] ? 'on' : ''}" onclick="alFiltrar('${l[0]}')">${l[2] ? `<i style="background:${l[2]}"></i>` : ''}${l[1]} <em>${cnt[l[0]]}</em></button>`).join('');
    if (segHost.children.length === L.length) {
      // actualizar en el lugar para que la transición del botón activo se vea
      L.forEach((l, k) => { const b = segHost.children[k]; b.classList.toggle('on', f === l[0]); const em = b.querySelector('em'); if (em) em.textContent = cnt[l[0]]; });
    } else segHost.innerHTML = _html;
  }

  const svg = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[k] || ICO.bell}</svg>`;
  const tarjeta = (x) => {
    const a = x.a, v = SEV[x.sev];
    const esLista = !!a.lista;
    const abierta = esLista && !!(window._alListasAbiertas && window._alListasAbiertas[a.listaKey]);
    const principal = a.accion && /resuelto/i.test(a.accion);
    const botones = esLista
      ? `<button class="al-pb" onclick="alToggleLista('${a.listaKey}')">${abierta ? 'Ocultar listado' : 'Ver listado'}</button>`
      : (a.accion && a.onClick ? `<button class="al-pb${principal ? ' al-pb--p' : ''}" onclick="${_alEscHtml(a.onClick)}">${_alEscHtml(a.accion)}</button>` : '');
    const lista = abierta ? `<div class="alert__lista">${a.lista.map(it => `
        <div class="alert__lista-fila">
          <span class="alert__lista-n">${_alEscHtml(it.nombre)}</span>
          <span class="alert__lista-d">${_alEscHtml(it.detalle)}</span>
          ${it.onClick ? `<button class="al-pb" onclick="${_alEscHtml(it.onClick)}">Ver cliente</button>` : ''}
        </div>`).join('')}</div>` : '';
    return `
      <div class="al-nt${a.prio ? ' al-nt--prio' : ''}">
        <span class="al-ic" style="--c1:${v.c1};--c2:${v.c2}">${svg(x.ic)}</span>
        <div class="al-nb">
          <div class="al-nh"><span class="al-ap">${_alEscHtml(x.ap)}</span>${a.hace ? `<span class="al-tm"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>Generada ${_alHace(a.hace)}</span>` : ''}</div>
          <h4>${_alEscHtml(x.titulo)}</h4>
          ${a.texto ? `<p>${_alEscHtml(a.texto)}</p>` : ''}
          ${lista}
          ${botones ? `<div class="al-ac">${botones}</div>` : ''}
        </div>
      </div>`;
  };

  const visibles = items.filter(x => f === 't' || x.sev === f);
  if (!visibles.length) { cont.innerHTML = '<div class="al-em">Todo en orden. No hay alertas en esta categoría.</div>'; return; }
  let h = '';
  ['u', 'a', 'm', 'i'].forEach(k => {
    const G = visibles.filter(x => x.sev === k);
    if (!G.length) return;
    if (f === 't') h += `<div class="al-gh" style="--c:${SEV[k].dot}"><i></i>${SEV[k].n}</div>`;
    h += G.map(tarjeta).join('');
  });
  cont.innerHTML = `<div class="al-nl${window._alAnim ? ' al-nl--anim' : ''}">${h}</div>`;
  window._alAnim = false;
}

function alFiltrar(f) { window._alAnim = true; window._alFiltro = f; document.querySelectorAll('#alertas-seg button').forEach(b => b.classList.toggle('on', (b.getAttribute('onclick') || '').includes("'" + f + "'"))); if (typeof refreshAlertas === 'function') refreshAlertas(); }

// ────────── Top 5 soluciones + soluciones para revisar ──────────

function refreshSolucionesAlertas() {
  const allSoluciones = (typeof soluciones !== 'undefined') ? soluciones : [];
  _renderTopSoluciones(allSoluciones);
  _renderRevisarSoluciones(allSoluciones);
}

function _renderTopSoluciones(allSoluciones) {
  const cont = document.getElementById('alertas-top-soluciones');
  if (!cont) return;

  const top5 = allSoluciones
    .slice()
    .sort((a, b) => (b.usos || 0) - (a.usos || 0))
    .slice(0, 5);

  if (top5.length === 0) {
    cont.innerHTML = `<div style="text-align:center;color:var(--text3);padding:24px;font-size:calc(13px*var(--fs,1))">Sin soluciones cargadas todavía.</div>`;
    return;
  }

  const maxUsos = top5[0].usos || 1;

  cont.innerHTML = top5.map((s, i) => {
    const cat  = (typeof CATS !== 'undefined' && CATS[s.cat]) || { label: s.cat || '—', bg: '#eee', text: '#444' };
    const pct  = Math.round(((s.usos || 0) / maxUsos) * 100);
    const medal = ['🥇','🥈','🥉','4️⃣','5️⃣'][i];
    return `
      <div style="padding:12px 20px;${i < top5.length - 1 ? 'border-bottom:1px solid var(--border)' : ''}">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">
          <span style="font-size:calc(16px*var(--fs,1));flex-shrink:0">${medal}</span>
          <div style="flex:1;min-width:0">
            <div style="font-size:calc(13px*var(--fs,1));font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"
                 title="${_alEscHtml(s.titulo)}">${_alEscHtml(s.titulo)}</div>
            <div style="font-size:calc(11px*var(--fs,1));color:var(--text3);margin-top:2px;display:flex;gap:6px;align-items:center">
              <span class="badge" style="background:${cat.bg};color:${cat.text};font-size:calc(10px*var(--fs,1))">${cat.label}</span>
              <span>${s.usos} uso${s.usos !== 1 ? 's' : ''}</span>
              <span>· ${_alEscHtml(s.autor || '—')}</span>
            </div>
          </div>
        </div>
        <div style="background:var(--surface2);border-radius:4px;height:5px;overflow:hidden">
          <div style="height:100%;width:${pct}%;background:var(--accent);border-radius:4px;transition:width 0.4s"></div>
        </div>
      </div>`;
  }).join('');
}

function _renderRevisarSoluciones(allSoluciones) {
  const cont = document.getElementById('alertas-revisar-soluciones');
  if (!cont) return;

  const ahora = new Date();
  // Soluciones con más de 90 días sin actualizar Y con al menos 1 uso
  const paraRevisar = allSoluciones
    .filter(s => {
      if (!s.updatedAt && !s.createdAt) return false;
      const fecha = new Date(s.updatedAt || s.createdAt);
      const dias  = Math.floor((ahora - fecha) / (1000 * 60 * 60 * 24));
      return dias > 60 && (s.usos || 0) >= 1;
    })
    .sort((a, b) => {
      const da = new Date(a.updatedAt || a.createdAt);
      const db = new Date(b.updatedAt || b.createdAt);
      return da - db; // más antigua primero
    })
    .slice(0, 5);

  if (paraRevisar.length === 0) {
    cont.innerHTML = `
      <div style="text-align:center;color:var(--text3);padding:24px;font-size:calc(13px*var(--fs,1))">
        Todo en orden — ninguna solución tiene más de 60 días sin actualizar.
      </div>`;
    return;
  }

  cont.innerHTML = paraRevisar.map((s, i) => {
    const cat  = (typeof CATS !== 'undefined' && CATS[s.cat]) || { label: s.cat || '—', bg: '#eee', text: '#444' };
    const fecha = new Date(s.updatedAt || s.createdAt);
    const dias  = Math.floor((ahora - fecha) / (1000 * 60 * 60 * 24));
    const meses = Math.floor(dias / 30);
    const tiempoTexto = meses >= 2 ? `hace ${meses} meses` : `hace ${dias} días`;
    const urgente = dias > 120;
    return `
      <div style="padding:12px 20px;${i < paraRevisar.length - 1 ? 'border-bottom:1px solid var(--border)' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <div style="flex:1;min-width:0">
            <div style="font-size:calc(13px*var(--fs,1));font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"
                 title="${_alEscHtml(s.titulo)}">${_alEscHtml(s.titulo)}</div>
            <div style="font-size:calc(11px*var(--fs,1));color:var(--text3);margin-top:3px;display:flex;gap:6px;align-items:center">
              <span class="badge" style="background:${cat.bg};color:${cat.text};font-size:calc(10px*var(--fs,1))">${cat.label}</span>
              <span>Actualizada ${tiempoTexto} · ${_alEscHtml(s.autor || '—')}</span>
            </div>
          </div>
          <span class="badge ${urgente ? 'b-red' : 'b-amber'}" style="flex-shrink:0">
            ${urgente ? 'Desactualizada' : 'Revisar'}
          </span>
        </div>
        <div style="display:flex;gap:8px;margin-top:8px">
          <button class="btn-sm" onclick="marcarSolucionVigente('${s.id}')">✓ Sigue vigente</button>
          <button class="btn-sm" onclick="goTo(document.querySelector('.nav-item[onclick*=biblioteca]'),'biblioteca');setTimeout(()=>verSolucion('${s.id}'),200)">Ver</button>
        </div>
      </div>`;
  }).join('');
}

// Marca una solución como revisada hoy (actualiza updated_at)
async function marcarSolucionVigente(id) {
  try {
    await dbUpdate('soluciones', id, { updated_at: new Date().toISOString() });
    // Actualizar en memoria
    const s = (typeof soluciones !== 'undefined') ? soluciones.find(x => x.id === id) : null;
    if (s) s.updatedAt = new Date().toISOString();
    refreshSolucionesAlertas();
    toast('Solución marcada como vigente');
  } catch (e) {
    console.error('Error marcando solución vigente', e);
    alert('No se pudo actualizar: ' + e.message);
  }
}

window.addEventListener('app-ready', () => {
  refreshAlertas();
  // Las soluciones se cargan en kb.js — esperamos un tick para que estén listas
  setTimeout(refreshSolucionesAlertas, 1500);
});
