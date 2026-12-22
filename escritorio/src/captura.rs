//! Captura simulada desde Blender: localiza Blender, prepara el comando y lo ejecuta sin shell.

use std::ffi::OsString;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Instant;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResultadoCaptura {
    pub ok: bool,
    pub codigo: i32,
    pub milisegundos: u64,
    pub salida: Vec<String>,
    pub error: Option<String>,
}

impl ResultadoCaptura {
    pub fn a_json(&self) -> String {
        serde_json::json!({
            "ok": self.ok,
            "codigo": self.codigo,
            "milisegundos": self.milisegundos,
            "salida": self.salida,
            "error": self.error,
        })
        .to_string()
    }
}

/// Título por defecto: nombre del archivo sin la extensión .blend (o .blendN).
pub fn titulo_desde_archivo(ruta: &Path) -> Option<String> {
    let nombre = ruta.file_name()?.to_string_lossy();
    Some(quitar_extension_blend(&nombre))
}

fn quitar_extension_blend(nombre: &str) -> String {
    let sin_numero = nombre
        .strip_suffix(|letra: char| letra.is_ascii_digit())
        .unwrap_or(nombre);
    for candidato in [nombre, sin_numero] {
        let corte = candidato.len().saturating_sub(6);
        // `get` evita cortar por la mitad una letra con acento.
        if let (Some(titulo), Some(extension)) = (candidato.get(..corte), candidato.get(corte..)) {
            if extension.eq_ignore_ascii_case(".blend") {
                return titulo.to_string();
            }
        }
    }
    nombre.to_string()
}

fn tiene_extension(ruta: &Path, extension: &str) -> bool {
    ruta.extension()
        .is_some_and(|actual| actual.eq_ignore_ascii_case(extension))
}

pub fn es_json(ruta: &Path) -> bool {
    tiene_extension(ruta, "json")
}

/// En Windows solo se ejecuta un .exe: un .bat o .cmd pasaría por cmd.exe.
pub fn es_ejecutable_directo(ruta: &Path) -> bool {
    !cfg!(windows) || tiene_extension(ruta, "exe")
}

/// Parámetros JSON por defecto de una captura simulada, con el mismo orden que
/// JSON.stringify en scripts/capturar-blender.mjs.
pub fn parametros_simulacion(titulo: &str) -> String {
    let titulo_json = serde_json::to_string(titulo).unwrap_or_else(|_| "\"\"".to_string());
    format!(
        r#"{{"titulo":{titulo_json},"rumbo":0,"distancia":1,"altura":1.6,"radio":0.35,"fov":100,"resolucion":{{"ancho":1280,"alto":720}},"intermedias":false,"max_posiciones":200,"simular":true}}"#
    )
}

/// Argumentos exactos de `construirComando` en scripts/capturar-blender.mjs.
pub fn construir_comando(blend: &Path, script: &Path, json: &str) -> Vec<OsString> {
    vec![
        "--background".into(),
        "--factory-startup".into(),
        "--disable-autoexec".into(),
        "--python-exit-code".into(),
        "1".into(),
        blend.as_os_str().to_os_string(),
        "--python".into(),
        script.as_os_str().to_os_string(),
        "--".into(),
        json.into(),
    ]
}

/// Quita el prefijo de ruta extendida `\\?\` que devuelve canonicalize en Windows.
pub fn sin_prefijo_verlong(ruta: &Path) -> PathBuf {
    let texto = ruta.to_string_lossy();
    if let Some(resto) = texto.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{resto}"));
    }
    if let Some(resto) = texto.strip_prefix(r"\\?\") {
        return PathBuf::from(resto);
    }
    ruta.to_path_buf()
}

fn version_de(ruta: &Path) -> Vec<u64> {
    let texto = ruta.to_string_lossy().to_ascii_lowercase();
    let bytes = texto.as_bytes();
    let mut i = 0;
    while let Some(pos) = encontrar(bytes, i, b"blender") {
        let precedido = pos > 0 && (bytes[pos - 1] == b'/' || bytes[pos - 1] == b'\\');
        if !precedido {
            i = pos + 7;
            continue;
        }
        let mut j = pos + 7;
        while j < bytes.len() && matches!(bytes[j], b'/' | b'\\' | b'.' | b'-' | b' ') {
            j += 1;
        }
        let inicio = j;
        while j < bytes.len() && (bytes[j].is_ascii_digit() || bytes[j] == b'.') {
            j += 1;
        }
        if j > inicio && bytes[inicio].is_ascii_digit() {
            let version = &texto[inicio..j];
            let numeros: Vec<u64> = version
                .split('.')
                .map(|parte| parte.parse::<u64>().unwrap_or(0))
                .collect();
            if !numeros.is_empty() {
                return numeros;
            }
        }
        i = pos + 7;
    }
    vec![0]
}

fn encontrar(bytes: &[u8], desde: usize, aguja: &[u8]) -> Option<usize> {
    if aguja.is_empty() || desde >= bytes.len() {
        return None;
    }
    let mut i = desde;
    while i + aguja.len() <= bytes.len() {
        if &bytes[i..i + aguja.len()] == aguja {
            return Some(i);
        }
        i += 1;
    }
    None
}

/// Ordena candidatos de Blender por versión numérica descendente (5.10 antes que 5.9).
pub fn ordenar_candidatos(mut rutas: Vec<PathBuf>) -> Vec<PathBuf> {
    rutas.sort_by(|a, b| {
        let va = version_de(a);
        let vb = version_de(b);
        vb.cmp(&va).then_with(|| a.cmp(b))
    });
    rutas
}

fn candidatos_instalados() -> Vec<PathBuf> {
    let mut lista = Vec::new();
    #[cfg(windows)]
    {
        for raiz in ["C:/Program Files", "C:/Program Files (x86)"] {
            let directorio = Path::new(raiz).join("Blender Foundation");
            if let Ok(entradas) = fs::read_dir(&directorio) {
                for entrada in entradas.flatten() {
                    let nombre = entrada.file_name();
                    if nombre.to_string_lossy().starts_with("Blender") {
                        lista.push(entrada.path().join("blender.exe"));
                    }
                }
            }
        }
    }
    #[cfg(not(windows))]
    {
        for ruta in ["/usr/bin/blender", "/usr/local/bin/blender", "/snap/bin/blender"] {
            lista.push(PathBuf::from(ruta));
        }
    }
    ordenar_candidatos(lista)
}

pub fn localizar_blender() -> Result<PathBuf, String> {
    if let Some(valor) = std::env::var_os("BLENDER") {
        if !valor.is_empty() {
            let ruta = PathBuf::from(valor);
            if !es_ejecutable_directo(&ruta) {
                return Err(format!(
                    "La variable de entorno BLENDER debe indicar un archivo .exe: {}",
                    ruta.display()
                ));
            }
            if ruta.is_file() {
                return Ok(ruta);
            }
            return Err(format!(
                "El Blender de la variable de entorno BLENDER no existe: {}",
                ruta.display()
            ));
        }
    }
    if let Some(path) = std::env::var_os("PATH") {
        let nombres: &[&str] = if cfg!(windows) {
            &["blender.exe"]
        } else {
            &["blender", "blender.exe"]
        };
        // Solo carpetas absolutas: un tramo vacío buscaría en la carpeta actual.
        for dir in std::env::split_paths(&path).filter(|dir| dir.is_absolute()) {
            for nombre in nombres {
                let ruta = dir.join(nombre);
                if ruta.is_file() {
                    return Ok(ruta);
                }
            }
        }
    }
    for ruta in candidatos_instalados() {
        if ruta.is_file() {
            return Ok(ruta);
        }
    }
    Err("No se encontró Blender: instálalo o indica su ruta con la variable de entorno BLENDER".to_string())
}

/// Líneas del informe de blender/capturar.py. Si falla, también los errores: en una
/// captura correcta solo serían avisos internos de Blender, como un driver bloqueado.
fn es_linea_util(linea: &str, codigo: i32) -> bool {
    let informe = ["Posiciones detectadas:", "Imágenes a capturar:", "Extensión:", "Aviso:"];
    let errores = ["Error", "Traceback"];
    informe.iter().any(|inicio| linea.starts_with(inicio))
        || (codigo != 0 && errores.iter().any(|inicio| linea.starts_with(inicio)))
}

pub fn lineas_utiles(stdout: &str, stderr: &str, codigo: i32) -> Vec<String> {
    let no_vacias = |texto: &str| -> Vec<String> {
        texto
            .lines()
            .map(str::trim)
            .filter(|linea| !linea.is_empty())
            .map(str::to_string)
            .collect()
    };
    let mut salida = no_vacias(stdout);
    let errores = no_vacias(stderr);
    salida.extend(errores.iter().cloned());
    salida.retain(|linea| es_linea_util(linea, codigo));
    if codigo != 0 && salida.is_empty() {
        return errores[errores.len().saturating_sub(5)..].to_vec();
    }
    salida
}

fn absoluta(ruta: &Path) -> PathBuf {
    if ruta.is_absolute() {
        ruta.to_path_buf()
    } else {
        std::env::current_dir()
            .map(|dir| dir.join(ruta))
            .unwrap_or_else(|_| ruta.to_path_buf())
    }
}

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub fn simular(blend: &Path, raiz_recursos: &Path) -> ResultadoCaptura {
    let inicio = Instant::now();
    let fallo = |error: String, salida: Vec<String>| ResultadoCaptura {
        ok: false,
        codigo: 1,
        milisegundos: inicio.elapsed().as_millis() as u64,
        salida,
        error: Some(error),
    };

    let titulo = match titulo_desde_archivo(blend) {
        Some(t) if !t.trim().is_empty() => t,
        _ => return fallo("El valor de --titulo no puede quedar vacío".to_string(), Vec::new()),
    };
    let blend_abs = absoluta(blend);
    if !blend_abs.is_file() {
        return fallo(
            format!("El archivo Blender no existe: {}", blend.display()),
            Vec::new(),
        );
    }
    let script = raiz_recursos.join("blender").join("capturar.py");
    if !script.is_file() {
        return fallo(
            format!("No se encontró el script de captura: {}", script.display()),
            Vec::new(),
        );
    }
    let blender = match localizar_blender() {
        Ok(ruta) => ruta,
        Err(error) => return fallo(error, Vec::new()),
    };

    let json = parametros_simulacion(&titulo);
    let blend_para_blender = sin_prefijo_verlong(&blend_abs);
    let script_para_blender = sin_prefijo_verlong(&script);
    let argumentos = construir_comando(&blend_para_blender, &script_para_blender, &json);

    let mut comando = Command::new(&blender);
    comando
        .args(&argumentos)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        comando.creation_flags(CREATE_NO_WINDOW);
    }

    let mut hijo = match comando.spawn() {
        Ok(hijo) => hijo,
        Err(error) => {
            return fallo(
                format!("Error: no se pudo ejecutar Blender: {error}"),
                Vec::new(),
            )
        }
    };
    let stdout = hijo.stdout.take();
    let stderr = hijo.stderr.take();
    let hilo_salida = std::thread::spawn(move || {
        let mut datos = Vec::new();
        if let Some(mut salida) = stdout {
            let _ = salida.read_to_end(&mut datos);
        }
        datos
    });
    let hilo_error = std::thread::spawn(move || {
        let mut datos = Vec::new();
        if let Some(mut error) = stderr {
            let _ = error.read_to_end(&mut datos);
        }
        datos
    });

    let estado = match hijo.wait() {
        Ok(estado) => estado,
        Err(error) => {
            let _ = hilo_salida.join();
            let _ = hilo_error.join();
            return fallo(
                format!("Error: no se pudo esperar a Blender: {error}"),
                Vec::new(),
            );
        }
    };
    let salida_bytes = hilo_salida.join().unwrap_or_default();
    let error_bytes = hilo_error.join().unwrap_or_default();
    let salida_texto = String::from_utf8_lossy(&salida_bytes);
    let error_texto = String::from_utf8_lossy(&error_bytes);

    let codigo = estado.code().unwrap_or(1);
    let lineas = lineas_utiles(&salida_texto, &error_texto, codigo);
    let ok = codigo == 0;
    let error = if ok {
        None
    } else {
        Some(format!(
            "Blender terminó con el código {codigo}. Revisa los mensajes anteriores."
        ))
    };
    ResultadoCaptura {
        ok,
        codigo,
        milisegundos: inicio.elapsed().as_millis() as u64,
        salida: lineas,
        error,
    }
}
