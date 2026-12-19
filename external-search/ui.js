
(function () {
  "use strict";

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);

  const supabaseClient = window.supabase.createClient(window.SB.url, window.SB.key);
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function markup({ id, title, year }) {
    const safeId = String(id).replace(/\D/g, "");
    return `
      <section class="ext-search" aria-label="Buscar enlaces externos">
        <div class="ext-search-head"><h3>Ver enlaces</h3></div>
        <p class="ext-search-desc">Busca enlaces externos para esta película.</p>
        <button type="button" class="ext-search-button" data-ext-search="${esc(safeId)}"
          data-ext-title="${esc(title)}" data-ext-year="${esc(year || "")}">
          <span>Buscar enlaces</span>
        </button>
        <p class="ext-search-status" id="ext-status-${esc(safeId)}" aria-live="polite"></p>
        <div class="ext-search-results" id="ext-results-${esc(safeId)}"></div>
        <p class="ext-search-note">Los enlaces encontrados pueden abrir páginas de servidores externos; no necesariamente son archivos de vídeo directos.</p>
      </section>`;
  }

  function showStatus(id, message) {
    const el = document.getElementById(`ext-status-${id}`);
    if (el) el.textContent = message;
  }

  function showResults(id, results) {
    const host = document.getElementById(`ext-results-${id}`);
    if (!host) return;
    host.replaceChildren();

    for (const item of (Array.isArray(results) ? results : [])) {
      if (!item || !item.url) continue;
      const a = document.createElement("a");
      a.className = "ext-search-result";
      a.href = item.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";

      const left = document.createElement("span");
      const title = document.createElement("b");
      title.textContent = item.server || "Servidor externo";
      const detail = document.createElement("small");
      detail.textContent = [item.language, item.quality].filter(Boolean).join(" · ") || "Enlace externo";
      left.append(title, detail);

      const right = document.createElement("span");
      right.className = "ext-open";
      right.textContent = "Abrir ↗";
      a.append(left, right);
      host.append(a);
    }
  }

  async function invoke(body) {
    const { data, error } = await supabaseClient.functions.invoke("external-search", { body });
    if (error) throw new Error(error.message || "No se pudo contactar con el buscador.");
    if (!data) throw new Error("El buscador no devolvió una respuesta.");
    if (data.error) throw new Error(data.error);
    return data;
  }

  async function start(button) {
    const id = button.dataset.extSearch;
    const tmdbId = Number(id);
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) return;

    const results = document.getElementById(`ext-results-${id}`);
    if (results) results.replaceChildren();
    button.disabled = true;
    button.querySelector("span").textContent = "Solicitando búsqueda…";
    showStatus(id, "Preparando la búsqueda…");

    try {
      const started = await invoke({ action: "start", tmdb_id: tmdbId });
      const requestId = started.request_id;
      if (!requestId) throw new Error("No se recibió el identificador de la búsqueda.");

      const startedAt = Date.now();
      let completed = false;

      while (Date.now() - startedAt < 180000) {
        await sleep(5000);
        showStatus(id, "Buscando en los servidores…");
        const state = await invoke({ action: "status", request_id: requestId });

        if (state.status === "completed") {
          showResults(id, state.results || []);
          const count = (state.results || []).length;
          showStatus(id, count
            ? `Búsqueda completada: ${count} enlace(s) encontrado(s).`
            : (state.message || "Búsqueda completada. No se han encontrado enlaces."));
          completed = true;
          break;
        }
        if (state.status === "failed") {
          throw new Error(state.message || "La búsqueda ha fallado.");
        }
        if (state.status === "queued") showStatus(id, "Búsqueda en cola de GitHub Actions…");
        else showStatus(id, "Consultando la web y procesando resultados…");
      }

      if (!completed) showStatus(id, "La búsqueda sigue ejecutándose. Vuelve a pulsar más tarde para consultar de nuevo.");
    } catch (error) {
      showStatus(id, error.message || "No se ha podido completar la búsqueda.");
    } finally {
      button.disabled = false;
      button.querySelector("span").textContent = "Buscar enlaces";
    }
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-ext-search]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    start(button);
  }, true);

  window.FrameExternalSearch = { markup };
})();
