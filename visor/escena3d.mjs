// Visor 3D de una escena v2 con three.js. Se carga de forma diferida solo al
// abrir una escena v2; los recorridos con fotos no descargan este módulo.

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { MeshoptDecoder } from "./decodificador-meshopt.mjs";
import {
  fovVertical,
  lucesAreaCercanas,
  mapearAmbiente,
  mapearLuz,
  poseDe,
  poseInterpolada
} from "./escena.ts";

const MAX_LUCES_AREA = 8;
const DURACION_APAGADO = 140;
const DURACION_ENCENDIDO = 200;
let areaLibsListas = false;

function esMovimientoReducido() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function esperarCuadro(cancelar) {
  return new Promise(resolve => {
    const id = requestAnimationFrame(ahora => {
      cancelar.delete(id);
      resolve(ahora);
    });
    cancelar.add(id);
  });
}

function colorLineal(valor) {
  return new THREE.Color().setRGB(valor[0], valor[1], valor[2]);
}

function vector3(valor) {
  return new THREE.Vector3(valor[0], valor[1], valor[2]);
}

function liberarEscena(escena) {
  escena.traverse(objeto => {
    if (objeto.geometry) objeto.geometry.dispose();
    const materiales = Array.isArray(objeto.material) ? objeto.material : objeto.material ? [objeto.material] : [];
    for (const material of materiales) {
      for (const valor of Object.values(material)) {
        if (valor && valor.isTexture) valor.dispose();
      }
      material.dispose();
    }
    if (objeto.dispose && !objeto.isScene && !objeto.isMesh && !objeto.isLight) {
      try { objeto.dispose(); } catch { /* Algunos objetos no se pueden liberar. */ }
    }
  });
}

/** Crea el visor 3D y espera a que el modelo y las luces estén listos. */
export async function crearVisor3D({
  escenario,
  contenedor,
  canvas,
  alProgreso,
  alPerderContexto,
  alRecuperarContexto
}) {
  if (!areaLibsListas) {
    RectAreaLightUniformsLib.init();
    areaLibsListas = true;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch {
    const error = new Error("Este navegador no tiene WebGL y no puede mostrar la escena 3D.");
    error.codigo = "sin-webgl";
    throw error;
  }

  const ambiente = mapearAmbiente(escenario.ambiente);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = ambiente.exposicion;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const escena = new THREE.Scene();
  escena.background = colorLineal(ambiente.color);
  escena.add(new THREE.AmbientLight(colorLineal(ambiente.color), ambiente.luzAmbiente));

  const camara = new THREE.PerspectiveCamera(
    fovVertical(escenario.camara.fov, 16 / 9),
    16 / 9,
    0.05,
    500
  );
  camara.rotation.order = "YXZ";

  let destruido = false;
  let contextoPerdido = false;
  let cuadroPendiente = null;
  let transicionId = null;
  let animacion = null;
  let observador = null;
  let slotsArea = [];
  let lucesMapeadas = [];
  let lucesArea = [];
  let posicionesArea = [];
  let centroEscena = new THREE.Vector3();
  let radioEscena = 10;

  // Cambiar el tamaño borra el lienzo: se vuelve a dibujar en el acto.
  function redimensionar() {
    if (destruido) return;
    const ancho = Math.max(1, contenedor.clientWidth || canvas.clientWidth || 16);
    const alto = Math.max(1, contenedor.clientHeight || canvas.clientHeight || 9);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(ancho, alto, false);
    camara.aspect = ancho / alto;
    camara.fov = fovVertical(escenario.camara.fov, camara.aspect);
    camara.updateProjectionMatrix();
    dibujar();
  }

  function dibujar() {
    if (destruido || contextoPerdido) return;
    renderer.render(escena, camara);
  }

  function solicitarDibujo() {
    if (destruido || cuadroPendiente !== null) return;
    cuadroPendiente = requestAnimationFrame(() => {
      cuadroPendiente = null;
      dibujar();
    });
  }

  function fijarCamara(posicion, yaw) {
    camara.position.set(posicion[0], posicion[1], posicion[2]);
    camara.rotation.set(0, yaw, 0);
  }

  function aplicarSlot(slot, indice) {
    slot.indice = indice;
    const luz = slot.luz;
    if (indice < 0) {
      slot.ancho = 1;
      slot.alto = 1;
      luz.color.setRGB(0, 0, 0);
      luz.intensity = 0;
      return;
    }
    const datos = lucesArea[indice];
    luz.color.setRGB(datos.color[0], datos.color[1], datos.color[2]);
    luz.width = datos.ancho;
    luz.height = datos.alto;
    luz.position.set(datos.posicion[0], datos.posicion[1], datos.posicion[2]);
    const [x, y, z, w] = datos.orientacion;
    luz.quaternion.set(x, y, z, w);
  }

  function intensidadDe(indice) {
    if (indice < 0) return 0;
    return lucesArea[indice].intensidad;
  }

  function actualizarLucesArea(posicion, inmediato = false) {
    if (!slotsArea.length) return;
    const deseadas = lucesAreaCercanas(posicionesArea, posicion, MAX_LUCES_AREA);
    const deseadasSet = new Set(deseadas);
    const asignacion = new Array(slotsArea.length).fill(-1);
    const asignadas = new Set();
    for (let i = 0; i < slotsArea.length; i++) {
      const indice = slotsArea[i].indice;
      if (indice >= 0 && deseadasSet.has(indice) && !asignadas.has(indice)) {
        asignacion[i] = indice;
        asignadas.add(indice);
      }
    }
    const libres = [];
    for (let i = 0; i < slotsArea.length; i++) if (asignacion[i] < 0) libres.push(i);
    for (const indice of deseadas) {
      if (asignadas.has(indice)) continue;
      const libre = libres.shift();
      if (libre === undefined) break;
      asignacion[libre] = indice;
      asignadas.add(indice);
    }
    let hayTransicion = false;
    const ahora = performance.now();
    for (let i = 0; i < slotsArea.length; i++) {
      const slot = slotsArea[i];
      const objetivo = asignacion[i];
      if (inmediato) {
        slot.pendiente = undefined;
        slot.transicion = null;
        aplicarSlot(slot, objetivo);
        slot.luz.intensity = intensidadDe(objetivo);
        continue;
      }
      if (slot.indice === objetivo && slot.pendiente === undefined) continue;
      if (slot.indice === -1 && slot.transicion === null && slot.pendiente === undefined) {
        if (objetivo < 0) continue;
        aplicarSlot(slot, objetivo);
        slot.luz.intensity = 0;
        slot.transicion = {
          desde: 0,
          hacia: intensidadDe(objetivo),
          inicio: ahora,
          duracion: DURACION_ENCENDIDO
        };
        hayTransicion = true;
        continue;
      }
      if (slot.indice === objetivo) {
        slot.pendiente = undefined;
        const objetivoIntensidad = intensidadDe(objetivo);
        if (Math.abs(slot.luz.intensity - objetivoIntensidad) < 1e-4) {
          slot.transicion = null;
          slot.luz.intensity = objetivoIntensidad;
        } else {
          slot.transicion = {
            desde: slot.luz.intensity,
            hacia: objetivoIntensidad,
            inicio: ahora,
            duracion: DURACION_ENCENDIDO
          };
          hayTransicion = true;
        }
        continue;
      }
      slot.pendiente = objetivo;
      slot.transicion = {
        desde: slot.luz.intensity,
        hacia: 0,
        inicio: ahora,
        duracion: DURACION_APAGADO,
        cambiarA: objetivo
      };
      hayTransicion = true;
    }
    if (hayTransicion) programarTransiciones();
  }

  function programarTransiciones() {
    if (destruido || transicionId !== null) return;
    transicionId = requestAnimationFrame(cuadroTransiciones);
  }

  function pasoTransiciones(ahora) {
    let activas = false;
    for (const slot of slotsArea) {
      const transicion = slot.transicion;
      if (!transicion) continue;
      const avance = Math.min(1, (ahora - transicion.inicio) / transicion.duracion);
      slot.luz.intensity = transicion.desde + (transicion.hacia - transicion.desde) * avance;
      if (avance < 1) {
        activas = true;
        continue;
      }
      if (transicion.cambiarA !== undefined) {
        const nuevo = transicion.cambiarA;
        slot.pendiente = undefined;
        aplicarSlot(slot, nuevo);
        if (nuevo < 0) {
          slot.transicion = null;
        } else {
          const objetivo = intensidadDe(nuevo);
          slot.luz.intensity = 0;
          if (objetivo <= 0) {
            slot.transicion = null;
          } else {
            slot.transicion = {
              desde: 0,
              hacia: objetivo,
              inicio: ahora,
              duracion: DURACION_ENCENDIDO
            };
            activas = true;
          }
        }
      } else {
        slot.luz.intensity = transicion.hacia;
        slot.transicion = null;
      }
    }
    return activas;
  }

  function cuadroTransiciones(ahora) {
    transicionId = null;
    if (destruido) return;
    const activas = pasoTransiciones(ahora);
    dibujar();
    if (activas) programarTransiciones();
  }

  function alContextoPerdido(evento) {
    evento.preventDefault();
    contextoPerdido = true;
    alPerderContexto?.();
  }

  function alContextoRecuperado() {
    contextoPerdido = false;
    // El mapa de sombras se calcula una vez y se pierde con el contexto.
    escena.traverse(objeto => {
      if (objeto.isDirectionalLight) objeto.shadow.needsUpdate = true;
    });
    redimensionar();
    alRecuperarContexto?.();
  }

  canvas.addEventListener("webglcontextlost", alContextoPerdido);
  canvas.addEventListener("webglcontextrestored", alContextoRecuperado);

  let modelo;
  try {
    const cargador = new GLTFLoader();
    cargador.setMeshoptDecoder(MeshoptDecoder);
    modelo = await new Promise((resolve, reject) => {
      cargador.load(
        escenario.modelo,
        resolve,
        evento => {
          if (evento && evento.total > 0) {
            alProgreso?.(Math.min(100, Math.round(evento.loaded / evento.total * 100)));
          } else {
            alProgreso?.(null);
          }
        },
        reject
      );
    });
  } catch {
    renderer.dispose();
    canvas.removeEventListener("webglcontextlost", alContextoPerdido);
    canvas.removeEventListener("webglcontextrestored", alContextoRecuperado);
    const error = new Error("No se pudo cargar el modelo 3D. Comprueba la conexión y vuelve a intentarlo.");
    error.codigo = "modelo";
    throw error;
  }

  if (destruido) {
    liberarEscena(modelo.scene);
    renderer.dispose();
    return null;
  }

  const lucesDelModelo = [];
  modelo.scene.traverse(objeto => {
    if (objeto.isLight) lucesDelModelo.push(objeto);
    if (objeto.isMesh) {
      objeto.castShadow = true;
      objeto.receiveShadow = true;
    }
  });
  for (const luz of lucesDelModelo) luz.removeFromParent();
  escena.add(modelo.scene);

  const caja = new THREE.Box3().setFromObject(modelo.scene);
  for (const nodo of Object.values(escenario.nodos)) {
    caja.expandByPoint(vector3([nodo.xy[0], 0, -nodo.xy[1]]));
    caja.expandByPoint(vector3([nodo.xy[0], escenario.camara.altura, -nodo.xy[1]]));
  }
  if (caja.isEmpty()) caja.set(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 5, 5));
  caja.getCenter(centroEscena);
  radioEscena = Math.max(1, caja.getSize(new THREE.Vector3()).length() / 2);

  lucesMapeadas = escenario.luces.map(mapearLuz);
  lucesArea = lucesMapeadas.filter(luz => luz.tipo === "area");
  posicionesArea = lucesArea.map(luz => luz.posicion);

  for (const luz of lucesMapeadas) {
    if (luz.tipo === "sol") {
      const direccional = new THREE.DirectionalLight(colorLineal(luz.color), luz.intensidad);
      const direccion = vector3(luz.direccion);
      direccional.position.copy(centroEscena).addScaledVector(direccion, -radioEscena * 2);
      direccional.target.position.copy(centroEscena);
      direccional.castShadow = true;
      direccional.shadow.mapSize.set(2048, 2048);
      Object.assign(direccional.shadow.camera, {
        left: -radioEscena,
        right: radioEscena,
        top: radioEscena,
        bottom: -radioEscena,
        near: 0.1,
        far: radioEscena * 6
      });
      direccional.shadow.camera.updateProjectionMatrix();
      direccional.shadow.normalBias = 0.05;
      direccional.shadow.bias = -0.0005;
      direccional.shadow.autoUpdate = false;
      direccional.shadow.needsUpdate = true;
      escena.add(direccional, direccional.target);
    } else if (luz.tipo === "punto") {
      const puntual = new THREE.PointLight(colorLineal(luz.color), luz.intensidad, 0, 2);
      puntual.position.set(luz.posicion[0], luz.posicion[1], luz.posicion[2]);
      escena.add(puntual);
    } else if (luz.tipo === "foco") {
      const foco = new THREE.SpotLight(
        colorLineal(luz.color), luz.intensidad, 0, luz.angulo, luz.penumbra, 2
      );
      foco.position.set(luz.posicion[0], luz.posicion[1], luz.posicion[2]);
      foco.target.position.set(luz.objetivo[0], luz.objetivo[1], luz.objetivo[2]);
      escena.add(foco, foco.target);
    }
  }

  const numeroSlots = Math.min(posicionesArea.length, MAX_LUCES_AREA);
  slotsArea = Array.from({ length: numeroSlots }, () => {
    const luz = new THREE.RectAreaLight(0xffffff, 0, 1, 1);
    escena.add(luz);
    return { luz, indice: -1, pendiente: undefined, transicion: null };
  });

  if (typeof ResizeObserver === "function") {
    observador = new ResizeObserver(redimensionar);
    observador.observe(contenedor);
  } else {
    window.addEventListener("resize", redimensionar);
  }

  function irAPose(pose) {
    cancelarAnimacion();
    const destino = poseDe(escenario, pose);
    fijarCamara(destino.posicion, destino.yaw);
    actualizarLucesArea(destino.posicion, true);
    solicitarDibujo();
  }

  function cancelarAnimacion() {
    if (!animacion) return;
    const actual = animacion;
    animacion = null;
    if (actual.id !== null) cancelAnimationFrame(actual.id);
    actual.resolver();
  }

  function animarPaso(desde, hasta, duracion = 150) {
    cancelarAnimacion();
    if (esMovimientoReducido() || duracion <= 0) {
      irAPose(hasta);
      return Promise.resolve();
    }
    return new Promise(resolve => {
      const inicio = performance.now();
      const actual = { id: null, resolver: resolve };
      animacion = actual;
      const cuadro = ahora => {
        if (destruido || animacion !== actual) return resolve();
        const avance = Math.min(1, Math.max(0, (ahora - inicio) / duracion));
        const suave = avance * avance * (3 - 2 * avance);
        const pose = poseInterpolada(escenario, desde, hasta, suave);
        fijarCamara(pose.posicion, pose.yaw);
        dibujar();
        if (avance < 1) {
          actual.id = requestAnimationFrame(cuadro);
        } else {
          const final = poseDe(escenario, hasta);
          fijarCamara(final.posicion, final.yaw);
          actualizarLucesArea(final.posicion);
          dibujar();
          animacion = null;
          resolve();
        }
      };
      actual.id = requestAnimationFrame(cuadro);
    });
  }

  function destruir() {
    if (destruido) return;
    destruido = true;
    cancelarAnimacion();
    if (cuadroPendiente !== null) cancelAnimationFrame(cuadroPendiente);
    if (transicionId !== null) cancelAnimationFrame(transicionId);
    observador?.disconnect();
    window.removeEventListener("resize", redimensionar);
    canvas.removeEventListener("webglcontextlost", alContextoPerdido);
    canvas.removeEventListener("webglcontextrestored", alContextoRecuperado);
    liberarEscena(escena);
    renderer.dispose();
    renderer.forceContextLoss?.();
  }

  redimensionar();
  return { irAPose, animarPaso, destruir, redimensionar };
}
