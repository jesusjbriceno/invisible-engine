# SPDX-FileCopyrightText: 2026 Jesús Briceño
# SPDX-License-Identifier: GPL-3.0-or-later
"""Adaptador de Blender para la captura automática.

Se ejecuta dentro de Blender (4.2 o superior; probado en 5.3):
blender --background --factory-startup --disable-autoexec --python-exit-code 1 archivo.blend --python blender/capturar.py -- '{"json": …}'

Recibe los parámetros en metros como JSON tras «--», sondea la escena con
un BVHTree construido una sola vez (ray_cast de escena es demasiado lento
en escenas grandes) y deja el resultado listo para el visor: imágenes
vistas/<nodo>-<rumbo>.jpg y el manifiesto escenario.json al final, de modo
que una ejecución interrumpida no parece completa.

Seguridad: nunca guarda el .blend, silencia los nodos File Output del
compositor (también en grupos anidados, con las API de Blender 4.x y 5.x)
y se lanza con los scripts desactivados.
"""

import json
import math
import os
import sys
import warnings

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nucleo  # noqa: E402

TIPOS_GEOMETRIA = {"MESH", "FONT", "CURVE", "SURFACE", "META"}
ALTURAS_RAYO = (0.15, 0.5, 1.0)  # metros sobre el suelo inicial, además de la altura de cámara
PASO_VERTICAL = 0.1  # metros entre rayos verticales del trayecto
LARGO_MAXIMO = 10000.0  # metros


def leer_parametros():
    try:
        texto = sys.argv[sys.argv.index("--") + 1]
    except (ValueError, IndexError):
        raise nucleo.ErrorCaptura("Faltan los parámetros JSON tras --")
    try:
        return json.loads(texto)
    except ValueError as error:
        raise nucleo.ErrorCaptura("Los parámetros JSON no son válidos: %s" % error)


def silenciar_salidas(arbol, vistos=None):
    """Silencia los nodos File Output, también dentro de grupos anidados."""
    if arbol is None:
        return
    vistos = vistos if vistos is not None else set()
    if arbol in vistos:
        return
    vistos.add(arbol)
    for nodo in arbol.nodes:
        if nodo.type == "OUTPUT_FILE":
            nodo.mute = True
        elif nodo.type == "GROUP":
            silenciar_salidas(nodo.node_tree, vistos)


def mostrar_como_render(vista):
    """Iguala la visibilidad del viewport a la del render, solo en memoria."""
    for objeto in bpy.data.objects:
        objeto.hide_viewport = objeto.hide_render
        objeto.show_instancer_for_viewport = objeto.show_instancer_for_render
        for modificador in objeto.modifiers:
            modificador.show_viewport = modificador.show_render
    for coleccion in bpy.data.collections:
        coleccion.hide_viewport = coleccion.hide_render
    pendientes = [vista.layer_collection]
    while pendientes:
        capa = pendientes.pop()
        capa.hide_viewport = False
        pendientes.extend(capa.children)
    vista.update()
    # El icono del ojo solo oculta en la vista: el objeto sí se renderiza.
    for objeto in vista.objects:
        objeto.hide_set(False, view_layer=vista)
    vista.update()


def construir_bvh(escala):
    """BVHTree en metros y en espacio del mundo con lo que se renderiza."""
    mostrar_como_render(bpy.context.view_layer)
    dg = bpy.context.evaluated_depsgraph_get()
    vertices = []
    poligonos = []
    for instancia in dg.object_instances:
        objeto = instancia.object
        if objeto.type not in TIPOS_GEOMETRIA or not (instancia.is_instance or instancia.show_self):
            continue
        evaluado = objeto.evaluated_get(dg)
        malla = evaluado.to_mesh()
        if malla is None:
            continue
        base = len(vertices)
        matriz = instancia.matrix_world.copy()
        vertices.extend([tuple((matriz @ v.co) * escala) for v in malla.vertices])
        poligonos.extend([[base + i for i in p.vertices] for p in malla.polygons])
        evaluado.to_mesh_clear()
    if not poligonos:
        raise nucleo.ErrorCaptura("La escena no tiene geometría de render: no se puede sondear")
    return BVHTree.FromPolygons(vertices, poligonos)


def preparar_render(escena, parametros, escala):
    """Cámara nueva, horizontal y nivel, y ajustes de render sin sorpresas."""
    render = escena.render
    if parametros.get("motor"):
        try:
            render.engine = parametros["motor"]
        except TypeError as error:
            raise nucleo.ErrorCaptura("Blender no admite el motor %s: %s" % (parametros["motor"], error))
    render.resolution_x = parametros["resolucion"]["ancho"]
    render.resolution_y = parametros["resolucion"]["alto"]
    render.resolution_percentage = 100
    render.use_border = False
    render.use_crop_to_border = False
    render.use_sequencer = False
    render.use_multiview = False
    render.use_file_extension = False
    if hasattr(render.image_settings, "media_type"):
        render.image_settings.media_type = "IMAGE"  # Blender 5: una escena de vídeo no admite JPEG
    render.image_settings.file_format = "JPEG"
    render.image_settings.color_mode = "RGB"
    render.image_settings.quality = 92
    camara = bpy.data.cameras.new("Captura")
    camara.sensor_fit = "HORIZONTAL"
    camara.angle = math.radians(parametros["fov"])
    camara.shift_x = 0.0
    camara.shift_y = 0.0
    camara.clip_start = 0.01 / escala
    camara.clip_end = 1000.0 / escala
    objeto = bpy.data.objects.new("Captura", camara)
    escena.collection.objects.link(objeto)
    escena.camera = objeto
    # Un marcador con cámara la cambiaría al renderizar.
    for marcador in escena.timeline_markers:
        marcador.camera = None
    return objeto


class Sonda:
    """Sondea la escena en metros. No usa el sentido de las normales: las
    escenas reales las traen giradas."""

    def __init__(self, bvh, altura, radio):
        self.bvh = bvh
        self.altura = altura
        self.radio = radio

    def rayo(self, origen, direccion, largo=LARGO_MAXIMO):
        return self.bvh.ray_cast(Vector(origen), Vector(direccion), largo)[0]

    def suelo(self, x, y, desde):
        """Altura del suelo bajo (x, y), lanzando hacia abajo, o None."""
        golpe = self.rayo((x, y, desde), (0, 0, -1))
        return None if golpe is None else golpe.z

    def suelo_sin_referencia(self, x, y):
        """Superficie más baja con altura libre para la cámara: sin una
        altura de partida, el primer impacto desde arriba sería el tejado."""
        encontrado = None
        z = LARGO_MAXIMO / 2
        for _ in range(1000):
            golpe = self.suelo(x, y, z)
            if golpe is None:
                break
            if not self.rayo((x, y, golpe + 0.02), (0, 0, 1), self.altura + 0.08):
                encontrado = golpe
            z = golpe - 0.001
        return encontrado

    def libre(self, ax, ay, bx, by, piso):
        """Paso libre para un cuerpo de radio entre dos puntos: rayos
        horizontales a varias alturas, verticales a lo largo del trayecto
        (tableros finos) y espacio alrededor del destino."""
        largo = math.hypot(bx - ax, by - ay)
        dx, dy = (bx - ax) / largo, (by - ay) / largo
        alturas = [h for h in ALTURAS_RAYO if h < self.altura] + [self.altura]
        techo = self.altura + 0.1
        bajo = min(ALTURAS_RAYO[0], self.altura / 2)
        pasos = max(1, math.ceil(largo / PASO_VERTICAL))
        for desvio in (-self.radio, 0.0, self.radio):
            ox, oy = ax - dy * desvio, ay + dx * desvio
            for h in alturas:
                if self.rayo((ox, oy, piso + h), (dx, dy, 0), largo + 0.02):
                    return False
            for paso in range(1, pasos + 1):
                avance = largo * paso / pasos
                origen = (ox + dx * avance, oy + dy * avance, piso + techo)
                if self.rayo(origen, (0, 0, -1), techo - bajo):
                    return False
        for h in alturas:
            for octavo in range(8):
                angulo = math.pi * octavo / 4
                if self.rayo((bx, by, piso + h), (math.cos(angulo), math.sin(angulo), 0), self.radio):
                    return False
        return True


def buscar_inicio(escena, parametros, sonda, escala):
    """Punto inicial (x, y, suelo) en metros de la escena."""
    camara = escena.camera.matrix_world.translation * escala if escena.camera else None
    inicio = parametros.get("inicio")
    if inicio is None:
        if camara is None:
            raise nucleo.ErrorCaptura("La escena no tiene cámara activa: indica el punto inicial con --inicio")
        inicio = {"x": camara.x, "y": camara.y}
    x, y = inicio["x"], inicio["y"]
    if inicio.get("z") is not None:
        # Con z a ras de suelo el rayo debe partir un poco por encima.
        piso = sonda.suelo(x, y, inicio["z"] + 0.1)
    elif camara is not None:
        piso = sonda.suelo(x, y, camara.z)
    else:
        piso = sonda.suelo_sin_referencia(x, y)
    if piso is None:
        raise nucleo.ErrorCaptura("No hay suelo bajo el punto inicial: ajusta --inicio o la cámara")
    return x, y, piso


def capturar():
    parametros = leer_parametros()
    escena = bpy.context.scene
    if bpy.app.version < (4, 2):
        raise nucleo.ErrorCaptura("Se necesita Blender 4.2 o superior")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", DeprecationWarning)
        arboles = [getattr(escena, "compositing_node_group", None), getattr(escena, "node_tree", None)]
    for arbol in arboles:
        silenciar_salidas(arbol)

    # Todo se sondea en metros; solo la cámara vuelve a unidades de la escena.
    escala = escena.unit_settings.scale_length or 1.0
    altura = parametros["altura"]
    distancia = parametros["distancia"]
    sonda = Sonda(construir_bvh(escala), altura, parametros["radio"])
    sx, sy, piso_inicio = buscar_inicio(escena, parametros, sonda, escala)

    def suelo(x, y):
        return sonda.suelo(sx + x, sy + y, piso_inicio + altura)

    def libre(x1, y1, x2, y2):
        return sonda.libre(sx + x1, sy + y1, sx + x2, sy + y2, piso_inicio)

    # La zona llega en coordenadas de la escena; el núcleo la quiere
    # relativa al inicio.
    zona = parametros.get("zona")
    if zona is not None:
        zona = (zona["x1"] - sx, zona["y1"] - sy, zona["x2"] - sx, zona["y2"] - sy)

    if parametros.get("simular"):
        informe = nucleo.contar(suelo, libre, distancia=distancia, zona=zona)
        xmin, ymin, xmax, ymax = informe["extension"]
        informe["extension"] = (sx + xmin, sy + ymin, sx + xmax, sy + ymax)
        return {
            "simulacion": informe,
            "intermedias": parametros.get("intermedias"),
            "maximo": parametros["max_posiciones"],
        }

    posiciones = nucleo.recorrer(
        suelo, libre, distancia=distancia,
        max_posiciones=parametros["max_posiciones"],
        zona=zona,
    )
    camara = preparar_render(escena, parametros, escala)
    rumbos = list(nucleo.RUMBOS) + (list(nucleo.RUMBOS_INTERMEDIOS) if parametros.get("intermedias") else [])
    total = len(posiciones) * len(rumbos)
    hechas = 0
    for posicion in posiciones:
        dx, dy = posicion["ix"] * distancia, posicion["iy"] * distancia
        lugar = Vector((sx + dx, sy + dy, suelo(dx, dy) + altura)) / escala
        for rumbo in rumbos:
            hechas += 1
            ruta = "vistas/%s-%d.jpg" % (posicion["id"], rumbo)
            print("Captura %d/%d: %s" % (hechas, total, ruta), flush=True)
            camara.location = lugar
            camara.rotation_euler = (math.pi / 2, 0, -math.radians(rumbo))
            escena.render.filepath = os.path.join(parametros["salida"], ruta)
            bpy.ops.render.render(write_still=True)
    manifiesto = nucleo.construir_manifiesto(
        posiciones, parametros["titulo"], rumbo=parametros["rumbo"],
        intermedias=parametros.get("intermedias"), distancia=distancia,
    )
    # El manifiesto se escribe al final: si la captura se interrumpe, la
    # carpeta no parece completa.
    with open(os.path.join(parametros["salida"], "escenario.json"), "w", encoding="utf-8") as fichero:
        json.dump(manifiesto, fichero, ensure_ascii=False, indent=2)
    return {"posiciones": len(posiciones), "imagenes": total}


def principal():
    try:
        resultado = capturar()
    except nucleo.ErrorCaptura as error:
        print("Error: %s" % error, file=sys.stderr)
        return 1
    if "simulacion" in resultado:
        informe = resultado["simulacion"]
        imagenes = informe["total"] * (8 if resultado["intermedias"] else 4)
        print("Posiciones detectadas: %d" % informe["total"])
        print("Imágenes a capturar: %d" % imagenes)
        xmin, ymin, xmax, ymax = informe["extension"]
        print("Extensión: x de %.2f a %.2f, y de %.2f a %.2f (metros de la escena)" % (xmin, xmax, ymin, ymax))
        if informe["tope"]:
            print(
                "Aviso: se alcanzó el tope de seguridad de %d posiciones; el recuento real puede ser mayor."
                % nucleo.TOPE_SEGURIDAD
            )
        elif informe["total"] > resultado["maximo"]:
            print(
                "Aviso: la captura se negaría con el límite actual de %d posiciones. Aumenta --distancia, "
                "limita la zona con --zona o sube --max-posiciones." % resultado["maximo"]
            )
    else:
        print("Posiciones capturadas: %d" % resultado["posiciones"])
    return 0


if __name__ == "__main__":
    sys.exit(principal())
