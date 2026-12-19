
# Frame · Ver enlaces (primera versión: películas)

Esta carpeta añade una búsqueda externa **solo para películas** dentro de `Dónde ver`.
La biblioteca, la búsqueda TMDB existente, las series, los episodios y `sw.js` no se modifican.

## Cómo funciona

1. El usuario pulsa **Buscar enlaces** en la ficha de una película.
2. `external-search/ui.js` llama a la Edge Function `external-search` usando la sesión de Supabase que ya utiliza Frame.
3. La Edge Function solicita a GitHub Actions que ejecute `.github/workflows/external-search.yml`.
4. GitHub Actions consulta los metadatos de la película en TMDB y prueba la página de la película en HDFull.
5. El workflow publica `results.json` como artefacto de GitHub Actions con retención de **1 día**.
6. La Edge Function recupera ese artefacto y devuelve el resultado a Frame.

**Los enlaces no se guardan en tablas ni en Storage de Supabase.** El artefacto temporal de GitHub Actions es el mecanismo de intercambio y caduca al cabo de un día.

## Contenido añadido

- `external-search/ui.js`: botón y presentación de resultados en Frame.
- `external-search/search_movie.py`: búsqueda de películas en HDFull y extracción de enlaces `/ext/`.
- `supabase/functions/external-search/index.ts`: intermediario seguro entre Frame y GitHub Actions.
- `.github/workflows/external-search.yml`: workflow que ejecuta la búsqueda.

## Configuración necesaria (una sola vez)

### 1. Subir los cambios a GitHub

Descomprime el ZIP. Entra en la carpeta `frame-main/` y copia **su contenido** a la raíz del repositorio `abloKe92/frame` (no crees una subcarpeta `frame-main` dentro del repositorio), conservando las rutas. Los ficheros nuevos son:

- `.github/workflows/external-search.yml`
- `external-search/`
- `supabase/config.toml`
- `supabase/functions/external-search/index.ts`

Los cambios de `index.html` son pequeños: carga `external-search/ui.js`, añade el botón en la ficha de película y sus estilos.

### 2. Añadir el token de TMDB a GitHub Actions

En GitHub:

`Settings → Secrets and variables → Actions → New repository secret`

Crea este secreto:

- Nombre: `TMDB_API_TOKEN`
- Valor: tu **TMDB API Read Access Token** (Bearer token).

No lo pongas en `config.js`, en `index.html` ni en ningún fichero del repositorio.

Opcionalmente, puedes crear una variable de repositorio llamada `HDFULL_BASE_URL` con el dominio base de HDFull. Si no la creas, el script utiliza `https://www3.hdfull.one`.

### 3. Crear un token de GitHub para el intermediario

Crea un **Fine-grained personal access token** en GitHub:

- Resource owner: tu cuenta.
- Repository access: `Only select repositories` → `frame`.
- Repository permissions:
  - `Actions`: **Read and write**.

El token permite iniciar el workflow y consultar sus ejecuciones/artefactos. No se debe poner en Frame ni en `config.js`.

### 4. Guardar el token en los secretos de Supabase

En el Dashboard del proyecto de Supabase:

`Project Settings → Edge Functions → Secrets`

Añade:

- `GITHUB_TOKEN`: el token de GitHub creado en el paso anterior.

El código ya tiene estos valores por defecto, por lo que no hace falta añadirlos salvo que cambies el repositorio o la rama:

- `GITHUB_OWNER=abloKe92`
- `GITHUB_REPO=frame`
- `GITHUB_WORKFLOW=external-search.yml`
- `GITHUB_REF=main`

### 5. Desplegar la Edge Function

Desde la raíz del repositorio, con Supabase CLI instalado y autenticado:

```bash
supabase functions deploy external-search --project-ref wildptuwwwrvltscrrpq
```

La función tiene `verify_jwt = true` y comprueba que la llamada corresponde a un usuario autenticado de Frame.

### 6. Probarlo

1. Abre Frame con una sesión iniciada.
2. Abre la ficha completa de una película.
3. Baja hasta **Dónde ver**.
4. Pulsa **Buscar enlaces**.
5. En GitHub, abre `Actions → External movie search` para ver la ejecución.
6. Frame consultará el estado y mostrará los enlaces cuando el workflow termine.

## Qué hace y qué no hace esta primera versión

- Solo busca películas; las series quedan fuera de esta entrega.
- Obtiene el título y el año desde TMDB usando el TMDB ID de Frame.
- Prueba los slugs del título localizado y del título original en HDFull.
- Extrae enlaces que aparezcan dentro de `div.embed-selector` y cuyo `href` contenga `/ext/`.
- Muestra servidor, idioma, calidad y enlace.
- No persiste resultados en Supabase.
- No automatiza ni elude desafíos anti-bot. Si HDFull devuelve una comprobación o bloqueo, Frame mostrará que no se pudo consultar.
- Los enlaces `/ext/` son normalmente páginas intermedias de servidor, **no necesariamente enlaces directos `.mp4` o `.m3u8`**.
- La estructura HTML de HDFull puede cambiar. Si cambian `div.embed-selector` o los `span` del `h5`, habrá que adaptar el parser.

## Diagnóstico rápido

- **`Falta configurar GITHUB_TOKEN`**: falta el secreto en Supabase.
- **`Resource not accessible by integration` / `Bad credentials`**: revisa el Fine-grained token y que tenga `Actions: Read and write` sobre `abloKe92/frame`.
- **No aparece ninguna ejecución en Actions**: revisa `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_WORKFLOW` y `GITHUB_REF`.
- **Falta `TMDB_API_TOKEN`**: crea el secreto de GitHub Actions del paso 2.
- **La búsqueda termina sin enlaces**: puede que el slug no coincida con el de HDFull o que haya cambiado su HTML.
- **Bloqueo de acceso**: esta versión no intenta sortearlo; devuelve un estado de bloqueo.

## Retirar la funcionalidad

Para desactivar la integración de Frame, elimina la carga de `external-search/ui.js`, las llamadas a `window.FrameExternalSearch` en `htmlPlat` y los estilos `.ext-search` de `index.html`. Después puedes borrar `external-search/`, `.github/workflows/external-search.yml` y `supabase/functions/external-search/`.
