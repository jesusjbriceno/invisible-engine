//! Resolución de archivos del visor y cabeceras HTTP, replicando servir-visor.mjs.

use std::fs;
use std::path::{Component, Path, PathBuf};

use base64::Engine as _;
use sha2::{Digest, Sha256};
use tauri::http::response::Builder as Constructor;
use tauri::http::{Response, StatusCode};

const TIPOS: &[(&str, &str)] = &[
    ("html", "text/html"),
    ("js", "text/javascript"),
    ("css", "text/css"),
    ("json", "application/json"),
    ("svg", "image/svg+xml"),
    ("jpg", "image/jpeg"),
    ("jpeg", "image/jpeg"),
    ("png", "image/png"),
    ("webp", "image/webp"),
];

pub fn tipo_contenido(extension: &str) -> Option<&'static str> {
    TIPOS
        .iter()
        .find(|(ext, _)| *ext == extension)
        .map(|(_, tipo)| *tipo)
}

fn es_binario(tipo: &str) -> bool {
    matches!(tipo, "image/jpeg" | "image/png" | "image/webp")
}

pub fn construir_csp(hashes: &[String]) -> String {
    let mut script_src = String::from("'self'");
    for hash in hashes {
        script_src.push(' ');
        script_src.push_str(hash);
    }
    format!(
        "default-src 'none'; script-src {script_src}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
    )
}

fn es_palabra(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_'
}

fn encontrar_ci(bytes: &[u8], desde: usize, aguja: &[u8]) -> Option<usize> {
    if aguja.is_empty() || desde >= bytes.len() {
        return None;
    }
    let mut i = desde;
    while i + aguja.len() <= bytes.len() {
        if bytes[i..i + aguja.len()]
            .iter()
            .zip(aguja)
            .all(|(a, b)| a.to_ascii_lowercase() == *b)
        {
            return Some(i);
        }
        i += 1;
    }
    None
}

fn atributo_src(attrs: &str) -> bool {
    let bytes = attrs.as_bytes();
    let mut i = 0;
    while let Some(pos) = encontrar_ci(bytes, i, b"src") {
        let limite_antes = pos == 0 || !es_palabra(bytes[pos - 1]);
        let mut j = pos + 3;
        while j < bytes.len() && bytes[j].is_ascii_whitespace() {
            j += 1;
        }
        if limite_antes && j < bytes.len() && bytes[j] == b'=' {
            return true;
        }
        i = pos + 3;
    }
    false
}

/// Calcula los hashes CSP de los scripts en línea, igual que servir-visor.mjs:
/// normaliza CRLF y CR a LF y omite scripts con src o con cuerpo vacío.
pub fn hashes_scripts_inline(html: &str) -> Vec<String> {
    let normalizado = html.replace("\r\n", "\n").replace('\r', "\n");
    let bytes = normalizado.as_bytes();
    let mut hashes = Vec::new();
    let mut i = 0;

    while let Some(pos) = encontrar_ci(bytes, i, b"<script") {
        let despues = pos + 7;
        if despues < bytes.len() && es_palabra(bytes[despues]) {
            i = despues;
            continue;
        }
        let Some(gt_rel) = bytes[despues..].iter().position(|&b| b == b'>') else {
            break;
        };
        let gt = despues + gt_rel;
        let attrs = &normalizado[despues..gt];
        let inicio_cuerpo = gt + 1;

        let mut cierre = None;
        let mut j = inicio_cuerpo;
        while let Some(p) = encontrar_ci(bytes, j, b"</script") {
            let mut k = p + 8;
            while k < bytes.len() && bytes[k].is_ascii_whitespace() {
                k += 1;
            }
            if k < bytes.len() && bytes[k] == b'>' {
                cierre = Some((p, k));
                break;
            }
            j = p + 8;
        }
        let Some((fin_cuerpo, fin_etiqueta)) = cierre else {
            break;
        };
        let cuerpo = &normalizado[inicio_cuerpo..fin_cuerpo];
        if !atributo_src(attrs) && !cuerpo.is_empty() {
            let digest = Sha256::digest(cuerpo.as_bytes());
            let hash = base64::engine::general_purpose::STANDARD.encode(&digest[..]);
            hashes.push(format!("'sha256-{hash}'"));
        }
        i = fin_etiqueta + 1;
    }

    hashes
}

fn decodificar_porcentaje(texto: &str) -> Option<String> {
    let bytes = texto.as_bytes();
    let mut salida = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return None;
            }
            let alto = hex(bytes[i + 1])?;
            let bajo = hex(bytes[i + 2])?;
            salida.push(alto * 16 + bajo);
            i += 3;
        } else {
            salida.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(salida).ok()
}

fn hex(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

/// Convierte la ruta URL (ya decodificada) en una ruta relativa dentro del visor.
/// Rechaza segmentos `..`, componentes absolutos y prefijos de unidad.
fn ruta_relativa(decodificada: &str) -> Option<PathBuf> {
    let sin_raiz = decodificada.strip_prefix('/')?;
    let mut salida = PathBuf::new();
    for parte in sin_raiz.split(|c| c == '/' || c == '\\') {
        if parte.is_empty() || parte == "." {
            continue;
        }
        if parte == ".." || parte.contains(':') || parte.contains('\0') {
            return None;
        }
        let mut componentes = Path::new(parte).components();
        match (componentes.next(), componentes.next()) {
            (Some(Component::Normal(_)), None) => salida.push(parte),
            _ => return None,
        }
    }
    if salida.as_os_str().is_empty() {
        return None;
    }
    Some(salida)
}

#[derive(Clone)]
pub struct Visor {
    raiz: PathBuf,
}

struct ArchivoServido {
    datos: Vec<u8>,
    tipo: &'static str,
    csp: String,
}

impl Visor {
    pub fn nuevo(raiz: impl AsRef<Path>) -> std::io::Result<Self> {
        Ok(Self {
            raiz: fs::canonicalize(raiz)?,
        })
    }

    fn abrir(&self, ruta_solicitada: &str) -> Result<ArchivoServido, ()> {
        let cruda = if ruta_solicitada == "/" {
            "/index.html"
        } else {
            ruta_solicitada
        };
        let decodificada = decodificar_porcentaje(cruda).ok_or(())?;
        let relativa = ruta_relativa(&decodificada).ok_or(())?;
        let candidato = self.raiz.join(relativa);
        let real = fs::canonicalize(&candidato).map_err(|_| ())?;
        if !real.starts_with(&self.raiz) {
            return Err(());
        }
        let extension = real.extension().and_then(|e| e.to_str()).ok_or(())?;
        let tipo = tipo_contenido(extension).ok_or(())?;
        let metadatos = fs::metadata(&real).map_err(|_| ())?;
        if !metadatos.is_file() {
            return Err(());
        }
        let datos = fs::read(&real).map_err(|_| ())?;
        let csp = if tipo == "text/html" {
            let html = String::from_utf8_lossy(&datos);
            construir_csp(&hashes_scripts_inline(&html))
        } else {
            construir_csp(&[])
        };
        Ok(ArchivoServido { datos, tipo, csp })
    }

    pub fn responder(&self, ruta_solicitada: &str) -> Response<Vec<u8>> {
        match self.abrir(ruta_solicitada) {
            Ok(archivo) => {
                let content_type = if es_binario(archivo.tipo) {
                    archivo.tipo.to_string()
                } else {
                    format!("{}; charset=utf-8", archivo.tipo)
                };
                let constructor = Response::builder()
                    .status(StatusCode::OK)
                    .header("Content-Type", content_type.as_str())
                    .header("Cache-Control", "no-store");
                con_cabeceras_seguridad(constructor, &archivo.csp)
                    .body(archivo.datos)
                    .unwrap_or_else(|_| respuesta_404())
            }
            Err(()) => respuesta_404(),
        }
    }
}

fn con_cabeceras_seguridad(constructor: Constructor, csp: &str) -> Constructor {
    constructor
        .header("X-Content-Type-Options", "nosniff")
        .header("Referrer-Policy", "no-referrer")
        .header("X-Frame-Options", "DENY")
        .header("Cross-Origin-Opener-Policy", "same-origin")
        .header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        .header("Content-Security-Policy", csp)
}

fn respuesta_404() -> Response<Vec<u8>> {
    let constructor = Response::builder()
        .status(StatusCode::NOT_FOUND)
        .header("Cache-Control", "no-store");
    con_cabeceras_seguridad(constructor, &construir_csp(&[]))
        .body(Vec::new())
        .expect("respuesta 404 válida")
}
