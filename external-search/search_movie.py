import json
import os
import re
import unicodedata
from datetime import datetime, timezone
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup


# ============================================================
# CONFIGURATION
# ============================================================

TMDB_API_TOKEN = os.environ.get("TMDB_API_TOKEN", "").strip()
HDFULL_BASE_URL = (
    os.environ.get("HDFULL_BASE_URL") or "https://www3.hdfull.one"
).rstrip("/")
HDFULL_USER = os.environ.get("HDFULL_USER", "").strip()
HDFULL_PASS = os.environ.get("HDFULL_PASS", "").strip()
TMDB_ID = os.environ.get("TMDB_ID", "").strip()

OUTPUT = os.environ.get("OUTPUT_FILE", "results.json")
REQUEST_TIMEOUT = 20

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0 Safari/537.36"
    ),
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
}


# ============================================================
# HTTP
# ============================================================

def create_session() -> requests.Session:
    """Create a normal HTTP session. No challenge-solving is attempted."""
    session = requests.Session()
    session.headers.update(HEADERS)
    return session


# ============================================================
# HELPERS
# ============================================================

def slugify(value: str) -> str:
    value = unicodedata.normalize("NFKD", value or "")
    value = "".join(ch for ch in value if not unicodedata.combining(ch))
    value = value.lower()
    value = re.sub(r"[^a-z0-9]+", "-", value)
    return value.strip("-")


def page_title(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    title = soup.title
    return title.get_text(" ", strip=True) if title else ""


def challenge_detected(response: requests.Response) -> bool:
    """Identify a challenge/block page for diagnostics; do not solve it."""
    body = response.text[:200_000].lower()
    markers = (
        "cf-chl-",
        "cf-turnstile",
        "challenge-platform",
        "checking your browser",
        "just a moment",
        "attention required! | cloudflare",
        "cloudflare ray id",
    )
    return response.status_code in (403, 429, 503) and (
        any(marker in body for marker in markers)
        or "cloudflare" in response.headers.get("Server", "").lower()
    ) or any(marker in body for marker in markers)


def authentication_detected(response: requests.Response) -> bool:
    """Avoid false positives from ordinary navigation links to /login."""
    final_path = urlparse(str(response.url)).path.lower()
    if final_path.rstrip("/").endswith("/login"):
        return True

    soup = BeautifulSoup(response.text[:200_000], "html.parser")
    return soup.select_one('form input[type="password"], form input[name*="pass"]') is not None


def error_result(status: str, message: str, attempted: list,
                 diagnostics: list, http_status=None) -> dict:
    return {
        "status": status,
        "message": message,
        "results": [],
        "attempted": attempted,
        "diagnostics": diagnostics,
        "http_status": http_status,
    }


# ============================================================
# TMDB
# ============================================================

def tmdb_movie(movie_id: str) -> dict:
    if not TMDB_API_TOKEN:
        raise RuntimeError("Falta configurar TMDB_API_TOKEN en GitHub Actions.")

    url = f"https://api.themoviedb.org/3/movie/{movie_id}"
    response = requests.get(
        url,
        headers={
            "Authorization": f"Bearer {TMDB_API_TOKEN}",
            **HEADERS,
        },
        params={
            "append_to_response": "external_ids",
            "language": "es-ES",
        },
        timeout=REQUEST_TIMEOUT,
    )
    response.raise_for_status()
    return response.json()


# ============================================================
# AUTHENTICATION STATUS
# ============================================================

def authentication_status() -> dict:
    """
    Reports whether credentials were supplied.

    Credentials are deliberately not submitted because an approved HDFull
    login endpoint/flow has not been established. Configured secrets do not
    by themselves mean that the HTTP session is authenticated.
    """
    if not HDFULL_USER and not HDFULL_PASS:
        return {
            "configured": False,
            "authenticated": False,
            "status": "not_configured",
            "message": "No se han configurado credenciales de HDFull.",
        }

    if not HDFULL_USER or not HDFULL_PASS:
        return {
            "configured": True,
            "authenticated": False,
            "status": "incomplete",
            "message": "Falta el usuario o la contraseña de HDFull.",
        }

    return {
        "configured": True,
        "authenticated": False,
        "status": "pending",
        "message": (
            "Credenciales disponibles como secrets, pero no se ha "
            "configurado un flujo de inicio de sesión autorizado."
        ),
    }


# ============================================================
# HDFULL HTML PARSER
# ============================================================

def parse_hdfull(html: str, page_url: str) -> tuple[list, int]:
    soup = BeautifulSoup(html, "html.parser")
    found = []
    seen = set()
    cards = soup.select("div.embed-selector")

    for card in cards:
        link = card.select_one('a[href*="/ext/"]')
        if not link:
            continue

        href = (link.get("href") or "").strip()
        if not href:
            continue

        full_url = urljoin(page_url, href)
        if full_url in seen:
            continue
        seen.add(full_url)

        heading = card.select_one("h5")
        labels = (
            [el.get_text(" ", strip=True) for el in heading.select("span")]
            if heading else []
        )
        labels = [label for label in labels if label]

        # The source HTML order is: language, server, quality.
        language = labels[0] if len(labels) > 0 else ""
        server = labels[1] if len(labels) > 1 else "Servidor externo"
        quality = labels[2] if len(labels) > 2 else ""

        found.append({
            "server": server,
            "language": language,
            "quality": quality,
            "url": full_url,
            "kind": "server_page",
        })

    return found, len(cards)


# ============================================================
# HDFULL SEARCH
# ============================================================

def search_movie(movie: dict, session: requests.Session) -> dict:
    titles = []
    for value in (movie.get("title"), movie.get("original_title")):
        if value and value not in titles:
            titles.append(value)

    attempted = []
    diagnostics = []
    last_status = None
    had_connection_error = False

    for title in titles:
        slug = slugify(title)
        if not slug:
            continue

        page_url = f"{HDFULL_BASE_URL}/pelicula/{slug}"
        attempted.append(page_url)

        try:
            response = session.get(
                page_url,
                timeout=REQUEST_TIMEOUT,
                allow_redirects=True,
            )
        except requests.RequestException as exc:
            had_connection_error = True
            diagnostics.append({
                "requested_url": page_url,
                "error_type": type(exc).__name__,
                "error": str(exc),
            })
            continue

        last_status = response.status_code
        diagnostic = {
            "requested_url": page_url,
            "final_url": str(response.url),
            "http_status": response.status_code,
            "page_title": page_title(response.text),
            "content_type": response.headers.get("Content-Type", ""),
            "content_length": len(response.content),
        }
        diagnostics.append(diagnostic)

        if challenge_detected(response):
            return error_result(
                "blocked",
                "HDFull/Cloudflare ha bloqueado la petición o exige una comprobación.",
                attempted, diagnostics, response.status_code,
            )

        if response.status_code == 401:
            return error_result(
                "authentication_required",
                "HDFull requiere autenticación.",
                attempted, diagnostics, response.status_code,
            )

        if response.status_code == 403:
            return error_result(
                "forbidden",
                "HDFull ha rechazado la petición (HTTP 403).",
                attempted, diagnostics, response.status_code,
            )

        if response.status_code == 404:
            continue

        if not response.ok:
            return error_result(
                "http_error",
                f"HDFull ha devuelto HTTP {response.status_code}.",
                attempted, diagnostics, response.status_code,
            )

        if authentication_detected(response):
            return error_result(
                "authentication_required",
                "La página redirige al inicio de sesión o muestra un formulario de autenticación.",
                attempted, diagnostics, response.status_code,
            )

        results, selector_count = parse_hdfull(response.text, str(response.url))
        diagnostic["embed_selector_count"] = selector_count

        if results:
            return {
                "status": "ok",
                "message": "",
                "results": results,
                "attempted": attempted,
                "diagnostics": diagnostics,
                "http_status": response.status_code,
            }

    if had_connection_error and not any(
        item.get("http_status") for item in diagnostics
    ):
        return error_result(
            "connection_error",
            "No se ha podido establecer conexión con HDFull.",
            attempted, diagnostics,
        )

    if last_status == 404:
        return error_result(
            "not_found",
            "No se ha encontrado la página de la película en HDFull.",
            attempted, diagnostics, last_status,
        )

    return error_result(
        "no_results",
        "La página respondió, pero no se encontraron servidores reconocibles.",
        attempted, diagnostics, last_status,
    )


# ============================================================
# MAIN
# ============================================================

def main() -> None:
    result = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "tmdb_id": TMDB_ID,
        "status": "error",
        "message": "",
        "results": [],
    }

    try:
        if not TMDB_ID.isdigit():
            raise ValueError("El identificador de TMDB no es válido.")

        movie = tmdb_movie(TMDB_ID)
        result["title"] = movie.get("title") or movie.get("original_title") or ""
        result["year"] = (movie.get("release_date") or "")[:4]
        result["imdb_id"] = (movie.get("external_ids") or {}).get("imdb_id")
        result["authentication"] = authentication_status()

        with create_session() as session:
            search_result = search_movie(movie, session)

        result.update(search_result)

    except requests.HTTPError as exc:
        result["status"] = "error"
        result["message"] = f"Error HTTP consultando TMDB: {exc}"
    except requests.RequestException as exc:
        result["status"] = "error"
        result["message"] = f"Error de conexión consultando TMDB: {exc}"
    except Exception as exc:
        result["status"] = "error"
        result["message"] = f"{type(exc).__name__}: {exc}"

    output_dir = os.path.dirname(os.path.abspath(OUTPUT))
    os.makedirs(output_dir, exist_ok=True)
    with open(OUTPUT, "w", encoding="utf-8") as file:
        json.dump(result, file, ensure_ascii=False, indent=2)

    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
