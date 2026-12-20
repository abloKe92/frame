// ⚠️ SUSTITUYE TU_PROJECT_REF POR EL ID REAL DE TU PROYECTO SUPABASE
const API_DISPONIBILIDAD =
  "https://wildptuwwwrvltscrrpq.supabase.co/functions/v1/disponibilidad";

// Inyecta estilos del modal y del botón una sola vez
(function inyectarEstilos() {
  if (document.getElementById("estilos-reproductor")) return;
  const style = document.createElement("style");
  style.id = "estilos-reproductor";
  style.textContent = `
    #modal-reproductor {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.92);
      z-index: 99999;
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
      width: 40px;
      height: 40px;
      font-size: 20px;
      cursor: pointer;
      z-index: 100000;
    }
    .btn-ver-espanol {
      background: #e50914;
      color: #fff;
      border: 0;
      padding: 10px 18px;
      border-radius: 6px;
      font-size: 15px;
      font-weight: bold;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
  `;
  document.head.appendChild(style);
})();

// Abre el modal con el iframe a pantalla completa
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

// Consulta a Supabase y abre el reproductor o muestra el botón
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

// Crea e inserta un botón "Ver en español" dentro de un contenedor
function insertarBotonEspanol(contenedor, tmdbId, tipo = "movie", season = 1, episode = 1) {
  if (!contenedor) return;
  const btn = document.createElement("button");
  btn.className = "btn-ver-espanol";
  btn.textContent = "▶ Ver en español";
  btn.onclick = () => verEnEspanol(tmdbId, tipo, season, episode);
  contenedor.appendChild(btn);
}

// Exponer funciones globales para usarlas desde otros scripts
window.abrirReproductor = abrirReproductor;
window.verEnEspanol = verEnEspanol;
window.insertarBotonEspanol = insertarBotonEspanol;
