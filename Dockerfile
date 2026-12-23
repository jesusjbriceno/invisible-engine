# syntax=docker/dockerfile:1
# Imagen de Invisible Engine: construye _site/ y lo sirve con nginx sin root en
# el puerto 8080, como recurso propio dentro del proyecto de Universo Invisible.
#
# El contexto es la raíz del repositorio:
#   docker build -t invisible-engine:local .

#### Etapa de construcción ---------------------------------------------------
# Las imágenes base van fijadas por etiqueta y digest del índice multiplataforma
# (consultado en el registro): una etiqueta sola permitiría cambiar la entrada
# de construcción sin que se note.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build

WORKDIR /app

# Manifiestos primero para reutilizar la capa de dependencias.
COPY package.json package-lock.json ./
RUN npm ci

# Solo lo que necesita scripts/construir-web.mjs (incluido servir-visor.mjs).
COPY scripts/construir-web.mjs ./scripts/construir-web.mjs
COPY servir-visor.mjs ./
COPY visor ./visor
COPY pwa ./pwa
COPY LICENSE NOTICE ./
RUN node scripts/construir-web.mjs

#### Etapa de ejecución ------------------------------------------------------
FROM nginxinc/nginx-unprivileged:1.30.6-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03

LABEL org.opencontainers.image.title="Invisible Engine" \
      org.opencontainers.image.description="Visor y Studio de Invisible Engine servidos por nginx sin root"

# Seguridad, igual que en la web de Universo Invisible: la imagen base fija nginx
# 1.30.6, con vulnerabilidades corregidas en 1.30.7. Se retiran además los módulos
# que este sitio no usa y se actualiza el resto de paquetes. Con una base más
# nueva el paso no cambia nada; quien decide si basta es el análisis con Trivy.
USER 0
RUN apk update \
 && apk del nginx-module-geoip nginx-module-image-filter nginx-module-njs nginx-module-xslt \
 && apk add --no-cache "nginx>=1.30.7" \
 && apk upgrade --no-cache
USER 101

# Por defecto sin indexar; se cambia al reiniciar el contenedor, sin recompilar.
ENV SITE_INDEXABLE=false

# Al arrancar solo se sustituyen las variables SITE_*: otra variable del entorno
# llamada, por ejemplo, `uri` no debe reemplazar a la de nginx en la plantilla.
ENV NGINX_ENVSUBST_FILTER=^SITE_

# La plantilla de nginx se procesa al arrancar con las variables de entorno
# (SITE_INDEXABLE y SITE_SOURCE_KEY); /healthz responde `ok <clave>`.
COPY deploy/nginx/default.conf.template /etc/nginx/templates/default.conf.template

COPY --from=build /app/_site/ /usr/share/nginx/html/

# Clave de contenido del despliegue (misma convención que la web de referencia):
# se declara al final para que cambiarla solo reescriba la configuración de la
# imagen y no las capas de contenido. SITE_SOURCE_KEY lo lee la plantilla en
# /healthz; la etiqueta la leen la prueba de humo y el sondeo tras desplegar.
ARG SOURCE_KEY=local
ENV SITE_SOURCE_KEY=$SOURCE_KEY
LABEL dev.invisible-universe.source-key=$SOURCE_KEY

# nginx-unprivileged ya ejecuta como UID 101 en el puerto 8080.
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
