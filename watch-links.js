// watch-links.js - Inyecta enlaces de streaming en la ficha de la película.
// Usa la librería tmdb-embed-providers desde un CDN (no requiere build).

const PROVIDERS_CDN = 'https://esm.sh/tmdb-embed-providers@0.1.1';

// 1. Detectar el ID de TMDB en la URL.
//    Ajusta estos patrones si tu enrutamiento es distinto (ej: #/pelicula/123).
function getTmdbIdFromUrl() {
  // Patrón para hash routing: #/movie/550
  const hashMatch = window.location.hash.match(/#\/(?:movie|pelicula)\/(\d+)/);
  if (hashMatch) return hashMatch[1];

  // Patrón para history routing: /movie/550
  const pathMatch = window.location.pathname.match(/\/(?:movie|pelicula)\/(\d+)/);
  if (pathMatch) return pathMatch[1];

  return null;
}

// 2. Obtener o crear el contenedor donde se mostrarán los enlaces.
//    Busca un elemento con id="donde-ver". Si no existe, no hace nada.
function getLinksContainer() {
  return document.getElementById('donde-ver');
}

// 3. Generar y renderizar los enlaces.
async function renderWatchLinks(tmdbId) {
  const container = getLinksContainer();
  if (!container) return;

  // Mostrar un mensaje de carga mientras se obtienen los enlaces.
  container.innerHTML = '<p style="color: #aaa;">Buscando enlaces de reproducción…</p>';

  try {
    // Importar la librería dinámicamente desde el CDN.
    const { buildMovieSources } = await import(PROVIDERS_CDN);

    // buildMovieSources devuelve un array de URLs de iframe listas para usar.
    const sources = buildMovieSources(Number(tmdbId));

    if (!sources || sources.length === 0) {
      container.innerHTML = '<p style="color: #aaa;">No se encontraron enlaces para esta película.</p>';
      return;
    }

    // Construir la lista de enlaces.
    const list = document.createElement('div');
    list.style.cssText = 'display: flex; flex-direction: column; gap: 8px;';

    sources.forEach((url, index) => {
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = `Opción ${index + 1}`;
      link.style.cssText = `
        display: inline-block;
        padding: 8px 16px;
        background: #e50914;
        color: #fff;
        border-radius: 4px;
        text-decoration: none;
        font-weight: bold;
        text-align: center;
        width: fit-content;
      `;
      list.appendChild(link);
    });

    // Reemplazar el contenido del contenedor con los enlaces generados.
    container.innerHTML = '<p style="color: #ccc; margin-bottom: 8px;"><strong>Disponible en:</strong></p>';
    container.appendChild(list);
  } catch (error) {
    console.error('Error al cargar los enlaces:', error);
    container.innerHTML = '<p style="color: #aaa;">Error al cargar los enlaces. Inténtalo de nuevo más tarde.</p>';
  }
}

// 4. Comprobar la URL y renderizar si estamos en una ficha.
function checkUrlAndRender() {
  const tmdbId = getTmdbIdFromUrl();
  if (tmdbId) {
    renderWatchLinks(tmdbId);
  }
}

// 5. Escuchar los eventos de navegación de la SPA/PWA.
window.addEventListener('hashchange', checkUrlAndRender);
window.addEventListener('popstate', checkUrlAndRender);

// 6. Ejecutar una vez al cargar la página, por si ya estamos en una ficha.
checkUrlAndRender();
