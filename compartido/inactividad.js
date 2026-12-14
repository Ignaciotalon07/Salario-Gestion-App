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
    let data = null;
    try { ({ data } = await c.auth.getSession()); } catch (e) { return; }
    if (!data || !data.session) { marcar(); return; } // no hay sesión abierta
    cerrando = true;
    try { sessionStorage.setItem('login-aviso', 'Tu sesión se cerró por inactividad. Ingresá de nuevo.'); } catch (e) {}
    try { await c.auth.signOut(); } catch (e) {}
    try { localStorage.removeItem(CLAVE); } catch (e) {}
    window.location.reload();
  }

  // Arranque: NO se toca la sesión mientras la app se está iniciando (evita chocar con el login).
  // La primera revisión corre cuando la app ya terminó de cargar ('app-ready' en Gestión, 'portal-ready' si existe)
  // o, como respaldo, a los 15 segundos.
  if (!ultima()) marcar();
  window.addEventListener('app-ready', () => setTimeout(revisar, 1500));
  setTimeout(revisar, 15000);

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
