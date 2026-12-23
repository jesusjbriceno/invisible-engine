# Despliegue en Coolify

Studio y el visor se publican como una imagen de nginx que Coolify descarga y sirve. El recurso va en el **mismo proyecto de Coolify que la web de Universo Invisible**, con su propio subdominio.

En esta guía, `engine.example.com` es un ejemplo: sustitúyelo por el subdominio elegido. La dirección real solo se escribe en Coolify, Cloudflare y GitHub; el código no la conoce.

> **Antes de empezar:** la imagen `ghcr.io/jesusjbriceno/invisible-engine` tiene que existir. La publica GitHub Actions la primera vez que esta configuración llega a `main`; hasta entonces, Coolify no tendrá nada que descargar.

## Cómo se publica

Todo despliegue sale de `main`:

1. **En cada PR** (`ci.yml`) se construye la imagen, se prueba, se recorre con un navegador y se analiza con Trivy. No se publica nada.
2. **Al llegar a `main`** (`imagen.yml`) se repiten la construcción, la prueba de humo y el análisis. Si pasan, esa misma imagen se sube a GHCR.
3. **Después** se avisa a Coolify y se espera hasta 5 minutos a que `/healthz` responda la clave de la imagen nueva.

Si falla el paso 3, repite solo ese trabajo desde GitHub: si la imagen ya está en marcha, no se vuelve a desplegar.

Solo publica la ejecución más reciente de `main`: repetir una antigua no devuelve producción a su código. Para eso, consulta [Volver a una versión anterior](#volver-a-una-versión-anterior).

Mientras no configures el entorno `Production`, el paso 3 se omite con un aviso. Si lo dejas a medias, falla e indica qué falta.

| Etiqueta | Uso |
| --- | --- |
| `latest` | La última publicada; es la que sigue Coolify |
| `v<versión>` | La versión de `package.json`; una vez publicada, no cambia. Para publicar cambios con versión propia, súbela antes |
| `sha-<7>` | La de un commit concreto de `main`; tampoco cambia |

## Qué se configura y dónde

| Valor | Dónde | Ejemplo |
| --- | --- | --- |
| Dominio | Coolify → *Domains*, y Cloudflare → *DNS* | `engine.example.com` |
| `ENGINE_IMAGE_TAG` | Coolify → variables del recurso | `latest` |
| `SITE_INDEXABLE` | Coolify → variables del recurso | `false` |
| `SITE_URL` | GitHub → entorno `Production`, **variable** | `https://engine.example.com` |
| `COOLIFY_WEBHOOK_URL` | GitHub → entorno `Production`, **secreto** | ver [`.env.example`](../.env.example) |
| `COOLIFY_API_TOKEN` | GitHub → entorno `Production`, **secreto** | ver [`.env.example`](../.env.example) |

`.env.example` reúne los nombres con datos de ejemplo. Git ignora cualquier otro archivo `.env*`; no guardes valores reales en el repositorio.

## 1. Cloudflare: el subdominio

1. En la zona del dominio, crea un registro para el subdominio (`engine`) que apunte al servidor de Coolify, igual que los de la web: `A` con su IPv4 y, si la tiene, `AAAA` con su IPv6.
2. Usa el mismo modo de proxy que ya tienen los registros de la web. Si está activo, el cifrado debe ser *Full (strict)*.
3. Con el proxy activo, revisa dos ajustes:
   - ***Browser Cache TTL*: *Respect Existing Headers*.** Otro valor puede alargar la caché de `sw.js` y retrasar las actualizaciones de la aplicación instalada.
   - ***Rocket Loader* y la inyección automática de *Web Analytics*: desactivados** para este subdominio. Añaden scripts que la política de seguridad de Studio y del visor bloquea.

## 2. Coolify: el recurso

1. Abre el proyecto de Universo Invisible → **New Resource** → *Public Repository* → la dirección de este repositorio, rama `main`.
2. **Build pack**: *Docker Compose*. **Base directory**: `/`. **Docker Compose location**: `/deploy/coolify/engine.compose.yaml`.
3. **Auto deploy: desactivado.** Despliega el flujo de GitHub, cuando la imagen ya está probada y analizada.
4. Pulsa **Load Compose** si *Domains* no muestra el servicio `engine`: Coolify lo conoce al leer el archivo.
5. **Domains** → servicio `engine`. `SERVICE_URL_ENGINE_8080`, en el Compose, hace que Coolify proponga un dominio propio: sustitúyelo por `https://engine.example.com:8080`. El sufijo `:8080` indica al proxy el puerto del contenedor; la dirección pública sigue siendo la 443.
6. **Variables**: `ENGINE_IMAGE_TAG` = `latest` y `SITE_INDEXABLE` = `false`.
7. El paquete de GHCR nace privado. Mientras lo sea, el servidor necesita la credencial de lectura que ya usa la web (*Registries* → GHCR). Si lo haces público, no hace falta ninguna.

## 3. GitHub: el entorno

En *Settings → Environments*, crea `Production`. En *Deployment branches and tags* elige *Selected branches and tags* y añade `main`: con *Protected branches only* y sin ramas protegidas, podría desplegar cualquiera. Después añade:

- **Variable** `SITE_URL`: la dirección pública, sin barra final.
- **Secreto** `COOLIFY_WEBHOOK_URL`: aparece en *Webhooks*, dentro del recurso de Coolify. Es la de este recurso, no la de la web, y debe empezar por `https://`.
- **Secreto** `COOLIFY_API_TOKEN`: una clave de *Keys & Tokens* con permiso de despliegue.

## 4. Comprobar el despliegue

```bash
curl -s  https://engine.example.com/healthz   # ok <clave>
curl -sI https://engine.example.com/studio/   # 200, Cache-Control: no-cache y X-Robots-Tag: noindex, nofollow
```

`ok <clave>` identifica la imagen que está en marcha: su contenido y la ejecución que la publicó. Después, en un navegador:

- [ ] Studio abre, guarda el borrador y lo recupera al recargar.
- [ ] Tras una primera visita, Studio y el visor abren sin conexión.
- [ ] Studio se puede instalar como aplicación.
- [ ] La consola no muestra errores de la política de seguridad.

## Permitir la indexación

Cambia `SITE_INDEXABLE` a `true` en Coolify y vuelve a desplegar. Solo vale ese texto exacto; con cualquier otro, el sitio sigue enviando `noindex, nofollow`.

## Volver a una versión anterior

1. Pon en `ENGINE_IMAGE_TAG` una etiqueta publicada, por ejemplo `v<versión>` o `sha-<7>`, y vuelve a desplegar.
2. Cuando esté resuelto, devuélvela a `latest`. Si se queda fija, los despliegues siguientes no cambiarán nada.

Coolify detiene el contenedor anterior antes de arrancar el nuevo: cada despliegue interrumpe el servicio unos segundos.

## Cambio de dirección: avisar antes

El navegador guarda los borradores y las aplicaciones instaladas **por dirección**. No pasan de GitHub Pages al subdominio nuevo, ni de un subdominio a otro. Antes de cambiar:

1. En la dirección antigua, pulsa **Guardar proyecto** para descargar el borrador.
2. En la nueva, usa **Abrir** para recuperarlo e instala la aplicación de nuevo.

### Redirigir GitHub Pages

En *Settings → Secrets and variables → Actions → Variables* del repositorio, crea `PAGES_REDIRECT_URL` con la dirección nueva, por ejemplo `https://engine.example.com`, sin ruta. Desde el siguiente despliegue de `main` (o al lanzar a mano el flujo *Web*), GitHub Pages solo redirige. Los borradores que queden en la dirección antigua dejan de estar a mano.

Para volver a publicar allí la web completa, borra la variable y lanza el flujo.

## Problemas frecuentes

| Síntoma | Causa probable |
| --- | --- |
| Coolify no puede descargar la imagen | Aún no se ha publicado, la etiqueta no existe o falta la credencial de GHCR |
| `/healthz` responde una clave antigua | El despliegue no ha llegado, o `ENGINE_IMAGE_TAG` sigue fijada a otra versión |
| Trivy falla en `main` o en una PR | Hay una vulnerabilidad con corrección: actualiza la imagen base en `Dockerfile`; Dependabot lo propone cada semana |
| Error 502 o 504 | El dominio de Coolify no lleva `:8080`, o el contenedor no está sano |
| Bucle de redirecciones | Cloudflare está en modo *Flexible*; usa *Full (strict)* |
| La aplicación instalada no se actualiza | Cierra todas sus pestañas y ventanas; revisa *Browser Cache TTL* en Cloudflare |
