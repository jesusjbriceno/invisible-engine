use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::http::Response;

use crate::captura;
use crate::recursos::{construir_csp, hashes_scripts_inline, Visor};

static SIGUIENTE: AtomicUsize = AtomicUsize::new(0);

struct CarpetaTemp {
    ruta: PathBuf,
}

impl CarpetaTemp {
    fn nueva(nombre: &str) -> Self {
        let nano = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let id = SIGUIENTE.fetch_add(1, Ordering::SeqCst);
        let ruta = std::env::temp_dir().join(format!(
            "invisible-engine-prueba-{nombre}-{}-{id}-{nano}",
            std::process::id()
        ));
        fs::create_dir_all(&ruta).expect("carpeta temporal");
        Self { ruta }
    }

    fn escribir(&self, relativa: &str, datos: &str) -> PathBuf {
        let ruta = self.ruta.join(relativa);
        if let Some(padre) = ruta.parent() {
            fs::create_dir_all(padre).expect("carpeta padre");
        }
        fs::write(&ruta, datos).expect("archivo de prueba");
        ruta
    }
}

impl Drop for CarpetaTemp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.ruta);
    }
}

fn cabecera<'a>(respuesta: &'a Response<Vec<u8>>, nombre: &str) -> Option<&'a str> {
    respuesta
        .headers()
        .get(nombre)
        .and_then(|valor| valor.to_str().ok())
}

fn comprobar_404(respuesta: &Response<Vec<u8>>) {
    assert_eq!(respuesta.status().as_u16(), 404);
    assert!(respuesta.body().is_empty());
    assert_eq!(cabecera(respuesta, "cache-control"), Some("no-store"));
    assert_eq!(cabecera(respuesta, "x-content-type-options"), Some("nosniff"));
    assert_eq!(cabecera(respuesta, "referrer-policy"), Some("no-referrer"));
    assert_eq!(cabecera(respuesta, "x-frame-options"), Some("DENY"));
    assert_eq!(
        cabecera(respuesta, "cross-origin-opener-policy"),
        Some("same-origin")
    );
    assert_eq!(
        cabecera(respuesta, "permissions-policy"),
        Some("camera=(), microphone=(), geolocation=()")
    );
    let csp = construir_csp(&[]);
    assert_eq!(
        cabecera(respuesta, "content-security-policy"),
        Some(csp.as_str())
    );
    assert_eq!(cabecera(respuesta, "content-type"), None);
}

#[test]
fn rechaza_travesia_y_rutas_fuera_del_visor() {
    let base = CarpetaTemp::nueva("travesia");
    base.escribir("visor/index.html", "<html></html>");
    base.escribir("visor-otro/secreto.json", "{}");
    base.escribir("externo.html", "fuera");
    let visor = Visor::nuevo(base.ruta.join("visor")).expect("visor");

    for ruta in [
        "/../visor-otro/secreto.json",
        "/%2e%2e/visor-otro/secreto.json",
        "/..%2fvisor-otro%2fsecreto.json",
        "/%2e%2e%5cvisor-otro%5csecreto.json",
        "/../externo.html",
        "/C:/Windows/win.ini",
        "/%2Fetc%2Fpasswd",
    ] {
        comprobar_404(&visor.responder(ruta));
    }

    let absoluta = base.ruta.join("externo.html");
    let ruta_absoluta = format!("/{}", absoluta.display());
    comprobar_404(&visor.responder(&ruta_absoluta));

    let raiz = visor.responder("/");
    assert_eq!(raiz.status().as_u16(), 200);
    assert_eq!(cabecera(&raiz, "content-type"), Some("text/html; charset=utf-8"));
    assert_eq!(cabecera(&raiz, "cache-control"), Some("no-store"));
}

#[test]
fn rechaza_extension_no_permitida_directorio_y_archivo_ausente() {
    let base = CarpetaTemp::nueva("extensiones");
    base.escribir("visor/index.html", "<html></html>");
    base.escribir("visor/nota.txt", "texto");
    base.escribir("visor/codigo.ts", "const x = 1;");
    fs::create_dir_all(base.ruta.join("visor/carpeta.js")).expect("directorio");
    let visor = Visor::nuevo(base.ruta.join("visor")).expect("visor");

    comprobar_404(&visor.responder("/nota.txt"));
    comprobar_404(&visor.responder("/codigo.ts"));
    comprobar_404(&visor.responder("/carpeta.js"));
    comprobar_404(&visor.responder("/no-existe.html"));
}

#[test]
fn sirve_tipos_y_cabeceras_de_archivos_validos() {
    let base = CarpetaTemp::nueva("servir");
    base.escribir("visor/index.html", "<html>hola</html>");
    base.escribir("visor/datos.json", "{}");
    base.escribir("visor/imagen.png", "png");
    let visor = Visor::nuevo(base.ruta.join("visor")).expect("visor");

    let json = visor.responder("/datos.json");
    assert_eq!(json.status().as_u16(), 200);
    assert_eq!(cabecera(&json, "content-type"), Some("application/json; charset=utf-8"));
    let csp = construir_csp(&[]);
    assert_eq!(cabecera(&json, "content-security-policy"), Some(csp.as_str()));

    let png = visor.responder("/imagen.png");
    assert_eq!(cabecera(&png, "content-type"), Some("image/png"));
    assert_eq!(cabecera(&png, "x-content-type-options"), Some("nosniff"));
    assert_eq!(cabecera(&png, "cache-control"), Some("no-store"));

    let decodificada = visor.responder("/datos%2Ejson");
    assert_eq!(decodificada.status().as_u16(), 200);
}

#[test]
fn csp_coincide_con_servir_visor_en_muestra_fija() {
    let muestra = "<html><script src=\"externo.js\"></script><script>\r\nconst a = 1;\r\n</script><script></script><script>console.log(\"hola\")</script></html>";
    let hashes = hashes_scripts_inline(muestra);
    assert_eq!(
        hashes,
        vec![
            "'sha256-QcIhsjk61gkOVILWlo+LCNguF/M5h3uV4o9FA6/oftc='",
            "'sha256-078Q+pElcrox4hnNBbaRuzApXx8zlIy4w/9RVPkiOgA='",
        ]
    );
    assert_eq!(
        construir_csp(&hashes),
        "default-src 'none'; script-src 'self' 'sha256-QcIhsjk61gkOVILWlo+LCNguF/M5h3uV4o9FA6/oftc=' 'sha256-078Q+pElcrox4hnNBbaRuzApXx8zlIy4w/9RVPkiOgA='; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
    );
}

#[test]
fn argumentos_y_json_de_captura_son_exactos() {
    let blend = Path::new(r#"C:\Mis escenas\Casa "roja" ñ.blend"#);
    let script = Path::new(r"C:\recursos\blender\capturar.py");
    let titulo = captura::titulo_desde_archivo(blend).expect("titulo");
    assert_eq!(titulo, "Casa \"roja\" ñ");
    let json = captura::parametros_simulacion(&titulo);
    assert_eq!(
        json,
        r#"{"titulo":"Casa \"roja\" ñ","rumbo":0,"distancia":1,"altura":1.6,"radio":0.35,"fov":100,"resolucion":{"ancho":1280,"alto":720},"intermedias":false,"max_posiciones":200,"simular":true}"#
    );
    assert_eq!(
        captura::parametros_simulacion("Casa de prueba"),
        r#"{"titulo":"Casa de prueba","rumbo":0,"distancia":1,"altura":1.6,"radio":0.35,"fov":100,"resolucion":{"ancho":1280,"alto":720},"intermedias":false,"max_posiciones":200,"simular":true}"#
    );

    let argumentos = captura::construir_comando(blend, script, &json);
    assert_eq!(
        argumentos,
        vec![
            OsString::from("--background"),
            OsString::from("--factory-startup"),
            OsString::from("--disable-autoexec"),
            OsString::from("--python-exit-code"),
            OsString::from("1"),
            blend.as_os_str().to_os_string(),
            OsString::from("--python"),
            script.as_os_str().to_os_string(),
            OsString::from("--"),
            OsString::from(json.as_str()),
        ]
    );
    // El nombre con espacios, acentos y comillas sigue siendo un único argumento.
    assert_eq!(argumentos[5], blend.as_os_str().to_os_string());
    assert_eq!(argumentos[9], OsString::from(json.as_str()));
}

#[test]
fn titulo_quita_extension_blend_o_blend_guardado() {
    assert_eq!(
        captura::titulo_desde_archivo(Path::new("sala.blend")),
        Some("sala".to_string())
    );
    assert_eq!(
        captura::titulo_desde_archivo(Path::new("sala.BLEND1")),
        Some("sala".to_string())
    );
    assert_eq!(
        captura::titulo_desde_archivo(Path::new("sala.blend12")),
        Some("sala.blend12".to_string())
    );
    // Letras con acento donde se buscaría la extensión.
    for nombre in ["ñblend", "ñ.txt12", "ñandú1", "é"] {
        assert_eq!(
            captura::titulo_desde_archivo(Path::new(nombre)),
            Some(nombre.to_string())
        );
    }
}

#[test]
fn limita_el_resultado_a_json_y_blender_a_un_ejecutable() {
    assert!(captura::es_json(Path::new("resultado.JSON")));
    assert!(!captura::es_json(Path::new("sala.blend")));
    assert!(captura::es_ejecutable_directo(Path::new(r"C:\Blender\blender.EXE")));
    assert_eq!(
        captura::es_ejecutable_directo(Path::new(r"C:\Blender\blender.cmd")),
        !cfg!(windows)
    );
}

#[test]
fn quita_prefijo_de_ruta_extendida_en_windows() {
    assert_eq!(
        captura::sin_prefijo_verlong(Path::new(r"\\?\C:\datos\escena.blend")),
        PathBuf::from(r"C:\datos\escena.blend")
    );
    assert_eq!(
        captura::sin_prefijo_verlong(Path::new(r"\\?\UNC\servidor\carpeta\escena.blend")),
        PathBuf::from(r"\\servidor\carpeta\escena.blend")
    );
    assert_eq!(
        captura::sin_prefijo_verlong(Path::new("/tmp/escena.blend")),
        PathBuf::from("/tmp/escena.blend")
    );
}

#[test]
fn ordena_versiones_de_blender_numericamente() {
    let rutas = vec![
        PathBuf::from(r"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe"),
        PathBuf::from(r"C:\Program Files\Blender Foundation\Blender 5.9\blender.exe"),
        PathBuf::from(r"C:\Program Files\Blender Foundation\Blender 5.10\blender.exe"),
    ];
    let orden = captura::ordenar_candidatos(rutas);
    assert_eq!(
        orden,
        vec![
            PathBuf::from(r"C:\Program Files\Blender Foundation\Blender 5.10\blender.exe"),
            PathBuf::from(r"C:\Program Files\Blender Foundation\Blender 5.9\blender.exe"),
            PathBuf::from(r"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe"),
        ]
    );
}

#[test]
fn resultado_de_captura_se_serializa_con_campos_esperados() {
    let resultado = captura::ResultadoCaptura {
        ok: true,
        codigo: 0,
        milisegundos: 123,
        salida: vec!["Posiciones detectadas: 3".to_string()],
        error: None,
    };
    let valor: serde_json::Value =
        serde_json::from_str(&resultado.a_json()).expect("JSON de resultado");
    assert_eq!(valor["ok"].as_bool(), Some(true));
    assert_eq!(valor["codigo"].as_i64(), Some(0));
    assert_eq!(valor["milisegundos"].as_u64(), Some(123));
    assert_eq!(valor["salida"][0].as_str(), Some("Posiciones detectadas: 3"));
    assert!(valor["error"].is_null());
}

#[test]
fn los_avisos_internos_de_blender_solo_se_muestran_si_la_captura_falla() {
    let stdout = "Blender 5.3.1\nError in PyDriver: expression failed\nPosiciones detectadas: 4\n";
    assert_eq!(
        captura::lineas_utiles(stdout, "", 0),
        vec!["Posiciones detectadas: 4".to_string()]
    );
    assert_eq!(
        captura::lineas_utiles("Blender 5.3.1\n", "Error: sin geometría\n", 1),
        vec!["Error: sin geometría".to_string()]
    );
    assert_eq!(
        captura::lineas_utiles("", "a\nb\nc\nd\ne\nf\n", 1),
        ["b", "c", "d", "e", "f"].map(String::from).to_vec()
    );
}
