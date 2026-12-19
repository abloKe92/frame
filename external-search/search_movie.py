
import json
import os
import re
import sys
import unicodedata
from datetime import datetime, timezone
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

TMDB_API_TOKEN = os.environ.get("TMDB_API_TOKEN", "").strip()
HDFULL_BASE_URL = (
    os.environ.get("HDFULL_BASE_URL")
    or "https://www3.hdfull.one"
).rstrip("/")
TMDB_ID = os.environ.get("TMDB_ID", "").strip()
OUTPUT = "results.json"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0 Safari/537.36"
    ),
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
}


def slugify(value: str) -> str:
    value = unicodedata.normalize("NFKD", value or "")
    value = "".join(
        ch for ch in value
        if not unicodedata.combining(ch)
    )
    value = value.lower()
    value = re.sub(r"[^a-z0-9]+", "-", value)
    return value.strip("-")


def tmdb_movie(movie_id: str) -> dict:
    if not TMDB_API_TOKEN:
        raise RuntimeError(
            "Falta configurar TMDB_API_TOKEN en GitHub."
        )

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
        timeout=20,
    )

    response.raise_for_status()
    return response.json()


def challenge_detected(response: requests.Response) -> bool:
    body = response.text[:200000].lower()

    markers = (
        "cf-chl-",
        "cf-turnstile",
        "challenge-platform",
        "checking your browser",
    )

    return (
        response.status_code in (403, 429, 503)
        or any(marker in body for marker in markers)
    )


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
            [
                element.get_text(" ", strip=True)
                for element in heading.select("span")
            ]
            if heading
            else []
        )

        labels = [label for label in labels if label]

        server = labels[0] if len(labels) > 0 else "Servidor externo"
        language = labels[1] if len(labels) > 1 else ""
        quality = labels[2] if len(labels) > 2 else ""

        found.append({
            "server": server,
            "language": language,
            "quality": quality,
            "url": full_url,
            "kind": "server_page",
        })

    return found, len(cards)


def search_movie(movie: dict) -> dict:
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

        page_url = f"{HDFULL_BASE_URL}/pelicula/{slug}"
        attempted.append(page_url)

        try:
            response = requests.get(
                page_url,
                headers=HEADERS,
                timeout=18,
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

        page_title = BeautifulSoup(
            response.text,
            "html.parser"
        ).title

        page_title = (
            page_title.get_text(" ", strip=True)
            if page_title
            else ""
        )

        diagnostic = {
            "requested_url": page_url,
            "final_url": response.url,
            "http_status": response.status_code,
            "page_title": page_title,
            "content_type": response.headers.get(
                "Content-Type", ""
            ),
            "content_length": len(response.text),
        }

        diagnostics.append(diagnostic)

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

    # Todas las peticiones fallaron por problemas de conexión.
    if diagnostics and all(
        item.get("error_type")
        for item in diagnostics
    ):
        return {
            "status": "connection_error",
            "message": (
                "No se ha podido establecer conexión "
                "con HDFull. Consulta diagnostics."
            ),
            "results": [],
            "attempted": attempted,
            "diagnostics": diagnostics,
            "http_status": None,
        }

    # Hubo respuestas HTTP, pero todas fueron 404.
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

    # La página respondió correctamente, pero no encontramos servidores.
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


def main():
    result = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "tmdb_id": TMDB_ID,
        "status": "error",
        "message": "",
        "results": [],
    }

    try:
        if not TMDB_ID.isdigit():
            raise ValueError(
                "El identificador de TMDB no es válido."
            )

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

        # Punto de extensión para mecanismos de sesión
        # o autenticación autorizados, si fueran necesarios.
        # No se automatizan ni eluden desafíos anti-bot.

        result.update(search_movie(movie))

    except requests.HTTPError as exc:
        result["status"] = "error"
        result["message"] = (
            f"Error HTTP consultando TMDB o HDFull: {exc}"
        )

    except requests.RequestException as exc:
        result["status"] = "error"
        result["message"] = (
            f"Error de conexión: {exc}"
        )

    except Exception as exc:
        result["status"] = "error"
        result["message"] = str(exc)

    with open(OUTPUT, "w", encoding="utf-8") as file:
        json.dump(
            result,
            file,
            ensure_ascii=False,
            indent=2,
        )

    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
