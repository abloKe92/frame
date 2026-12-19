// watch-links.js — Se ejecuta solo al abrir la ficha de una película
(function () {
  'use strict';

  const CDN = 'https://esm.sh/tmdb-embed-providers@0.1.1';
  const ATTR = 'data-frame-wl';
  let renderedId = null;

  // Extrae el ID de película desde la variable global PG ("movie:550") o desde el DOM
  function getMovieId(pgc) {
    try {
      if (typeof PG === 'string') {
        const m = PG.match(/^movie:(\d+)$/);
        if (m) return m[1];
      }
    } catch (_) {}

    const btn = pgc.querySelector('[data-pt]');
    if (btn) return btn.dataset.pt;

    return null;
  }

  function ensureBox(pgc) {
    let box = pgc.querySelector('[' + ATTR + ']');
    if (box) return box;

    box = document.createElement('div');
    box.setAttribute(ATTR, '1');
    box.style.cssText = 'margin:12px 0;';

    // Si ya existe un encabezado "Dónde ver", lo usamos; si no, creamos la sección
    let sec = null;
    for (const h of pgc.querySelectorAll('.sech2, h2, h3')) {
      if (/d[óo]nde\s*ver/i.test(h.textContent || '')) {
        sec = h.closest('.sech2') || h;
        break;
      }
    }

    if (sec) {
      sec.parentElement.insertBefore(box, sec.nextSibling);
    } else {
      const nueva = document.createElement('div');
      nueva.className = 'sech2';
      nueva.innerHTML = '<h2>Dónde ver</h2>';
      nueva.appendChild(box);
      pgc.appendChild(nueva);
    }
    return box;
  }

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

  function tryRender() {
    const pg = document.getElementById('pg');
    if (!pg || !pg.classList.contains('on')) return;
    const pgc = pg.querySelector('.pgc');
    if (!pgc) return;

    const id = getMovieId(pgc);
    if (!id) return;

    if (renderedId === id && pgc.querySelector('[' + ATTR + ']')) return;
    renderedId = id;
    render(pgc, id);
  }

  function observe() {
    const pg = document.getElementById('pg');
    if (!pg) return;

    const obs = new MutationObserver(() => {
      if (pg.classList.contains('on')) {
        setTimeout(tryRender, 120);
      } else {
        renderedId = null;
      }
    });
    obs.observe(pg, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

    // También escuchamos clics por si la ficha se abre sin cambiar clases de golpe
    document.addEventListener('click', () => setTimeout(tryRender, 150), true);
  }

  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', () => { observe(); tryRender(); });
  else { observe(); tryRender(); }
})();
