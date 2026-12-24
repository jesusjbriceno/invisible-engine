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
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import capturar  # noqa: E402
import escena as conversion  # noqa: E402
import nucleo  # noqa: E402

MODELO = "escena.glb"
GLB_BRUTO = "escena.bruto.glb"
DATOS_TEMPORALES = "escenario.datos.json"


def _arbol_util(datos):
    arbol = getattr(datos, "node_tree", None)
    if arbol is None:
        return None
    if hasattr(datos, "use_nodes") and not datos.use_nodes:
        return None
    return arbol


def _salida_activa(arbol, tipo):
    salidas = [nodo for nodo in arbol.nodes if nodo.type == tipo]
    for salida in salidas:
        if getattr(salida, "is_active_output", False):
            return salida
    return salidas[0] if salidas else None


def _nodo_conectado(arbol, salida):
    """Sigue la entrada Surface de una salida, atravesando Reroute."""
    if salida is None:
        return None
    entrada = salida.inputs.get("Surface")
    if entrada is None or not entrada.is_linked:
        return None
    actual = entrada
    vistos = set()
    while actual is not None and actual.is_linked:
        enlace = actual.links[0]
        nodo = enlace.from_node
        if nodo in vistos:
            return None
        vistos.add(nodo)
        if nodo.type == "REROUTE":
            actual = nodo.inputs[0] if len(nodo.inputs) else None
            continue
        return nodo
    return None


def _valor_entrada(entrada, defecto):
    if entrada is None:
        return defecto, False
    return entrada.default_value, bool(entrada.is_linked)


def leer_ambiente(escena):
    """Color e intensidad del fondo y exposición de la vista."""
    mundo = escena.world
    color = (0.0, 0.0, 0.0)
    intensidad = 0.0
    if mundo is not None:
        arbol = _arbol_util(mundo)
        if arbol is None:
            if hasattr(mundo, "color"):
                color = tuple(mundo.color)[:3]
            intensidad = 1.0
        else:
            salida = _salida_activa(arbol, "OUTPUT_WORLD")
            fondo = _nodo_conectado(arbol, salida)
            if fondo is None or fondo.type != "BACKGROUND":
                print(
                    "Aviso: el mundo «%s» no conecta la salida activa a Background; se usan color e intensidad básicos"
                    % mundo.name
                )
                if hasattr(mundo, "color"):
                    color = tuple(mundo.color)[:3]
                intensidad = 1.0
            else:
                valor_color, color_enlazado = _valor_entrada(fondo.inputs.get("Color"), (0, 0, 0, 1))
                valor_fuerza, fuerza_enlazada = _valor_entrada(fondo.inputs.get("Strength"), 1.0)
                if color_enlazado or fuerza_enlazada:
                    print(
                        "Aviso: el mundo «%s» tiene el fondo con entradas conectadas; se usan los valores sin conectar"
                        % mundo.name
                    )
                color = tuple(valor_color)[:3]
                intensidad = float(valor_fuerza)
    return conversion.construir_ambiente(color, intensidad, escena.view_settings.exposure)


def color_luz(datos):
    color = list(datos.color)
    if getattr(datos, "use_temperature", False):
        temperatura = getattr(datos, "temperature_color", None)
        if temperatura is not None:
            color = [c * t for c, t in zip(color, tuple(temperatura)[:3])]
    return color[:3]


def color_y_energia_luz(datos, nombre):
    """Sigue la salida activa de la luz hasta su nodo Emission."""
    color = color_luz(datos)
    energia = float(datos.energy)
    arbol = _arbol_util(datos)
    if arbol is None:
        return color, energia
    salida = _salida_activa(arbol, "OUTPUT_LIGHT")
    emision = _nodo_conectado(arbol, salida)
    if emision is None or emision.type != "EMISSION":
        print(
            "Aviso: la luz «%s» no conecta la salida activa a Emission; se usan color y energía de la luz"
            % nombre
        )
        return color, energia
    color_entrada = emision.inputs.get("Color")
    fuerza_entrada = emision.inputs.get("Strength")
    valor_color, color_enlazado = _valor_entrada(color_entrada, (1, 1, 1, 1))
    valor_fuerza, fuerza_enlazada = _valor_entrada(fuerza_entrada, 1.0)
    if color_enlazado or fuerza_enlazada:
        print("Aviso: la luz «%s» tiene entradas conectadas; se usan los valores sin conectar" % nombre)
    color = [c * e for c, e in zip(color, tuple(valor_color)[:3])]
    energia *= float(valor_fuerza)
    return color, energia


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
        color, energia = color_y_energia_luz(datos, objeto.name)
        energia *= factor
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
            normalizada = bool(getattr(datos, "normalize", True))
            area_fuente = None
            if not normalizada:
                area_fuente = float(datos.area(matrix_world=instancia.matrix_world)) * (escala ** 2)
            luz = conversion.construir_luz(
                "area", posicion=posicion_metros, rotacion=cuaternion, color=color, energia=energia,
                ancho=ancho, alto=alto, normalizada=normalizada, area_fuente=area_fuente,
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


def preparar_exportacion(escena):
    """Crea copias estáticas de todo lo que ve el sondeo (instancias incluidas)."""
    dg = bpy.context.evaluated_depsgraph_get()
    originales = list(escena.objects)
    piezas = []
    fallidos = []
    for instancia in dg.object_instances:
        objeto = instancia.object
        if objeto.type not in capturar.TIPOS_GEOMETRIA:
            continue
        if not (instancia.is_instance or instancia.show_self):
            continue
        evaluado = None
        malla = None
        copia = None
        try:
            evaluado = objeto.evaluated_get(dg)
            malla = evaluado.to_mesh()
            if malla is None or len(malla.polygons) == 0:
                continue
            copia = malla.copy()
            for indice, ranura in enumerate(evaluado.material_slots):
                if ranura.link == "OBJECT" and indice < len(copia.materials):
                    copia.materials[indice] = ranura.material.original if ranura.material else None
        except Exception:
            fallidos.append(objeto.name)
            continue
        finally:
            if malla is not None and evaluado is not None:
                try:
                    evaluado.to_mesh_clear()
                except Exception:
                    pass
        matriz = instancia.matrix_world.copy()
        clave = (
            objeto.name, len(copia.vertices), len(copia.polygons),
            tuple(round(valor, 5) for fila in matriz for valor in fila),
        )
        piezas.append((objeto.type, clave, copia, matriz))
    # Blender entrega los textos y curvas dos veces: como curva y como la
    # malla que generan. Se conserva solo la malla.
    mallas = {clave for tipo, clave, _, _ in piezas if tipo == "MESH"}
    creados = []
    for tipo, clave, copia, matriz in piezas:
        if tipo != "MESH" and clave in mallas:
            bpy.data.meshes.remove(copia)
            continue
        temporal = bpy.data.objects.new("exportar_" + clave[0], copia)
        sin_sesgo = Matrix.LocRotScale(*matriz.decompose())
        if any(abs(a - b) > 1e-5 for f, g in zip(matriz, sin_sesgo) for a, b in zip(f, g)):
            # Un objeto suelto no puede guardar el sesgo que hereda de un
            # padre con escala desigual: se aplica a los vértices.
            copia.transform(matriz)
            if matriz.determinant() < 0:
                copia.flip_normals()
        else:
            temporal.matrix_world = matriz
        escena.collection.objects.link(temporal)
        creados.append(temporal)
    for objeto in originales:
        objeto.hide_render = True
    bpy.context.view_layer.update()
    if fallidos:
        print(
            "Aviso: no se pudo exportar la geometría de los objetos: %s"
            % ", ".join(sorted(set(fallidos))),
            flush=True,
        )
    if not creados:
        raise nucleo.ErrorCaptura("No hay geometría renderizable que exportar")
    return creados


def exportar_glb(escena, ruta):
    """GLB bruto: copias estáticas de lo renderizable, sin cámaras, luces ni animaciones."""
    preparar_exportacion(escena)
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
            "limite_posiciones": parametros.get("limite_posiciones", 2000),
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
    exportar_glb(escena, os.path.join(salida, GLB_BRUTO))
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
            if resultado["maximo"] < resultado["limite_posiciones"]:
                print(
                    "Aviso: la conversión se negaría con el límite actual de %d posiciones. Aumenta --distancia, "
                    "limita la zona con --zona o sube --max-posiciones hasta %d."
                    % (resultado["maximo"], resultado["limite_posiciones"])
                )
            else:
                print(
                    "Aviso: la conversión supera el máximo de %d posiciones. Aumenta --distancia o limita la zona "
                    "con --zona." % resultado["limite_posiciones"]
                )
    else:
        print("Posiciones convertidas: %d" % resultado["posiciones"])
        print("Luces exportadas: %d" % resultado["luces"])
    return 0


if __name__ == "__main__":
    sys.exit(principal())
