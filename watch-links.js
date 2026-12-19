// watch-links.js — Añade enlaces de streaming en la ficha de una película.
(function () {
  'use strict';

  const CDN = 'https://esm.sh/tmdb-embed-providers@0.1.1';
  const ATTR = 'data-frame-wl';
  let currentId = null;
  let renderedId = null;

  // 1) Interceptar fetch para capturar el ID de TMDB que pide tu app
  const origFetch = window.fetch;
  window.fetch = function (...args) {
    try {
      const u = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url);
      if (u) {
        const m = u.match(/themoviedb\.org\/3\/movie\/(\d+)(?!\/)/);
        if (m) {
          currentId = m[1];
          setTimeout(tryRender, 80);
        }
      }
    } catch (_) {}
    return origFetch.apply(this, args);
  };

  // 2) Buscar un heading existente "Dónde ver" / "Donde ver"
  function findHeading(pgc) {
    for (const h of pgc.querySelectorAll('.sech2, h2, h3')) {
      if (/d[óo]nde\s*ver/i.test(h.textContent || '')) {
        return h.closest('.sech2') || h;
      }
    }
    return null;
  }

  // 3) Crear el contenedor si no existe
  function ensureBox(pgc) {
    let box = pgc.querySelector('[' + ATTR + ']');
    if (box) return box;

    box = document.createElement('div');
    box.setAttribute(ATTR, '1');
    box.style.cssText = 'margin:10px 0;';

    const sec = document.createElement('div');
    sec.className = 'sech2';
    sec.innerHTML = '<h2>Dónde ver</h2>';
    sec.appendChild(box);
    pgc.appendChild(sec);
    return box;
  }

  // 4) Renderizar los enlaces
  async function render(pgc, id) {
    const box = ensureBox(pgc);
    if (box.dataset.id === id && box.dataset.done === '1') return;
    box.dataset.id = id;
    box.dataset.done = '0';

    let slots = box.querySelector('.slots');
    if (!slots) {
      slots = document.createElement('div');
      slots.className = 'slots';
      slots.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;';
      box.appendChild(slots);
    }
    slots.innerHTML = '<span style="color:var(--mu);font-size:.8235rem;">Buscando enlaces…</span>';

    try {
      const mod = await import(CDN);
      const build = mod.buildMovieSources || mod.default;
      const sources = build(Number(id));

      if (!sources || !sources.length) {
        slots.innerHTML = '<span style="color:var(--mu);font-size:.8235rem;">No hay enlaces disponibles.</span>';
        box.dataset.done = '1';
        return;
      }

      slots.innerHTML = '';
      sources.forEach((url, i) => {
        const a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = 'Opción ' + (i + 1);
        a.className = 'btn';
        a.style.cssText = 'text-decoration:none;padding:8px 14px;display:inline-block;';
        slots.appendChild(a);
      });
      box.dataset.done = '1';
    } catch (e) {
      console.error('[watch-links]', e);
      slots.innerHTML = '<span style="color:var(--mu);font-size:.8235rem;">Error al cargar los enlaces.</span>';
    }
  }

  // 5) Intentar renderizar cuando la ficha esté abierta
  function tryRender() {
    const pg = document.getElementById('pg');
    if (!pg || !pg.classList.contains('on')) return;
    const pgc = pg.querySelector('.pgc');
    if (!pgc) return;

    // Si no tenemos ID por fetch, plan B: buscar el botón "vista" con data-pt
    let id = currentId;
    if (!id) {
      const btn = pgc.querySelector('[data-pt]');
      if (btn) id = btn.dataset.pt;
    }
    if (!id) return;

    if (renderedId === id && pgc.querySelector('[' + ATTR + ']')) return;
    renderedId = id;
    render(pgc, id);
  }

  // 6) Observar apertura/cierre de la ficha
  function observe() {
    const pg = document.getElementById('pg');
    if (!pg) return;
    new MutationObserver(() => {
      if (pg.classList.contains('on')) setTimeout(tryRender, 100);
      else renderedId = null;
    }).observe(pg, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', () => { observe(); tryRender(); });
  else { observe(); tryRender(); }
})();
