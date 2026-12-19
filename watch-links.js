// watch-links.js — Enlaces en español integrados en la ficha de película
(function () {
  "use strict";

  const ATTR = "data-frame-wl";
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
      // URL y anon key reales desde config.js (window.SB)
      if (!window.SB || !window.SB.url || !window.SB.key) {
        throw new Error("Falta window.SB.url o window.SB.key en config.js");
      }

      const base = String(window.SB.url).replace(/\/$/, "");
      let token = window.SB.key;

      // Si hay sesión iniciada en Supabase, usamos su access_token
      try {
        if (typeof sb !== "undefined" && sb.auth) {
          const { data } = await sb.auth.getSession();
          if (data && data.session && data.session.access_token) {
            token = data.session.access_token;
          }
        }
      } catch (_) {}

      const res = await fetch(
        `${base}/functions/v1/get-spanish-links?tmdbId=${encodeURIComponent(id)}`,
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
