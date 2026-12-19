// watch-links.js — Enlaces en español en la ficha de la película
(function () {
  "use strict";

  const ATTR = "data-frame-wl";
  const SUPABASE_URL = "https://TU-PROYECTO.supabase.co";
  const SUPABASE_ANON_KEY = "TU-ANON-KEY";
  let renderedId = null;

  function getMovieId(pgc) {
    try {
      if (typeof PG === "string") {
        const m = PG.match(/^movie:(\d+)$/);
        if (m) return m[1];
      }
    } catch (_) {}
    const btn = pgc.querySelector("[data-pt]");
    if (btn) return btn.dataset.pt;
    return null;
  }

  function ensureBox(pgc) {
    let box = pgc.querySelector("[" + ATTR + "]");
    if (box) return box;
    box = document.createElement("div");
    box.setAttribute(ATTR, "1");
    box.style.cssText = "margin:12px 0;";

    let sec = null;
    for (const h of pgc.querySelectorAll(".sech2, h2, h3")) {
      if (/d[óo]nde\s*ver/i.test(h.textContent || "")) {
        sec = h.closest(".sech2") || h;
        break;
      }
    }
    if (sec) {
      sec.parentElement.insertBefore(box, sec.nextSibling);
    } else {
      const nueva = document.createElement("div");
      nueva.className = "sech2";
      nueva.innerHTML = "<h2>Dónde ver online</h2>";
      nueva.appendChild(box);
      pgc.appendChild(nueva);
    }
    return box;
  }

  async function render(pgc, id) {
    const box = ensureBox(pgc);
    if (box.dataset.id === id && box.dataset.done === "1") return;
    box.dataset.id = id;
    box.dataset.done = "0";

    let slots = box.querySelector(".slots");
    if (!slots) {
      slots = document.createElement("div");
      slots.className = "slots";
      slots.style.cssText =
        "display:flex;flex-direction:column;gap:6px;margin-top:8px;";
      box.appendChild(slots);
    }
    slots.innerHTML =
      '<span style="color:var(--mu);font-size:.8235rem;">Buscando enlaces en español…</span>';

    try {
      const res = await fetch(
        `${SUPABASE_URL}/functions/v1/get-spanish-links?tmdbId=${id}`,
        { headers: { Authorization: `Bearer ${SUPABASE_ANON_KEY}` } }
      );

      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();

      if (!data.links || data.links.length === 0) {
        slots.innerHTML =
          '<span style="color:var(--mu);font-size:.8235rem;">No hay enlaces disponibles.</span>';
        box.dataset.done = "1";
        return;
      }

      slots.innerHTML = "";
      data.links.forEach((link) => {
        const a = document.createElement("a");
        a.href = link.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.className = "btn";
        a.style.cssText =
          "text-decoration:none;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;gap:8px;";

        const nameSpan = document.createElement("span");
        nameSpan.textContent = link.name;
        nameSpan.style.fontWeight = "600";

        const langSpan = document.createElement("span");
        langSpan.textContent = link.language;
        langSpan.style.cssText =
          "font-size:.75rem;opacity:.75;font-weight:400;text-align:right;";

        a.appendChild(nameSpan);
        a.appendChild(langSpan);
        slots.appendChild(a);
      });
      box.dataset.done = "1";
    } catch (e) {
      console.error("[watch-links]", e);
      slots.innerHTML =
        '<span style="color:var(--mu);font-size:.8235rem;">Error al cargar los enlaces.</span>';
    }
  }

  function tryRender() {
    const pg = document.getElementById("pg");
    if (!pg || !pg.classList.contains("on")) return;
    const pgc = pg.querySelector(".pgc");
    if (!pgc) return;
    const id = getMovieId(pgc);
    if (!id) return;
    if (renderedId === id && pgc.querySelector("[" + ATTR + "]")) return;
    renderedId = id;
    render(pgc, id);
  }

  function observe() {
    const pg = document.getElementById("pg");
    if (!pg) return;
    new MutationObserver(() => {
      if (pg.classList.contains("on")) setTimeout(tryRender, 120);
      else renderedId = null;
    }).observe(pg, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    });
    document.addEventListener("click", () => setTimeout(tryRender, 150), true);
  }

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", () => {
      observe();
      tryRender();
    });
  else {
    observe();
    tryRender();
  }
})();
