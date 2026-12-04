// Cierra la sesión tras 4 horas sin actividad (Gestión y portal).
// La última actividad se guarda en localStorage, así vale para todas las pestañas.
(function () {
  const LIMITE_MS = 4 * 60 * 60 * 1000;
  const CLAVE = 'salario.ultima_actividad';
  let cerrando = false;

  function marcar() {
    try { localStorage.setItem(CLAVE, String(Date.now())); } catch (e) { /* sin almacenamiento */ }
  }
  function ultima() {
    try { return parseInt(localStorage.getItem(CLAVE) || '0', 10) || 0; } catch (e) { return 0; }
  }
  function cliente() {
    try { return typeof sb === 'function' ? sb() : sb; } catch (e) { return null; }
  }

  async function revisar() {
    if (cerrando) return;
    const u = ultima();
    if (!u) { marcar(); return; }
    if (Date.now() - u < LIMITE_MS) return;
    const c = cliente();
    if (!c || !c.auth) return;
    const { data } = await c.auth.getSession();
    if (!data || !data.session) { marcar(); return; } // no hay sesión abierta
    cerrando = true;
    try { sessionStorage.setItem('login-aviso', 'Tu sesión se cerró por inactividad. Ingresá de nuevo.'); } catch (e) {}
    try { await c.auth.signOut(); } catch (e) {}
    try { localStorage.removeItem(CLAVE); } catch (e) {}
    window.location.reload();
  }

  // Arranque: si la sesión es vieja (ej. de ayer) se cierra antes de entrar
  revisar().then(() => { if (!cerrando && !ultima()) marcar(); });

  // Actividad del usuario (se limita a 1 escritura por minuto)
  let ult = 0;
  ['click', 'keydown', 'mousemove', 'scroll', 'touchstart'].forEach(ev =>
    window.addEventListener(ev, () => {
      const ahora = Date.now();
      if (ahora - ult > 60000) { ult = ahora; marcar(); }
    }, { passive: true, capture: true })
  );

  setInterval(revisar, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revisar(); });
})();
