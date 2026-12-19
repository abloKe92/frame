
import JSZip from "npm:jszip@3.10.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const owner = Deno.env.get("GITHUB_OWNER") || "abloKe92";
const repo = Deno.env.get("GITHUB_REPO") || "frame";
const workflow = Deno.env.get("GITHUB_WORKFLOW") || "external-search.yml";
const ref = Deno.env.get("GITHUB_REF") || "main";
const token = Deno.env.get("GITHUB_TOKEN") || "";

function githubHeaders() {
  return {
    "Authorization": `Bearer ${token}`,
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };
}

async function github(url: string, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init,
    headers: { ...githubHeaders(), ...(init.headers || {}) },
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`GitHub API (${response.status}): ${detail.slice(0, 500)}`);
  }
  return response;
}

async function startSearch(tmdbId: number) {
  const requestId = crypto.randomUUID();
  const url = `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflow}/dispatches`;
  await github(url, {
    method: "POST",
    body: JSON.stringify({
      ref,
      inputs: { request_id: requestId, tmdb_id: String(tmdbId) },
    }),
  });
  return { status: "queued", request_id: requestId };
}

async function getStatus(requestId: string) {
  const base = `https://api.github.com/repos/${owner}/${repo}`;
  const runsResponse = await github(
    `${base}/actions/workflows/${workflow}/runs?event=workflow_dispatch&per_page=50`,
  );
  const runsData = await runsResponse.json();
  const expectedTitle = `External search ${requestId}`;
  const run = (runsData.workflow_runs || []).find(
    (item: any) => item.display_title === expectedTitle || item.name === expectedTitle,
  );

  if (!run) return { status: "queued", message: "Esperando a que GitHub inicie la búsqueda." };
  if (run.status !== "completed") {
    return { status: run.status === "queued" ? "queued" : "running" };
  }
  if (run.conclusion !== "success") {
    return { status: "failed", message: `GitHub Actions terminó con estado: ${run.conclusion || "desconocido"}.` };
  }

  const artifactsResponse = await github(`${base}/actions/runs/${run.id}/artifacts`);
  const artifactsData = await artifactsResponse.json();
  const artifact = (artifactsData.artifacts || []).find(
    (item: any) => item.name === `external-search-${requestId}` && !item.expired,
  );
  if (!artifact) {
    return { status: "running", message: "La búsqueda terminó; esperando el archivo de resultados." };
  }

  const archiveResponse = await github(`${base}/actions/artifacts/${artifact.id}/zip`, {
    headers: { "Accept": "application/vnd.github+json" },
  });
  const archive = new Uint8Array(await archiveResponse.arrayBuffer());
  const zip = await JSZip.loadAsync(archive);
  const resultFile = zip.file("results.json") || zip.file(/results\.json$/)[0];
  if (!resultFile) return { status: "failed", message: "No se encontró results.json en el artefacto." };

  const result = JSON.parse(await resultFile.async("string"));
  return {
    status: "completed",
    provider_status: result.status,
    message: result.message || "",
    title: result.title || "",
    year: result.year || "",
    results: result.results || [],
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!token) return json({ error: "Falta configurar GITHUB_TOKEN en los secretos de Supabase." }, 500);

  // La función solo acepta llamadas de usuarios autenticados de Frame.
  // La firma del JWT ya la valida el gateway de Supabase (verify_jwt=true).
  const bearer = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  try {
    const payloadPart = bearer.split(".")[1];
    if (!payloadPart) return json({ error: "Inicia sesión para buscar enlaces." }, 401);
    const normalized = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(normalized));
    if (claims.role !== "authenticated") return json({ error: "Inicia sesión para buscar enlaces." }, 401);
  } catch {
    return json({ error: "No se ha podido validar la sesión." }, 401);
  }

  try {
    const body = await req.json();
    if (body.action === "start") {
      const tmdbId = Number(body.tmdb_id);
      if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) {
        return json({ error: "El TMDB ID no es válido." }, 400);
      }
      return json(await startSearch(tmdbId));
    }
    if (body.action === "status") {
      const requestId = String(body.request_id || "");
      if (!/^[0-9a-f-]{36}$/i.test(requestId)) {
        return json({ error: "El identificador de búsqueda no es válido." }, 400);
      }
      return json(await getStatus(requestId));
    }
    return json({ error: "Acción no reconocida." }, 400);
  } catch (error) {
    console.error(error);
    return json({ error: error instanceof Error ? error.message : "Error interno." }, 500);
  }
});
