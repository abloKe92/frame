import json
import os
import re
import sys
import unicodedata
from datetime import datetime, timezone
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup


# ============================================================
# CONFIGURATION
# ============================================================

TMDB_API_TOKEN = os.environ.get("TMDB_API_TOKEN", "").strip()

HDFULL_BASE_URL = (
    os.environ.get("HDFULL_BASE_URL")
    or "https://www3.hdfull.one"
).rstrip("/")

HDFULL_USER = os.environ.get("HDFULL_USER", "").strip()
HDFULL_PASS = os.environ.get("HDFULL_PASS", "").strip()

TMDB_ID = os.environ.get("TMDB_ID", "").strip()

OUTPUT = "results.json"
REQUEST_TIMEOUT = 18

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0 Safari/537.36"
    ),
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
}


# ============================================================
# HTTP SESSION
# ============================================================

def create_session() -> requests.Session:
    session = requests.Session()
    session.headers.update(HEADERS)
    return session


# ============================================================
# HELPERS
# ============================================================

def slugify(value: str) -> str:
    value = unicodedata.normalize("NFKD", value or "")

    value = "".join(
        ch for ch in value
        if not unicodedata.combining(ch)
    )

    value = value.lower()
    value = re.sub(r"[^a-z0-9]+", "-", value)

    return value.strip("-")


def page_title(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    title = soup.title

    return (
        title.get_text(" ", strip=True)
        if title
        else ""
    )


def challenge_detected(response: requests.Response) -> bool:
    body = response.text[:200000].lower()

    markers = (
        "cf-chl-",
        "cf-turnstile",
        "challenge-platform",
        "checking your browser",
        "just a moment",
    )

    return (
        response.status_code in (403, 429, 503)
        or any(marker in body for marker in markers)
    )


def authentication_detected(response: requests.Response) -> bool:
    body = response.text[:200000].lower()

    markers = (
        'name="password"',
        "name='password'",
        "/login",
        "iniciar sesión",
        "iniciar sesion",
    )

    return any(marker in body for marker in markers)


# ============================================================
# TMDB
# ============================================================

def tmdb_movie(movie_id: str) -> dict:

    if not TMDB_API_TOKEN:
        raise RuntimeError(
            "Falta configurar TMDB_API_TOKEN en GitHub."
        )

    url = (
        f"https://api.themoviedb.org/3/movie/{movie_id}"
    )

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
        timeout=20,
    )

    response.raise_for_status()

    return response.json()


# ============================================================
# AUTHENTICATION
# ============================================================

def authenticate(session: requests.Session) -> dict:
    """
    Punto de integración para autenticación normal y autorizada.

    No automatiza desafíos anti-bot ni intenta obtener
    tokens de resolución de Cloudflare.

    Si el proveedor ofrece un mecanismo de autenticación
    autorizado, debe implementarse aquí.
    """

    if not HDFULL_USER and not HDFULL_PASS:
        return {
            "configured": False,
            "status": "not_configured",
            "message": "No se han configurado credenciales.",
        }

    if not HDFULL_USER or not HDFULL_PASS:
        return {
            "configured": True,
            "status": "incomplete",
            "message": (
                "Falta el usuario o la contraseña."
            ),
        }

    return {
        "configured": True,
        "status": "pending",
        "message": (
            "Credenciales configuradas, pero no se ha "
            "definido un flujo de autenticación autorizado."
        ),
    }


# ============================================================
# HDFULL HTML PARSER
# ============================================================

def parse_hdfull(
    html: str,
    page_url: str,
) -> tuple[list, int]:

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
            [
                element.get_text(" ", strip=True)
                for element in heading.select("span")
            ]
            if heading
            else []
        )

        labels = [
            label
            for label in labels
            if label
        ]

        # El HTML original utiliza:
        # idioma, servidor, calidad.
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

def search_movie(
    movie: dict,
    session: requests.Session,
) -> dict:

    titles = []

    for value in (
        movie.get("title"),
        movie.get("original_title"),
    ):
        if value and value not in titles:
            titles.append(value)

    attempted = []
    diagnostics = []
    last_status = None

    for title in titles:

        slug = slugify(title)

        if not slug:
            continue

        page_url = (
            f"{HDFULL_BASE_URL}/pelicula/{slug}"
        )

        attempted.append(page_url)

        try:
            response = session.get(
                page_url,
                timeout=REQUEST_TIMEOUT,
                allow_redirects=True,
            )

        except requests.Timeout as exc:

            diagnostics.append({
                "url": page_url,
                "error_type": "timeout",
                "error": str(exc),
            })

            continue

        except requests.ConnectionError as exc:

            diagnostics.append({
                "url": page_url,
                "error_type": "connection_error",
                "error": str(exc),
            })

            continue

        except requests.RequestException as exc:

            diagnostics.append({
                "url": page_url,
                "error_type": "request_error",
                "error": str(exc),
            })

            continue

        last_status = response.status_code

        diagnostic = {
            "requested_url": page_url,
            "final_url": response.url,
            "http_status": response.status_code,
            "page_title": page_title(response.text),
            "content_type": response.headers.get(
                "Content-Type", ""
            ),
            "content_length": len(response.text),
        }

        diagnostics.append(diagnostic)

        # Cloudflare / anti-bot response.
        if challenge_detected(response):

            return {
                "status": "blocked",
                "message": (
                    "La web ha devuelto una comprobación "
                    "o bloqueo de acceso."
                ),
                "results": [],
                "attempted": attempted,
                "diagnostics": diagnostics,
                "http_status": response.status_code,
            }

        if response.status_code == 401:

            return {
                "status": "authentication_required",
                "message": (
                    "HDFull requiere autenticación."
                ),
                "results": [],
                "attempted": attempted,
                "diagnostics": diagnostics,
                "http_status": response.status_code,
            }

        if response.status_code == 403:

            return {
                "status": "forbidden",
                "message": (
                    "HDFull ha rechazado la petición."
                ),
                "results": [],
                "attempted": attempted,
                "diagnostics": diagnostics,
                "http_status": response.status_code,
            }

        if response.status_code == 404:
            continue

        if not response.ok:

            return {
                "status": "http_error",
                "message": (
                    f"HDFull ha devuelto HTTP "
                    f"{response.status_code}."
                ),
                "results": [],
                "attempted": attempted,
                "diagnostics": diagnostics,
                "http_status": response.status_code,
            }

        if authentication_detected(response):

            return {
                "status": "authentication_required",
                "message": (
                    "La página parece requerir una sesión "
                    "autenticada."
                ),
                "results": [],
                "attempted": attempted,
                "diagnostics": diagnostics,
                "http_status": response.status_code,
            }

        results, selector_count = parse_hdfull(
            response.text,
            response.url,
        )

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

    # Connection failures.
    if diagnostics and all(
        item.get("error_type")
        for item in diagnostics
    ):

        return {
            "status": "connection_error",
            "message": (
                "No se ha podido establecer conexión "
                "con HDFull."
            ),
            "results": [],
            "attempted": attempted,
            "diagnostics": diagnostics,
            "http_status": None,
        }

    # All movie pages returned 404.
    if last_status == 404:

        return {
            "status": "not_found",
            "message": (
                "No se ha encontrado la página de la "
                "película en HDFull."
            ),
            "results": [],
            "attempted": attempted,
            "diagnostics": diagnostics,
            "http_status": last_status,
        }

    # Successful HTTP response, but no recognized servers.
    return {
        "status": "no_results",
        "message": (
            "La página respondió correctamente, pero "
            "no se encontraron servidores reconocibles."
        ),
        "results": [],
        "attempted": attempted,
        "diagnostics": diagnostics,
        "http_status": last_status,
    }


# ============================================================
# MAIN
# ============================================================

def main():

    result = {
        "created_at": datetime.now(
            timezone.utc
        ).isoformat(),

        "tmdb_id": TMDB_ID,
        "status": "error",
        "message": "",
        "results": [],
    }

    session = create_session()

    try:

        if not TMDB_ID.isdigit():

            raise ValueError(
                "El identificador de TMDB no es válido."
            )

        # 1. Get movie information from TMDB.
        movie = tmdb_movie(TMDB_ID)

        result["title"] = (
            movie.get("title")
            or movie.get("original_title")
            or ""
        )

        result["year"] = (
            movie.get("release_date") or ""
        )[:4]

        result["imdb_id"] = (
            movie.get("external_ids") or {}
        ).get("imdb_id")

        # 2. Authentication configuration.
        auth = authenticate(session)

        result["authentication"] = auth

        # 3. Search HDFull.
        search_result = search_movie(
            movie,
            session,
        )

        result.update(search_result)

    except requests.HTTPError as exc:

        result["status"] = "error"
        result["message"] = (
            f"Error HTTP consultando TMDB: {exc}"
        )

    except requests.RequestException as exc:

        result["status"] = "error"
        result["message"] = (
            f"Error de conexión: {exc}"
        )

    except Exception as exc:

        result["status"] = "error"
        result["message"] = str(exc)

    finally:

        session.close()

    with open(
        OUTPUT,
        "w",
        encoding="utf-8",
    ) as file:

        json.dump(
            result,
            file,
            ensure_ascii=False,
            indent=2,
        )

    print(
        json.dumps(
            result,
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
