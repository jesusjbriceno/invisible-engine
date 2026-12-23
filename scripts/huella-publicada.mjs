#!/usr/bin/env node
// Escribe la huella (sha256:…) de una etiqueta de la imagen en GHCR, o nada si no
// está publicada. Cualquier otra respuesta es un error: ante la duda, no se publica.
//
//   GITHUB_REPOSITORY=… GITHUB_ACTOR=… GITHUB_TOKEN=… node scripts/huella-publicada.mjs latest
//
// Se pregunta a la API porque el texto de `docker manifest inspect` depende del registro.
const { REGISTRO = "https://ghcr.io", GITHUB_REPOSITORY = "", GITHUB_ACTOR, GITHUB_TOKEN } = process.env;
const TIPOS = ["application/vnd.oci.image.index.v1+json", "application/vnd.oci.image.manifest.v1+json",
  "application/vnd.docker.distribution.manifest.list.v2+json", "application/vnd.docker.distribution.manifest.v2+json"];

async function pedir(ruta, headers) {
  const respuesta = await fetch(REGISTRO + ruta, { headers, signal: AbortSignal.timeout(30_000) });
  return { estado: respuesta.status, huella: respuesta.headers.get("docker-content-digest"), texto: await respuesta.text() };
}

try {
  const etiqueta = process.argv[2];
  const repositorio = GITHUB_REPOSITORY.toLowerCase();
  if (!etiqueta || !repositorio) throw new Error("faltan la etiqueta o GITHUB_REPOSITORY");
  const pase = await pedir(`/token?service=ghcr.io&scope=repository:${repositorio}:pull`,
    { Authorization: "Basic " + Buffer.from(`${GITHUB_ACTOR}:${GITHUB_TOKEN}`).toString("base64") });
  const token = pase.estado === 200 && JSON.parse(pase.texto).token;
  if (!token) throw new Error(`GHCR no ha dado acceso de lectura (HTTP ${pase.estado})`);
  const { estado, huella, texto } = await pedir(`/v2/${repositorio}/manifests/${etiqueta}`,
    { Authorization: "Bearer " + token, Accept: TIPOS.join(", ") });
  if (estado === 200 && huella) console.log(huella);
  else if (!(estado === 404 && texto.includes("MANIFEST_UNKNOWN"))) throw new Error(`respuesta inesperada (HTTP ${estado})`);
} catch (error) {
  console.error(`::error::No se ha podido consultar ${process.argv[2]} en GHCR: ${error.cause?.code ?? error.message}`);
  process.exitCode = 1;
}
