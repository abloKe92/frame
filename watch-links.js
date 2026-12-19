// watch-links.js — Enlaces en español integrados en la ficha de película
(function () {
  "use strict";

  const ATTR = "data-frame-wl";
  let renderedId = null;

  function getMovieInfo(pgc) {
    let id = null;
    let tipo = "movie";
    let titulo = "";
    let anio = "";
    let imdbId = "";

    try {
      if (typeof PG === "string") {
        const m = PG.match(/^(movie|tv):(\d+)$/);
        if (m) {
          tipo = m[1];
          id = m[2];
        }
      }
    } catch (_) {}

    if (!id) {
      const btn = pgc.querySelector("[data-pt]");
      if (btn) id = btn.dataset.pt;
    }
    if (!id) return null;

    // Leemos metadatos de la película desde la caché global CAT de Frame
    try {
      if (typeof CAT !== "undefined") {
        const c = CAT[`${tipo}:${id}`];
        if (c) {
          titulo = c.titulo || "";
          anio = String(c.anio || (c.fecha_estreno ? c.fecha_estreno.slice(0, 4) : "") || "");
          if (c.imdb_id) imdbId = c.imdb_id;
        }
      }
    } catch (_) {}

    // Si no hay título en CAT, lo intentamos sacar del DOM de la ficha
    if (!titulo) {
      const h = pgc.querySelector(".hero2 h2, h2, .pgt");
      if (h) titulo = (h.textContent || "").trim();
    }

    return { id, tipo, titulo, anio, imdbId };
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

  async function render(pgc, info) {
    const box = ensureBox(pgc);
    const key = `${info.tipo}:${info.id}`;
    if (box.dataset.id === key && box.dataset.done === "1") return;
    box.dataset.id = key;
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
      if (!window.SB || !window.SB.url || !window.SB.key) {
        throw new Error("Falta window.SB.url o window.SB.key en config.js");
      }

      const base = String(window.SB.url).replace(/\/$/, "");
      let token = window.SB.key;
      try {
        if (typeof sb !== "undefined" && sb.auth) {
          const { data } = await sb.auth.getSession();
          if (data && data.session && data.session.access_token) {
            token = data.session.access_token;
          }
        }
      } catch (_) {}

      const params = new URLSearchParams({
        tmdbId: info.id,
        tipo: info.tipo,
        titulo: info.titulo || "",
        anio: info.anio || "",
        imdbId: info.imdbId || "",
      });

      const res = await fetch(
        `${base}/functions/v1/get-spanish-links?${params.toString()}`,
        {
          method: "GET",
          headers: {
            apikey: window.SB.key,
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} ${txt.slice(0, 160)}`);
      }

      const data = await res.json();

      if (!data || !data.links || data.links.length === 0) {
        slots.innerHTML =
          '<span style="color:var(--mu);font-size:.8235rem;">No hay enlaces en español disponibles.</span>';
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
        langSpan.textContent = link.language || "Español";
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
        '<span style="color:var(--mu);font-size:.8235rem;">Error al cargar los enlaces: ' +
        String((e && e.message) || "desconocido").slice(0, 140) +
        "</span>";
    }
  }

  function tryRender() {
    const pg = document.getElementById("pg");
    if (!pg || !pg.classList.contains("on")) return;
    const pgc = pg.querySelector(".pgc");
    if (!pgc) return;

    const info = getMovieInfo(pgc);
    if (!info) return;

    const key = `${info.tipo}:${info.id}`;
    if (renderedId === key && pgc.querySelector("[" + ATTR + "]")) return;
    renderedId = key;
    render(pgc, info);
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

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      observe();
      tryRender();
    });
  } else {
    observe();
    tryRender();
  }
})();
