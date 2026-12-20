// URL real de tu Edge Function en Supabase
const API_DISPONIBILIDAD =
  "https://wildptuwwwrvltscrrpq.supabase.co/functions/v1/disponibilidad";

// ─────────────────────────────────────────────
// 1. Estilos (modal reproductor + botón flotante)
// ─────────────────────────────────────────────
(function inyectarEstilos() {
  if (document.getElementById("estilos-reproductor")) return;
  const style = document.createElement("style");
  style.id = "estilos-reproductor";
  style.textContent = `
    #modal-reproductor {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.92);
      z-index: 2147483000;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    #modal-reproductor.activo {
      display: flex;
    }
    #modal-reproductor iframe {
      width: 100%;
      height: 100%;
      max-width: 1280px;
      max-height: 90vh;
      border: 0;
      border-radius: 8px;
      background: #000;
    }
    #btn-cerrar-reproductor {
      position: absolute;
      top: 12px;
      right: 16px;
      background: #e50914;
      color: #fff;
      border: 0;
      border-radius: 50%;
      width: 42px;
      height: 42px;
      font-size: 20px;
      cursor: pointer;
      z-index: 2147483001;
    }
    #btn-flotante-espanol {
      position: fixed;
      right: 20px;
      bottom: 24px;
      z-index: 2147482000;
      background: #e50914;
      color: #fff;
      border: 0;
      border-radius: 999px;
      padding: 12px 20px;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 6px 20px rgba(0,0,0,.45);
      display: none;
      align-items: center;
      gap: 8px;
    }
    #btn-flotante-espanol.visible {
      display: inline-flex;
    }
  `;
  document.head.appendChild(style);
})();

// ─────────────────────────────────────────────
// 2. Reproductor modal
// ─────────────────────────────────────────────
function abrirReproductor(embedUrl) {
  let modal = document.getElementById("modal-reproductor");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "modal-reproductor";
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <button id="btn-cerrar-reproductor" title="Cerrar">✕</button>
    <iframe
      src="${embedUrl}"
      allowfullscreen
      allow="fullscreen; autoplay"
      webkitallowfullscreen
      mozallowfullscreen
    ></iframe>
  `;
  modal.classList.add("activo");

  const cerrar = () => {
    modal.classList.remove("activo");
    modal.innerHTML = "";
  };

  document.getElementById("btn-cerrar-reproductor").onclick = cerrar;
  modal.onclick = (e) => {
    if (e.target === modal) cerrar();
  };
}

// ─────────────────────────────────────────────
// 3. Llamada a Supabase y apertura
// ─────────────────────────────────────────────
async function verEnEspanol(tmdbId, tipo = "movie", season = 1, episode = 1) {
  try {
    const url = `${API_DISPONIBILIDAD}?tmdb=${encodeURIComponent(tmdbId)}&tipo=${encodeURIComponent(tipo)}&season=${encodeURIComponent(season)}&episode=${encodeURIComponent(episode)}`;
    const res = await fetch(url);
    const data = await res.json();

    if (data.disponible && data.embedUrl) {
      abrirReproductor(data.embedUrl);
    } else {
      alert("No disponible en español por el momento.");
    }
  } catch (err) {
    console.error("Error al comprobar disponibilidad:", err);
    alert("Error de conexión con el servidor.");
  }
}

// ─────────────────────────────────────────────
// 4. Autodetección de TMDB ID y modal abierto
// ─────────────────────────────────────────────
const catalogoMap = new Map(); // titulo normalizado -> { id, tipo }
let ultimoClick = { id: null, ts: 0 };

function normalizar(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function guardarTitulo(titulo, id, tipo) {
  const n = normalizar(titulo);
  if (!n || n.length < 2) return;
  if (!catalogoMap.has(n)) {
    catalogoMap.set(n, { id: Number(id), tipo: tipo || "movie" });
  }
}

function registrarObjeto(obj, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 6) return;

  if (Array.isArray(obj)) {
    for (const item of obj) registrarObjeto(item, depth + 1);
    return;
  }

  const titulo = obj.title || obj.name || obj.titulo || obj.original_title || obj.original_name;
  const tienePintaMedia =
    obj.poster_path ||
    obj.backdrop_path ||
    obj.overview ||
    obj.media_type ||
    obj.vote_average ||
    obj.release_date ||
    obj.first_air_date;

  let id = null;
  if (obj.tmdb_id != null && !isNaN(Number(obj.tmdb_id))) {
    id = Number(obj.tmdb_id);
  } else if (obj.tmdbId != null && !isNaN(Number(obj.tmdbId))) {
    id = Number(obj.tmdbId);
  } else if (
    typeof obj.id === "number" &&
    obj.id > 0 &&
    obj.id < 3000000 &&
    titulo &&
    tienePintaMedia
  ) {
    id = obj.id;
  }

  if (id && titulo) {
    let tipo = "movie";
    const mt = obj.media_type || obj.tipo;
    if (mt === "tv" || mt === "series" || mt === "serie") {
      tipo = "tv";
    } else if (obj.first_air_date || obj.name) {
      tipo = "tv";
    }
    guardarTitulo(titulo, id, tipo);
    if (obj.original_title) guardarTitulo(obj.original_title, id, tipo);
    if (obj.original_name) guardarTitulo(obj.original_name, id, tipo);
  }

  for (const key in obj) {
    try {
      if (obj[key] && typeof obj[key] === "object") {
        registrarObjeto(obj[key], depth + 1);
      }
    } catch (_) {}
  }
}

// Interceptar fetch para capturar respuestas JSON de TMDB/Supabase
const fetchOriginal = window.fetch.bind(window);
window.fetch = async (...args) => {
  const res = await fetchOriginal(...args);
  try {
    const urlStr = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
    const m = urlStr.match(/\/(movie|tv)\/(\d+)/i);
    if (m) {
      guardarTitulo("__reciente__", Number(m[2]), m[1].toLowerCase() === "tv" ? "tv" : "movie");
    }
    const clone = res.clone();
    clone
      .json()
      .then((data) => registrarObjeto(data))
      .catch(() => {});
  } catch (_) {}
  return res;
};

// Guardar último click (por si la tarjeta tiene data-id / data-tmdb)
document.addEventListener(
  "click",
  (e) => {
    try {
      const el = e.target.closest("[data-tmdb],[data-tmdb-id],[data-id]");
      if (el) {
        const raw =
          el.getAttribute("data-tmdb") ||
          el.getAttribute("data-tmdb-id") ||
          el.getAttribute("data-id");
        if (raw && /^\d+$/.test(raw)) {
          const num = Number(raw);
          if (num > 0 && num < 3000000) {
            ultimoClick = { id: num, ts: Date.now() };
          }
        }
      }
    } catch (_) {}
  },
  true
);

// Buscar un modal abierto grande que no sea el nuestro
function buscarModalAbierto() {
  const candidatos = [];
  const all = document.querySelectorAll("body *");
  for (const el of all) {
    if (el.id === "modal-reproductor" || el.id === "btn-flotante-espanol") continue;
    if (el.closest("#modal-reproductor")) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 240 || rect.height < 220) continue;
    const st = getComputedStyle(el);
    if (st.position === "fixed" || st.position === "absolute") {
      const z = parseInt(st.zIndex, 10) || 0;
      if (z >= 20 || st.position === "fixed") {
        candidatos.push({ el, area: rect.width * rect.height, z });
      }
    }
  }
  candidatos.sort((a, b) => b.z - a.z || b.area - a.area);
  return candidatos[0]?.el || null;
}

function buscarIdEnModal(modal) {
  if (!modal) return null;

  // 1. Atributos con tmdb/id numérico
  const conAtributo = modal.querySelector("[data-tmdb],[data-tmdb-id],[data-id]");
  if (conAtributo) {
    const raw =
      conAtributo.getAttribute("data-tmdb") ||
      conAtributo.getAttribute("data-tmdb-id") ||
      conAtributo.getAttribute("data-id");
    if (raw && /^\d+$/.test(raw)) {
      const num = Number(raw);
      if (num > 0 && num < 3000000) return { id: num, tipo: "movie" };
    }
  }

  // 2. Títulos en encabezados
  const nodosTitulo = modal.querySelectorAll("h1,h2,h3,[class*='title'],[class*='titulo']");
  for (const nodo of nodosTitulo) {
    const n = normalizar(nodo.textContent);
    if (catalogoMap.has(n)) return catalogoMap.get(n);
  }

  // 3. Texto completo del modal contra nuestro catálogo
  const textoModal = " " + normalizar(modal.textContent) + " ";
  let mejor = null;
  for (const [titulo, info] of catalogoMap.entries()) {
    if (titulo === "__reciente__" || titulo.length < 3) continue;
    if (textoModal.includes(" " + titulo + " ")) {
      if (!mejor || titulo.length > mejor.len) {
        mejor = { ...info, len: titulo.length };
      }
    }
  }
  if (mejor) return { id: mejor.id, tipo: mejor.tipo };

  // 4. Último click reciente
  if (ultimoClick.id && Date.now() - ultimoClick.ts < 5000) {
    return { id: ultimoClick.id, tipo: "movie" };
  }

  return null;
}

// Botón flotante
let btnFlotante = null;
let idActual = null;

function crearBotonFlotante() {
  if (btnFlotante) return btnFlotante;
  btnFlotante = document.createElement("button");
  btnFlotante.id = "btn-flotante-espanol";
  btnFlotante.innerHTML = "▶ Ver en español";
  btnFlotante.onclick = () => {
    if (!idActual) return;
    btnFlotante.classList.remove("visible");
    verEnEspanol(idActual.id, idActual.tipo);
  };
  document.body.appendChild(btnFlotante);
  return btnFlotante;
}

// Revisar DOM cada vez que cambia (con debounce)
let timer = null;
function revisar() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const modal = buscarModalAbierto();
    const btn = crearBotonFlotante();

    if (!modal) {
      btn.classList.remove("visible");
      idActual = null;
      return;
    }

    const encontrado = buscarIdEnModal(modal);
    if (encontrado) {
      idActual = encontrado;
      btn.classList.add("visible");
      window.__frameDebug = { modal: true, idActual };
    } else {
      btn.classList.remove("visible");
      idActual = null;
      window.__frameDebug = { modal: true, idActual: null, catalogoSize: catalogoMap.size };
    }
  }, 250);
}

new MutationObserver(revisar).observe(document.documentElement, {
  childList: true,
  subtree: true,
  attributes: true,
});

window.addEventListener("load", revisar);
