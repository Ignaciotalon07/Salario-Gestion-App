// ─────────────────────────────────────────────────────────────────────────────
// LOGIN (arena clásico): selector Equipo / Clientes con animación de textos.
// Es solo visual (cambia los textos y los brillos): los dos entran con el mismo
// formulario; después del login, auth.js manda a cada uno a su app.
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  var root = document.getElementById('login-overlay');
  if (!root) return;
  var busy = false;
  var copy = {
    equipo:   { eyebrow: 'ACCESO DEL EQUIPO',   title: 'Tu espacio de trabajo te espera', sub: 'Ingresá con tu cuenta de equipo de Salario habilitada para continuar.',                              cta: 'Entrar a Gestión' },
    clientes: { eyebrow: 'ACCESO DE CLIENTES', title: 'Hola, te estábamos esperando', sub: 'Ingresá con el usuario y clave que te generamos para continuar.', cta: 'Entrar a mi portal' }
  };
  var els   = [].slice.call(root.querySelectorAll('[data-k]'));
  var btns  = [].slice.call(root.querySelectorAll('.lg-seg button'));
  var thumb = root.querySelector('.lg-thumb');
  function paint(mode) { btns.forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.mode === mode); }); }
  function go(mode) {
    if (busy || root.dataset.mode === mode) return;
    busy = true;
    root.dataset.mode = mode; paint(mode);
    thumb.classList.remove('lg-squish'); void thumb.offsetWidth; thumb.classList.add('lg-squish');
    els.forEach(function (el, i) {
      setTimeout(function () { el.classList.add('lg-out'); }, i * 45);
      setTimeout(function () {
        el.textContent = copy[mode][el.dataset.k];
        el.classList.remove('lg-out'); el.classList.add('lg-in');
        void el.offsetWidth; el.classList.remove('lg-in');
      }, 260 + i * 45);
    });
    setTimeout(function () { busy = false; }, 260 + els.length * 45 + 380);
  }
  btns.forEach(function (b) { b.addEventListener('click', function () { go(b.dataset.mode); }); });
  paint(root.dataset.mode);
})();
