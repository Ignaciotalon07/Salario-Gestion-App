// REPORTE DE PROYECTO (PDF)
// Botón "Generar reporte" en el detalle de un proyecto (Implementación → Proyectos).
// Cuenta cuál es el objetivo, las fechas, cómo viene el avance, qué se completó, qué sigue,
// qué está atrasado y el Gantt del proyecto. Mismo formato (hojas horizontales, logo, pie)
// que el reporte semanal de Implementación.
// Usa lo que ya calcula proyectos.js (proyCalc, _proyGanttHtml, PROY_SEM...).

let _rproyId = null;

function abrirModalReporteProy(pid) {
  const p = proyectos.find(x => x.id === pid);
  if (!p) return;
  _rproyId = pid;
  const c = _pClienteDe(p);
  const el = document.getElementById('rproy-nombre');
  if (el) el.textContent = p.nombre + (c ? ' — ' + c.nombre : '');
  const n = document.getElementById('rproy-notas'); if (n) n.value = '';
  const m = document.getElementById('modal-reporte-proy');
  if (m) { m.style.display = 'flex'; document.body.style.overflow = 'hidden'; }
}

function cerrarModalReporteProy() {
  const m = document.getElementById('modal-reporte-proy');
  if (m) { m.style.display = 'none'; document.body.style.overflow = ''; }
  _rproyId = null;
}

const _RPROY_RESP = { cliente: 'Cliente', equipo: 'Equipo Salario', ambos: 'Equipo Salario y Cliente' };

// "Cómo venimos": frases a partir de los mismos cálculos de la pantalla
function _rproyTextoVenimos(p, k, c) {
  const L = [];
  const nombreCli = c ? c.nombre : 'el cliente';
  if (!k.total) {
    L.push('El proyecto todavía no tiene tareas cargadas, por eso aún no se puede medir el avance.');
    return L;
  }
  L.push(`El proyecto lleva un ${k.progreso}% de avance: ${k.completas} de ${k.total} tareas completas.`);
  if (k.estado === 'finalizado') L.push(`El proyecto para ${nombreCli} fue finalizado: todas las tareas están completas.`);
  else if (k.estado === 'porArrancar') L.push(`El proyecto todavía no arrancó: está planificado para comenzar el ${formatFechaImpl(k.inicio)}.`);
  else if (k.estado === 'atrasado') {
    L.push(k.vencidas > 0
      ? `Venimos con atraso: hay ${k.vencidas} tarea${k.vencidas !== 1 ? 's' : ''} vencida${k.vencidas !== 1 ? 's' : ''}.`
      : 'Venimos con atraso respecto a lo planificado.');
  } else L.push('Venimos en tiempo, dentro de lo planificado.');

  if (k.objetivo && k.fin) {
    const dias = Math.round((k.fin - k.objetivo) / 86400000);
    if (k.estado !== 'finalizado') {
      if (dias > 0) L.push(`Con el cronograma actual terminaríamos el ${formatFechaImpl(k.fin)}, ${dias} día${dias !== 1 ? 's' : ''} después de la fecha objetivo (${formatFechaImpl(k.objetivo)}).`);
      else L.push(`Con el cronograma actual terminaríamos el ${formatFechaImpl(k.fin)}, dentro de la fecha objetivo (${formatFechaImpl(k.objetivo)}).`);
    }
  } else if (k.fin && k.estado !== 'finalizado') {
    L.push(`Fecha estimada de fin según el cronograma: ${formatFechaImpl(k.fin)}.`);
  }
  return L;
}

// Gantt del proyecto fuera de pantalla → imagen (html2canvas)
async function _rproyCapturarGantt(p, ts) {
  if (typeof html2canvas === 'undefined') return null;
  const escOriginal = window._proyEscala;
  // Escala legible: por día si el proyecto es corto; si no, por mes
  const fines = ts.map(t => _parseDate(t.fecha_fin)).filter(Boolean), inis = ts.map(t => _parseDate(t.fecha_inicio)).filter(Boolean);
  if (!fines.length || !inis.length) return null;
  const dias = Math.round((Math.max(...fines) - Math.min(...inis)) / 86400000);
  window._proyEscala = dias <= 120 ? 'dia' : 'mes';
  const html = _proyGanttHtml(p, ts);
  window._proyEscala = escOriginal;

  const cont = document.createElement('div');
  cont.style.cssText = 'position:fixed;left:-30000px;top:0;padding:8px;width:max-content;';
  cont.innerHTML = html;
  document.body.appendChild(cont);
  try {
    const bg = getComputedStyle(document.body).backgroundColor || '#ffffff';
    const ESC = 1.5;
    const top = cont.getBoundingClientRect().top;
    const cortes = Array.from(cont.querySelectorAll('.pg-fila')).map(r => Math.round((r.getBoundingClientRect().bottom - top) * ESC)).filter(v => v > 0);
    const canvas = await html2canvas(cont, { backgroundColor: bg, scale: ESC, width: cont.scrollWidth, windowWidth: cont.scrollWidth });
    canvas._cortesFilas = cortes;
    return canvas;
  } catch (e) {
    console.warn('No se pudo capturar el Gantt del proyecto', e);
    return null;
  } finally { cont.remove(); }
}

async function generarReporteProyPDF() {
  const p = proyectos.find(x => x.id === _rproyId);
  if (!p) return;
  if (typeof window.jspdf === 'undefined') { alert('No se pudo cargar la librería de exportación a PDF. Revisá tu conexión e intentá de nuevo.'); return; }

  const btn = document.getElementById('rproy-btn-generar');
  const txtBtn = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Generando...'; }

  try {
    const notas = ((document.getElementById('rproy-notas') || {}).value || '').trim();
    const c = _pClienteDe(p);
    const k = proyCalc(p);
    const sem = PROY_SEM[k.estado];
    const ganttCanvas = await _rproyCapturarGantt(p, k.ts);
    const logo = (typeof _repCargarLogo === 'function') ? await _repCargarLogo() : null;

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth(), pageH = doc.internal.pageSize.getHeight();
    const margin = 44, anchoUtil = pageW - margin * 2;
    let y = margin;
    const NARANJA = [245, 158, 11];
    const hoy = new Date();

    const checkPageBreak = (h) => { if (y + h > pageH - margin) { doc.addPage('a4', 'landscape'); y = margin; } };

    // ── Encabezado (igual que el reporte de Implementación) ──
    if (logo && logo.img.naturalWidth) {
      const logoH = 105, logoW = logoH * (logo.img.naturalWidth / logo.img.naturalHeight);
      doc.addImage(logo.img, logo.formato, -8, -6, logoW, logoH);
      y = -6 + logoH + 8;
    }
    doc.setFont('times', 'bold'); doc.setFontSize(21); doc.setTextColor(48, 48, 52);
    doc.text('Reporte de Proyecto', pageW / 2, y, { align: 'center', charSpace: 0.4 }); y += 15;
    doc.setFont('times', 'italic'); doc.setFontSize(12.5); doc.setTextColor(110);
    doc.text('Salario Gestión', pageW / 2, y, { align: 'center' }); y += 12;
    doc.setDrawColor(...NARANJA); doc.setLineWidth(1.6);
    doc.line(pageW / 2 - 90, y, pageW / 2 + 90, y); y += 40;

    doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(30);
    doc.text(p.nombre, margin, y); y += 16;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(120);
    doc.text(`${c ? c.nombre : 'Cliente'}  ·  Actualizado al ${formatFechaImpl(hoy)}`, margin, y, { charSpace: 0.2 }); y += 30;

    const seccion = (titulo, colorAcento) => {
      checkPageBreak(32 + 36); y += 6;
      const col = colorAcento || NARANJA;
      doc.setFillColor(...col); doc.rect(margin, y - 9, 3, 12, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5);
      doc.setTextColor(colorAcento ? col[0] : 40, colorAcento ? col[1] : 40, colorAcento ? col[2] : 40);
      doc.text(titulo.toUpperCase(), margin + 10, y, { charSpace: 0.6 }); y += 19;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(70);
    };
    const parrafo = (t) => { const w = doc.splitTextToSize(t, anchoUtil); checkPageBreak(w.length * 14 + 5); doc.text(w, margin, y); y += w.length * 14 + 5; };
    const item = (t) => { const w = doc.splitTextToSize('•  ' + t, anchoUtil); checkPageBreak(w.length * 13 + 3); doc.text(w, margin, y); y += w.length * 13 + 3; };

    // ── Objetivo ──
    seccion('Objetivo del proyecto');
    parrafo(p.detalle && p.detalle.trim() ? p.detalle.trim() : 'No se cargó un detalle del objetivo para este proyecto.');

    // ── Fechas clave (3 columnas) ──
    seccion('Fechas');
    const cols = [
      ['Inicio', k.inicio ? formatFechaImpl(k.inicio) : '—'],
      ['Fecha objetivo', k.objetivo ? formatFechaImpl(k.objetivo) : 'Sin definir'],
      [k.estado === 'finalizado' ? 'Fin real' : 'Fin estimado', k.fin ? formatFechaImpl(k.fin) : '—'],
    ];
    const cw = anchoUtil / 3;
    checkPageBreak(44);
    cols.forEach(([et, val], i) => {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(130);
      doc.text(et.toUpperCase(), margin + cw * i, y, { charSpace: 0.5 });
      doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(30);
      doc.text(String(val), margin + cw * i, y + 17);
    });
    y += 38;

    // ── Cómo venimos (con barra de avance) ──
    seccion('Cómo venimos');
    checkPageBreak(40);
    doc.setFillColor(230, 230, 225); doc.roundedRect(margin, y, anchoUtil, 10, 5, 5, 'F');
    const colorBarra = k.estado === 'atrasado' ? [200, 70, 55] : k.estado === 'finalizado' ? [47, 165, 111] : NARANJA;
    if (k.progreso > 0) { doc.setFillColor(...colorBarra); doc.roundedRect(margin, y, Math.max(10, anchoUtil * k.progreso / 100), 10, 5, 5, 'F'); }
    y += 24;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(40);
    doc.text(`${k.progreso}% completado  ·  Estado: ${sem.txt}`, margin, y); y += 18;
    doc.setFont('helvetica', 'normal'); doc.setTextColor(70);
    _rproyTextoVenimos(p, k, c).forEach(parrafo);

    // ── Completado / Lo que sigue / Atención ──
    seccion('Ya completado');
    const hechas = k.ts.filter(t => t.estado === 'completada')
      .sort((a, b) => String(b.fecha_completada || '').localeCompare(String(a.fecha_completada || ''))).slice(0, 8);
    if (!hechas.length) parrafo('Todavía no hay tareas completadas.');
    else hechas.forEach(t => item(`${t.tarea}${t.asesor ? '  [' + t.asesor + ']' : ''}${t.fecha_completada ? ' — ' + formatFechaImpl(t.fecha_completada) : ''}`));

    seccion('Lo que sigue');
    const prox = k.ts.filter(t => t.estado !== 'completada')
      .sort((a, b) => String(a.fecha_fin || '9999').localeCompare(String(b.fecha_fin || '9999'))).slice(0, 6);
    if (!prox.length) parrafo('No quedan tareas pendientes.');
    else prox.forEach(t => item(`${t.tarea}${t.asesor ? '  [' + t.asesor + ']' : ''}${t.fecha_fin ? ' — ' + formatFechaImpl(t.fecha_fin) : ''}${t.estado === 'en_progreso' ? ' (en curso)' : ''}`));

    const venc = k.ts.filter(t => t.estado !== 'completada' && _parseDate(t.fecha_fin) && _parseDate(t.fecha_fin) < _pHoy());
    if (venc.length) {
      seccion('Atención', [180, 55, 45]);
      venc.forEach(t => {
        const d = Math.round((_pHoy() - _parseDate(t.fecha_fin)) / 86400000);
        item(`${t.tarea}${t.asesor ? '  [' + t.asesor + ']' : ''} — ${d} día${d !== 1 ? 's' : ''} de atraso`);
      });
    }

    // ── Gantt ──
    if (ganttCanvas) {
      const escalaBase = anchoUtil / ganttCanvas.width;
      const altoGantt = ganttCanvas.height * escalaBase;
      doc.addPage('a4', 'landscape'); y = margin;
      seccion(`Diagrama de Gantt — Actualizado al ${formatFechaImpl(hoy)}`);
      const espacio = (pageH - margin) - y;
      if (altoGantt <= espacio) {
        doc.addImage(ganttCanvas.toDataURL('image/png'), 'PNG', margin, y, anchoUtil, altoGantt);
      } else if (espacio / altoGantt >= 0.6) {
        const esc = escalaBase * (espacio / altoGantt), w = ganttCanvas.width * esc;
        doc.addImage(ganttCanvas.toDataURL('image/png'), 'PNG', margin + (anchoUtil - w) / 2, y, w, ganttCanvas.height * esc);
      } else if (typeof _rimplAgregarCanvasPaginado === 'function') {
        _rimplAgregarCanvasPaginado(doc, ganttCanvas, margin, y);
      }
    }

    if (notas) {
      doc.addPage('a4', 'landscape'); y = margin;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(20);
      doc.text('Notas', margin, y); y += 18;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(60);
      parrafo(notas);
    }

    // Pie de página
    const total = doc.getNumberOfPages();
    const fechaGen = hoy.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const autor = (typeof getCurrentUserName === 'function' && getCurrentUserName()) || '';
    for (let i = 1; i <= total; i++) {
      doc.setPage(i);
      doc.setDrawColor(225, 225, 220); doc.setLineWidth(0.6); doc.line(margin, pageH - 28, pageW - margin, pageH - 28);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(130);
      doc.text(`Generado el ${fechaGen}${autor ? ' por ' + autor : ''} — Salario`, margin, pageH - 16);
      doc.text(`Página ${i} de ${total}`, pageW - margin, pageH - 16, { align: 'right' });
    }

    doc.save(`proyecto_${(c ? c.nombre : 'cliente').replace(/[^a-zA-Z0-9]/g, '_')}_${p.nombre.replace(/[^a-zA-Z0-9]/g, '_')}_${hoy.toISOString().slice(0, 10)}.pdf`);
    cerrarModalReporteProy();
  } catch (e) {
    console.error('Error generando el reporte del proyecto', e);
    alert('No se pudo generar el PDF: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = txtBtn || 'Descargar PDF'; }
  }
}
