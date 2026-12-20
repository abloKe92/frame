// URL real de tu Edge Function en Supabase
const API_DISPONIBILIDAD =
  "https://wildptuwwwrvltscrrpq.supabase.co/functions/v1/disponibilidad";

// ─────────────────────────────────────────────
// 1. Estilos (botón en ficha + modal reproductor)
// ─────────────────────────────────────────────
(function inyectarEstilos() {
  if (document.getElementById("estilos-reproductor")) return;
  const style = document.createElement("style");
  style.id = "estilos-reproductor";
  style.textContent = `
    #btn-ver-espanol-inline {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      margin: 12px 0;
      padding: 12px 18px;
      background: #e50914;
      color: #fff;
      border: 0;
      border-radius: 10px;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 4px 14px rgba(229, 9, 20, 0.35);
      transition: transform 0.15s ease, filter 0.15s ease;
    }
    #btn-ver-espanol-inline:hover {
      filter: brightness(1.1);
      transform: translateY(-1px);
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
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
      display: none;
      align-items: center;
      gap: 8px;
    }
    #btn-flotante-espanol.visible {
      display: inline-flex;
    }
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
  `;
  document.head.appendChild(style);
})();

// ─────────────────────────────────────────────
// 2. Reproductor modal (solo ventana del player)
// ─────────────────────────────────────────────
function abrirReproductor(embedUrl) {
  let modal = document.getElementById("modal-reproductor");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "modal-reproductor";
    document.body.appendChild(modal);
  }

  // Forzar HTTPS y usar la ruta directa /f/embed/ para evitar redirección mixta
  const urlSegura = String(embedUrl || "")
    .replace(/^http:\/\//i, "https://")
    .replace("/play/embed/", "/f/embed/");

  modal.innerHTML = `
    <button id="btn-cerrar-reproductor" title="Cerrar">✕</button>
    <iframe
      src="${urlSegura}"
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

// Cerrar con tecla Escape
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const modal = document.getElementById("modal-reproductor");
    if (modal && modal.classList.contains("activo")) {
      modal.classList.remove("activo");
      modal.innerHTML = "";
    }
  }
});

// ─────────────────────────────────────────────
// 3. Llamada a Supabase y apertura del iframe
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
// 4. Captura del catálogo (títulos + sinopsis + ID)
// ─────────────────────────────────────────────
const catalogoMap = new Map(); // tituloNormalizado -> { id, tipo }
const overviewMap = new Map(); // sinopsisNormalizada(60 chars) -> { id, tipo }
let titulosOrdenados = [];
let overviewsOrdenados = [];
let mapDirty = true;
let ultimoClick = { id: null, tipo: "movie", titulo: "", ts: 0 };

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
    mapDirty = true;
  }
}

function guardarOverview(overview, id, tipo) {
  const n = normalizar(overview);
  if (!n || n.length < 35) return;
  const key = n.slice(0, 60);
  if (!overviewMap.has(key)) {
    overviewMap.set(key, { id: Number(id), tipo: tipo || "movie" });
    mapDirty = true;
  }
}

function registrarObjeto(obj, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 6) return;

  if (Array.isArray(obj)) {
    for (const item of obj) registrarObjeto(item, depth + 1);
    return;
  }

  const titulo =
    obj.title || obj.name || obj.titulo || obj.original_title || obj.original_name;
  const overview =
    obj.overview || obj.sinopsis || obj.descripcion || obj.description;

  let id = null;
  if (obj.tmdb_id != null && /^\d+$/.test(String(obj.tmdb_id))) {
    const n = Number(obj.tmdb_id);
    if (n > 0 && n < 3000000) id = n;
  } else if (obj.tmdbId != null && /^\d+$/.test(String(obj.tmdbId))) {
    const n = Number(obj.tmdbId);
    if (n > 0 && n < 3000000) id = n;
  } else if (obj.id != null && /^\d+$/.test(String(obj.id))) {
    const n = Number(obj.id);
    const tienePintaMedia =
      obj.poster_path ||
      obj.backdrop_path ||
      obj.overview ||
      obj.media_type ||
      obj.vote_average ||
      obj.release_date ||
      obj.first_air_date ||
      titulo;
    if (n > 0 && n < 3000000 && tienePintaMedia) id = n;
  }

  if (id && titulo) {
    let tipo = "movie";
    const mt = String(obj.media_type || obj.tipo || "").toLowerCase();
    if (mt === "tv" || mt === "series" || mt === "serie") {
      tipo = "tv";
    } else if (obj.first_air_date || (obj.name && !obj.title)) {
      tipo = "tv";
    }
    guardarTitulo(titulo, id, tipo);
    if (obj.original_title) guardarTitulo(obj.original_title, id, tipo);
    if (obj.original_name) guardarTitulo(obj.original_name, id, tipo);
    if (overview) guardarOverview(overview, id, tipo);
  }

  for (const key in obj) {
    try {
      if (obj[key] && typeof obj[key] === "object") {
        registrarObjeto(obj[key], depth + 1);
      }
    } catch (_) {}
  }
}

function rebuildSorted() {
  titulosOrdenados = Array.from(catalogoMap.entries())
    .filter(([k]) => k.length >= 3)
    .sort((a, b) => b[0].length - a[0].length);

  overviewsOrdenados = Array.from(overviewMap.entries()).sort(
    (a, b) => b[0].length - a[0].length
  );
}

// Interceptar fetch para registrar todo lo que devuelva TMDB / Supabase
const fetchOriginal = window.fetch.bind(window);
window.fetch = async (...args) => {
  const res = await fetchOriginal(...args);
  try {
    const clone = res.clone();
    clone
      .json()
      .then((data) => registrarObjeto(data))
      .catch(() => {});
  } catch (_) {}
  return res;
};

// ─────────────────────────────────────────────
// 5. Búsqueda de título/sinopsis en textos
// ─────────────────────────────────────────────
function buscarTituloEnTexto(textoNorm) {
  if (!textoNorm) return null;
  const padded = " " + textoNorm + " ";
  for (const [titulo, info] of titulosOrdenados) {
    if (padded.includes(" " + titulo + " ")) {
      return { ...info, titulo, metodo: "titulo" };
    }
  }
  return null;
}

// Guardar último click usando el texto de la tarjeta pulsada
document.addEventListener(
  "click",
  (e) => {
    if (e.target.closest("#modal-reproductor")) return;
    let el = e.target;
    for (let i = 0; i < 6 && el && el !== document.body; i++, el = el.parentElement) {
      const txt = normalizar(el.innerText || el.textContent || "");
      if (!txt) continue;
      const found = buscarTituloEnTexto(txt);
      if (found) {
        ultimoClick = { ...found, ts: Date.now() };
        return;
      }
    }
  },
  true
);

// ─────────────────────────────────────────────
// 6. Detección de la ficha de detalle
// ─────────────────────────────────────────────
function encontrarPanelDetalle() {
  const all = document.querySelectorAll("div, section, aside, article");
  let mejor = null;

  for (const el of all) {
    if (el.closest("#modal-reproductor")) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 220 || rect.height < 180) continue;

    const txt = normalizar(el.innerText || "");
    if (!txt) continue;

    const tieneMarcador =
      txt.includes("donde ver") ||
      txt.includes("reparto") ||
      txt.includes("marcar como");

    if (!tieneMarcador) continue;

    const area = rect.width * rect.height;
    if (!mejor || area < mejor.area) {
      mejor = { el, area };
    }
  }
  return mejor ? mejor.el : null;
}

function buscarIdEnPanel(panel) {
  if (!panel) return null;
  const panelNorm = normalizar(panel.innerText || "");
  if (!panelNorm) return null;

  // 1. Por sinopsis (solo aparece en la ficha de detalle)
  for (const [ovKey, info] of overviewsOrdenados) {
    if (panelNorm.includes(ovKey)) {
      return { ...info, metodo: "overview" };
    }
  }

  // 2. Por título dentro del panel de detalle
  const byTitle = buscarTituloEnTexto(panelNorm);
  if (byTitle) return byTitle;

  // 3. Por atributos data-*
  const conAttr = panel.querySelector("[data-tmdb],[data-tmdb-id],[data-id]");
  if (conAttr) {
    const raw =
      conAttr.getAttribute("data-tmdb") ||
      conAttr.getAttribute("data-tmdb-id") ||
      conAttr.getAttribute("data-id");
    if (raw && /^\d+$/.test(raw)) {
      const num = Number(raw);
      if (num > 0 && num < 3000000) {
        return { id: num, tipo: "movie", metodo: "data-attr" };
      }
    }
  }

  // 4. Último click reciente
  if (ultimoClick.id && Date.now() - ultimoClick.ts < 10000) {
    return {
      id: ultimoClick.id,
      tipo: ultimoClick.tipo || "movie",
      metodo: "ultimoClick",
    };
  }

  return null;
}

// ─────────────────────────────────────────────
// 7. Inserción del botón en la ficha (o flotante)
// ─────────────────────────────────────────────
let idActual = null;

function crearBotonFlotante() {
  let btn = document.getElementById("btn-flotante-espanol");
  if (btn) return btn;
  btn = document.createElement("button");
  btn.id = "btn-flotante-espanol";
  btn.type = "button";
  btn.innerHTML = "▶ Ver en español";
  btn.onclick = () => {
    if (!idActual) return;
    verEnEspanol(idActual.id, idActual.tipo);
  };
  document.body.appendChild(btn);
  return btn;
}

function actualizarBoton(info, panel) {
  let btnInline = document.getElementById("btn-ver-espanol-inline");
  const btnFlotante = crearBotonFlotante();

  if (!info) {
    if (btnInline) btnInline.remove();
    btnFlotante.classList.remove("visible");
    idActual = null;
    return;
  }

  idActual = { id: info.id, tipo: info.tipo || "movie" };

  if (panel) {
    if (btnInline && panel.contains(btnInline)) {
      btnInline.dataset.tmdb = String(idActual.id);
      btnInline.dataset.tipo = idActual.tipo;
      btnFlotante.classList.remove("visible");
      return;
    }
    if (btnInline) btnInline.remove();

    // Buscar el encabezado "Dónde ver" para insertar justo encima
    let ancla = null;
    const nodos = panel.querySelectorAll("*");
    for (const n of nodos) {
      const t = normalizar(n.textContent || "");
      if (t === "donde ver" || t === "donde ver online") {
        if (!ancla || n.textContent.length < ancla.textContent.length) {
          ancla = n;
        }
      }
    }

    const btn = document.createElement("button");
    btn.id = "btn-ver-espanol-inline";
    btn.type = "button";
    btn.innerHTML = "▶ Ver en español";
    btn.dataset.tmdb = String(idActual.id);
    btn.dataset.tipo = idActual.tipo;
    btn.onclick = (e) => {
      e.stopPropagation();
      if (!idActual) return;
      verEnEspanol(idActual.id, idActual.tipo);
    };

    if (ancla && ancla.parentElement) {
      ancla.parentElement.insertBefore(btn, ancla);
    } else {
      const eliminar = Array.from(panel.querySelectorAll("*")).find(
        (n) => normalizar(n.textContent) === "eliminar"
      );
      if (eliminar && eliminar.parentElement) {
        eliminar.parentElement.insertBefore(btn, eliminar);
      } else {
        panel.appendChild(btn);
      }
    }

    btnFlotante.classList.remove("visible");
    return;
  }

  // Fallback si no se localiza el panel
  if (btnInline) btnInline.remove();
  btnFlotante.classList.add("visible");
}

// ─────────────────────────────────────────────
// 8. Revisión periódica y por cambios en el DOM
// ─────────────────────────────────────────────
let timer = null;
function revisar() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (mapDirty) {
      rebuildSorted();
      mapDirty = false;
    }

    const panel = encontrarPanelDetalle();
    let info = null;
    let metodo = null;

    if (panel) {
      const found = buscarIdEnPanel(panel);
      if (found) {
        info = found;
        metodo = found.metodo || "panel";
      }
    }

    actualizarBoton(info, panel);

    window.__frameDebug = {
      panelEncontrado: !!panel,
      idActual,
      metodo,
      catalogoSize: catalogoMap.size,
      overviewSize: overviewMap.size,
    };
  }, 200);
}

new MutationObserver(revisar).observe(document.documentElement, {
  childList: true,
  subtree: true,
  attributes: true,
});

window.addEventListener("load", revisar);
setInterval(revisar, 700);
