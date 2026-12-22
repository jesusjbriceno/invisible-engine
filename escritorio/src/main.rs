#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod captura;
mod recursos;
#[cfg(test)]
mod pruebas;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::menu::{Menu, MenuItem, Submenu};
use tauri::webview::{NewWindowResponse, PageLoadEvent, WebviewWindowBuilder};
use tauri::{Manager, Url, WebviewUrl};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

use recursos::Visor;

const ID_VISOR: &str = "visor";
const ID_STUDIO: &str = "studio";
const ID_CAPTURA: &str = "captura";

static CAPTURA_EN_CURSO: AtomicBool = AtomicBool::new(false);

/// Marca que impide lanzar dos capturas a la vez; se libera al salir del ámbito.
struct MarcaCaptura;

impl MarcaCaptura {
    fn intentar() -> Option<Self> {
        if CAPTURA_EN_CURSO.swap(true, Ordering::SeqCst) {
            None
        } else {
            Some(Self)
        }
    }
}

impl Drop for MarcaCaptura {
    fn drop(&mut self) {
        CAPTURA_EN_CURSO.store(false, Ordering::SeqCst);
    }
}

fn ahora_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn raiz_recursos() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|ruta| ruta.parent().map(Path::to_path_buf))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn url_inicial() -> &'static str {
    if cfg!(windows) {
        "http://visor.localhost/index.html"
    } else {
        "visor://localhost/index.html"
    }
}

fn origen_permitido(url: &Url) -> bool {
    if cfg!(windows) {
        url.scheme() == "http" && url.host_str() == Some("visor.localhost") && url.port().is_none()
    } else {
        url.scheme() == "visor" && url.host_str() == Some("localhost") && url.port().is_none()
    }
}

fn construir_menu<R: tauri::Runtime>(handle: &tauri::AppHandle<R>) -> tauri::Result<Menu<R>> {
    let visor = MenuItem::with_id(handle, ID_VISOR, "Visor", true, None::<&str>)?;
    let studio = MenuItem::with_id(handle, ID_STUDIO, "Studio", true, None::<&str>)?;
    let captura = MenuItem::with_id(handle, ID_CAPTURA, "Captura simulada…", true, None::<&str>)?;
    let submenu = Submenu::with_items(
        handle,
        "Invisible Engine",
        true,
        &[&visor, &studio, &captura],
    )?;
    Menu::with_items(handle, &[&submenu])
}

/// Navega desde la propia página para conservar su aviso `beforeunload`.
fn navegar(ventana: &tauri::WebviewWindow, ruta: &str) {
    let literal = serde_json::to_string(ruta).unwrap_or_else(|_| "\"/index.html\"".to_string());
    let _ = ventana.eval(format!("window.location.assign({literal});"));
}

fn mensaje_captura(resultado: &captura::ResultadoCaptura) -> (String, String, MessageDialogKind) {
    let mut lineas = Vec::new();
    if let Some(error) = &resultado.error {
        lineas.push(error.clone());
    }
    lineas.extend(resultado.salida.iter().cloned());
    if lineas.is_empty() {
        if resultado.ok {
            lineas.push("Simulación completada: no se escribió ningún archivo.".to_string());
        } else {
            lineas.push(format!("Blender terminó con el código {}.", resultado.codigo));
        }
    }
    let mensaje = format!(
        "{}\n\nCódigo: {}\nTiempo: {} ms",
        lineas.join("\n"),
        resultado.codigo,
        resultado.milisegundos
    );
    let titulo = if resultado.ok {
        "Captura simulada"
    } else {
        "Captura simulada: error"
    };
    let tipo = if resultado.ok {
        MessageDialogKind::Info
    } else {
        MessageDialogKind::Error
    };
    (titulo.to_string(), mensaje, tipo)
}

fn pedir_captura(app: &tauri::AppHandle) {
    let Some(marca) = MarcaCaptura::intentar() else {
        return;
    };
    let handle = app.clone();
    app.dialog()
        .file()
        .add_filter("Blender", &["blend"])
        .set_title("Elegir archivo .blend")
        .pick_file(move |archivo| {
            let Some(archivo) = archivo else {
                drop(marca);
                return;
            };
            let ruta = match archivo.into_path() {
                Ok(ruta) => ruta,
                Err(error) => {
                    let _ = handle
                        .dialog()
                        .message(format!("No se pudo leer la ruta seleccionada: {error}"))
                        .title("Captura simulada: error")
                        .kind(MessageDialogKind::Error)
                        .show(|_| {});
                    drop(marca);
                    return;
                }
            };
            let app_hilo = handle.clone();
            std::thread::spawn(move || {
                let resultado = captura::simular(&ruta, &raiz_recursos());
                let (titulo, mensaje, tipo) = mensaje_captura(&resultado);
                let _ = app_hilo
                    .dialog()
                    .message(mensaje)
                    .title(titulo)
                    .kind(tipo)
                    .show(|_| {});
                drop(marca);
            });
        });
}

fn ejecutar_cli_simulacion(args: &[String]) -> i32 {
    if args.len() != 4 {
        eprintln!("Uso: invisible-engine --simular <archivo.blend> <resultado.json>");
        return 1;
    }
    let resultado = captura::simular(Path::new(&args[2]), &raiz_recursos());
    if let Err(error) = std::fs::write(Path::new(&args[3]), resultado.a_json()) {
        eprintln!("Error: no se pudo escribir el resultado: {error}");
        return 1;
    }
    if resultado.ok {
        0
    } else {
        1
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("--simular") {
        std::process::exit(ejecutar_cli_simulacion(&args));
    }

    let inicio_ms = ahora_ms();
    let ruta_medicion = std::env::var("INVISIBLE_ENGINE_MEDIR")
        .ok()
        .filter(|ruta| !ruta.is_empty());
    let visor = match Visor::nuevo(raiz_recursos().join("visor")) {
        Ok(visor) => visor,
        Err(error) => {
            eprintln!("No se pudo abrir la carpeta del visor: {error}");
            std::process::exit(1);
        }
    };

    let aplicacion = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("visor", move |_contexto, peticion, respondedor| {
            let ruta = peticion.uri().path().to_string();
            let visor = visor.clone();
            std::thread::spawn(move || {
                let respuesta = visor.responder(&ruta);
                respondedor.respond(respuesta);
            });
        })
        .on_menu_event(|app, evento| {
            if evento.id() == ID_VISOR {
                if let Some(ventana) = app.get_webview_window("principal") {
                    navegar(&ventana, "/index.html");
                }
            } else if evento.id() == ID_STUDIO {
                if let Some(ventana) = app.get_webview_window("principal") {
                    navegar(&ventana, "/studio/index.html");
                }
            } else if evento.id() == ID_CAPTURA {
                pedir_captura(app);
            }
        })
        .setup(move |app| {
            let menu = construir_menu(app.handle())?;
            let url: Url = url_inicial().parse()?;
            let medido_carga = Arc::new(AtomicBool::new(false));
            let ruta_carga = ruta_medicion.clone();
            WebviewWindowBuilder::new(app, "principal", WebviewUrl::External(url))
                .title("Invisible Engine")
                .inner_size(1200.0, 900.0)
                .disable_drag_drop_handler()
                .menu(menu)
                .on_navigation(origen_permitido)
                .on_new_window(|_url, _caracteristicas| NewWindowResponse::Deny)
                .on_page_load(move |ventana, carga| {
                    if let Some(ruta) = &ruta_carga {
                        if carga.event() == PageLoadEvent::Finished
                            && origen_permitido(carga.url())
                            && !medido_carga.swap(true, Ordering::SeqCst)
                        {
                            let pagina_ms = ahora_ms();
                            let contenido = serde_json::json!({
                                "inicio_ms": inicio_ms,
                                "pagina_ms": pagina_ms,
                            })
                            .to_string();
                            let _ = std::fs::write(ruta, contenido);
                            ventana.app_handle().exit(0);
                        }
                    }
                })
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error al construir la aplicación");

    aplicacion.run(|_, _| {});
}
