# SPDX-FileCopyrightText: 2026 Jesús Briceño
# SPDX-License-Identifier: GPL-3.0-or-later
"""Adaptador de Blender para convertir una escena en escena web v2.

Se ejecuta dentro de Blender (4.2 o superior; probado en 5.3):
blender --background --factory-startup --disable-autoexec --python-exit-code 1 archivo.blend --python blender/convertir.py -- '{"json": …}'

Sondea la escena con los mismos helpers que la captura automática, coloca
el origen del modelo en el suelo del punto inicial y en metros (respeta
unit_settings.scale_length), exporta un GLB bruto sin comprimir y deja los
datos v2 en un JSON temporal. La compresión, la validación y el
escenario.json final los escribe scripts/convertir-blender.mjs.

Seguridad: nunca guarda el .blend, silencia los nodos File Output del
compositor y se lanza con los scripts desactivados. No exporta cámaras,
animaciones ni luces glTF: las luces van en el JSON v2.
"""

import json
import os
import sys
import warnings

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import capturar  # noqa: E402
import escena as conversion  # noqa: E402
import nucleo  # noqa: E402

MODELO = "escena.glb"
GLB_BRUTO = "escena.bruto.glb"
DATOS_TEMPORALES = "escenario.datos.json"


def leer_ambiente(escena):
    """Color e intensidad del fondo y exposición de la vista."""
    mundo = escena.world
    color = (0.0, 0.0, 0.0)
    intensidad = 0.0
    if mundo is not None:
        arbol = getattr(mundo, "node_tree", None)
        fondo = None
        if arbol is not None:
            for nodo in arbol.nodes:
                if nodo.type == "BACKGROUND":
                    fondo = nodo
                    break
        if fondo is not None:
            try:
                color = tuple(fondo.inputs[0].default_value)[:3]
            except (TypeError, ValueError, IndexError):
                color = tuple(getattr(mundo, "color", (0.0, 0.0, 0.0)))[:3]
            try:
                intensidad = float(fondo.inputs[1].default_value)
            except (TypeError, ValueError, IndexError):
                intensidad = 1.0
        elif hasattr(mundo, "color"):
            color = tuple(mundo.color)[:3]
            intensidad = 1.0
    return conversion.construir_ambiente(color, intensidad, escena.view_settings.exposure)


def color_luz(datos):
    color = list(datos.color)
    if getattr(datos, "use_temperature", False):
        temperatura = getattr(datos, "temperature_color", None)
        if temperatura is not None:
            color = [c * t for c, t in zip(color, tuple(temperatura)[:3])]
    return color[:3]


def leer_luces(escena, escala, origen):
    """Luces renderables en el marco v2, ordenadas por nombre.

    Se pasa la posición y el tamaño numéricamente al mismo marco que el
    modelo (metros relativos al inicio); la rotación y la dirección no se
    escalan y la intensidad no cambia.
    """
    # La visibilidad que cuenta es la del render, no la de la vista.
    capturar.mostrar_como_render(bpy.context.view_layer)
    dg = bpy.context.evaluated_depsgraph_get()
    encontradas = []
    for instancia in dg.object_instances:
        objeto = instancia.object
        if objeto.type != "LIGHT":
            continue
        if not (instancia.is_instance or instancia.show_self):
            continue
        datos = objeto.data
        posicion, rotacion, escala_objeto = instancia.matrix_world.decompose()
        posicion_metros = conversion.a_metros_relativos(posicion, escala, origen)
        cuaternion = [rotacion.x, rotacion.y, rotacion.z, rotacion.w]
        factor = 2.0 ** float(getattr(datos, "exposure", 0.0))
        energia = float(datos.energy) * factor
        color = color_luz(datos)
        if datos.type == "SUN":
            luz = conversion.construir_luz(
                "sol", rotacion=cuaternion, color=color, energia=energia,
            )
        elif datos.type == "AREA":
            forma = getattr(datos, "shape", "SQUARE")
            ancho = float(datos.size) * escala * abs(float(escala_objeto.x))
            if forma in ("RECTANGLE", "ELLIPSE"):
                alto = float(getattr(datos, "size_y", datos.size)) * escala * abs(float(escala_objeto.y))
            else:
                alto = float(datos.size) * escala * abs(float(escala_objeto.y))
            luz = conversion.construir_luz(
                "area", posicion=posicion_metros, rotacion=cuaternion, color=color, energia=energia,
                ancho=ancho, alto=alto,
            )
        elif datos.type == "POINT":
            luz = conversion.construir_luz(
                "punto", posicion=posicion_metros, color=color, energia=energia,
            )
        elif datos.type == "SPOT":
            luz = conversion.construir_luz(
                "foco", posicion=posicion_metros, rotacion=cuaternion, color=color, energia=energia,
                angulo=float(getattr(datos, "spot_size", 0.0)),
                penumbra=float(getattr(datos, "spot_blend", 0.0)),
            )
        else:
            raise nucleo.ErrorCaptura("Tipo de luz no admitido: %s" % datos.type)
        encontradas.append((objeto.name, luz))
    encontradas.sort(key=lambda par: par[0])
    return [luz for _, luz in encontradas]


def exportar_glb(ruta):
    """GLB bruto: modificadores aplicados, sin cámaras, luces ni animaciones."""
    bpy.ops.export_scene.gltf(
        filepath=ruta,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        use_renderable=True,
    )


def convertir():
    parametros = capturar.leer_parametros()
    escena = bpy.context.scene
    if bpy.app.version < (4, 2):
        raise nucleo.ErrorCaptura("Se necesita Blender 4.2 o superior")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", DeprecationWarning)
        arboles = [getattr(escena, "compositing_node_group", None), getattr(escena, "node_tree", None)]
    for arbol in arboles:
        capturar.silenciar_salidas(arbol)

    escala = escena.unit_settings.scale_length or 1.0
    altura = parametros["altura"]
    distancia = parametros["distancia"]
    sonda = capturar.Sonda(capturar.construir_bvh(escala), altura, parametros["radio"])
    sx, sy, piso_inicio = capturar.buscar_inicio(escena, parametros, sonda, escala)

    def suelo(x, y):
        return sonda.suelo(sx + x, sy + y, piso_inicio + altura)

    def libre(x1, y1, x2, y2):
        return sonda.libre(sx + x1, sy + y1, sx + x2, sy + y2, piso_inicio)

    zona = parametros.get("zona")
    if zona is not None:
        zona = (zona["x1"] - sx, zona["y1"] - sy, zona["x2"] - sx, zona["y2"] - sy)

    if parametros.get("simular"):
        informe = nucleo.contar(suelo, libre, distancia=distancia, zona=zona)
        xmin, ymin, xmax, ymax = informe["extension"]
        informe["extension"] = (sx + xmin, sy + ymin, sx + xmax, sy + ymax)
        return {
            "simulacion": informe,
            "maximo": parametros["max_posiciones"],
        }

    posiciones = nucleo.recorrer(
        suelo, libre, distancia=distancia,
        max_posiciones=parametros["max_posiciones"],
        zona=zona,
    )
    origen = (sx, sy, piso_inicio)
    luces = leer_luces(escena, escala, origen)
    camara = {"altura": parametros["altura"], "fov": parametros["fov"]}
    manifiesto = conversion.construir_escenario_v2(
        posiciones, titulo=parametros["titulo"], rumbo=parametros["rumbo"],
        modelo=MODELO, camara=camara, ambiente=leer_ambiente(escena),
        luces=luces, distancia=distancia,
    )
    salida = parametros["salida"]
    os.makedirs(salida, exist_ok=True)
    exportar_glb(os.path.join(salida, GLB_BRUTO))
    datos_temporales = {
        "escenario": manifiesto,
        "encuadre": conversion.encuadre_gltf(escala, origen),
    }
    with open(os.path.join(salida, DATOS_TEMPORALES), "w", encoding="utf-8") as fichero:
        json.dump(datos_temporales, fichero, ensure_ascii=False, indent=2)
    return {"posiciones": len(posiciones), "luces": len(luces), "modelo": MODELO}


def principal():
    try:
        resultado = convertir()
    except nucleo.ErrorCaptura as error:
        print("Error: %s" % error, file=sys.stderr)
        return 1
    if "simulacion" in resultado:
        informe = resultado["simulacion"]
        print("Posiciones detectadas: %d" % informe["total"])
        xmin, ymin, xmax, ymax = informe["extension"]
        print("Extensión: x de %.2f a %.2f, y de %.2f a %.2f (metros de la escena)" % (xmin, xmax, ymin, ymax))
        if informe["tope"]:
            print(
                "Aviso: se alcanzó el tope de seguridad de %d posiciones; el recuento real puede ser mayor."
                % nucleo.TOPE_SEGURIDAD
            )
        elif informe["total"] > resultado["maximo"]:
            print(
                "Aviso: la conversión se negaría con el límite actual de %d posiciones. Aumenta --distancia, "
                "limita la zona con --zona o sube --max-posiciones." % resultado["maximo"]
            )
    else:
        print("Posiciones convertidas: %d" % resultado["posiciones"])
        print("Luces exportadas: %d" % resultado["luces"])
    return 0


if __name__ == "__main__":
    sys.exit(principal())
