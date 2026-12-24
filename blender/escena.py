# SPDX-FileCopyrightText: 2026 Jesús Briceño
# SPDX-License-Identifier: GPL-3.0-or-later
"""Conversiones puras de la escena v2: coordenadas, luces y manifiesto.

Solo biblioteca estándar y el núcleo: no importa bpy, de modo que se puede
probar sin Blender. El adaptador de Blender le pasa los valores en el marco
de Blender (metros, Z arriba) y estas funciones los dejan en el marco de
glTF/three.js (metros, Y arriba): X es este, Y es arriba y Z es sur.
"""

import math

import nucleo

RAIZ_CUATERNION = [-math.sqrt(0.5), 0.0, 0.0, math.sqrt(0.5)]  # giro de -90° en X
TIPOS_LUZ = ("sol", "area", "punto", "foco")


def _limpiar(valor):
    return 0.0 if valor == 0 else float(valor)


def a_gltf(vector):
    """Pasa un vector de Blender (Z arriba) a glTF/three.js (Y arriba)."""
    x, y, z = vector
    return [_limpiar(x), _limpiar(z), _limpiar(-y)]


def multiplicar_cuaterniones(a, b):
    """Multiplica dos cuaterniones [x, y, z, w]."""
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ]


def rotar_vector(cuaternion, vector):
    """Rota un vector con un cuaternión [x, y, z, w]."""
    x, y, z, w = cuaternion
    conjugado = [-x, -y, -z, w]
    vx, vy, vz = vector
    return multiplicar_cuaterniones(
        multiplicar_cuaterniones(cuaternion, [vx, vy, vz, 0.0]),
        conjugado,
    )[:3]


def cuaternion_a_gltf(cuaternion):
    """Pasa la rotación de Blender al marco de glTF/three.js.

    Un objeto sin girar en Blender tiene el giro de -90° en X respecto al
    marco de glTF, que es lo que convierte su -Z local en -Y (hacia abajo).
    """
    return multiplicar_cuaterniones(RAIZ_CUATERNION, cuaternion)


def _normalizar(vector):
    largo = math.sqrt(sum(c * c for c in vector))
    if largo == 0:
        return [0.0, 0.0, 0.0]
    return [_limpiar(c / largo) for c in vector]


def a_metros_relativos(punto, escala, origen):
    """Pasa un punto de la escena a metros relativos al origen del inicio."""
    x, y, z = punto
    ox, oy, oz = origen
    return [
        _limpiar(x * escala - ox),
        _limpiar(y * escala - oy),
        _limpiar(z * escala - oz),
    ]


def encuadre_gltf(escala, origen):
    """Transformación padre que lleva el GLB bruto al marco v2 (Y arriba)."""
    ox, oy, oz = origen
    return {
        "escala": float(escala),
        "posicion": [_limpiar(-ox), _limpiar(-oz), _limpiar(oy)],
    }


def construir_ambiente(color, intensidad, exposicion):
    """Ambiente v2 a partir del fondo lineal de Blender y la exposición."""
    return {
        "color": [_limpiar(c) for c in list(color)[:3]],
        "intensidad": float(intensidad),
        "exposicion": float(exposicion),
    }


def construir_luz(tipo, posicion=(0, 0, 0), rotacion=(0, 0, 0, 1), color=(1, 1, 1),
                  energia=0.0, ancho=0.0, alto=0.0, angulo=0.0, penumbra=0.0,
                  normalizada=True, area_fuente=None):
    """Construye una luz v2 con intensidad radiométrica lista para three.js.

    - sol: irradiancia (energía de Blender).
    - area: radiancia, potencia efectiva / (π · ancho · alto). Con
      normalizada=False la energía de Blender es por área y la potencia
      efectiva es energía · área de la forma original; discos y elipses se
      representan como rectángulos de igual potencia.
    - punto y foco: energía / (4π) (potencia entre el ángulo sólido total).
    - foco: el ángulo de Blender es el cono completo; se guarda el semángulo
      de three.js, limitado a [0, π/2], y la penumbra en [0, 1].
    """
    if tipo not in TIPOS_LUZ:
        raise nucleo.ErrorCaptura("Tipo de luz desconocido: %s" % tipo)
    color = [_limpiar(c) for c in list(color)[:3]]
    posicion_gltf = a_gltf(posicion)
    cuaternion = cuaternion_a_gltf(list(rotacion))
    direccion = _normalizar(rotar_vector(cuaternion, (0.0, 0.0, -1.0)))
    if tipo == "sol":
        return {
            "tipo": "sol",
            "direccion": direccion,
            "color": color,
            "intensidad": float(energia),
        }
    if tipo == "area":
        if not (ancho > 0 and alto > 0):
            raise nucleo.ErrorCaptura("El área de una luz debe ser mayor que cero")
        if not normalizada:
            area_fuente = float(ancho) * float(alto) if area_fuente is None else float(area_fuente)
            energia = float(energia) * area_fuente
        return {
            "tipo": "area",
            "posicion": posicion_gltf,
            "orientacion": [_limpiar(c) for c in cuaternion],
            "ancho": float(ancho),
            "alto": float(alto),
            "color": color,
            "intensidad": float(energia) / (math.pi * float(ancho) * float(alto)),
        }
    if tipo == "punto":
        return {
            "tipo": "punto",
            "posicion": posicion_gltf,
            "color": color,
            "intensidad": float(energia) / (4.0 * math.pi),
        }
    semiangulo = max(0.0, min(math.pi / 2.0, float(angulo) / 2.0))
    return {
        "tipo": "foco",
        "posicion": posicion_gltf,
        "direccion": direccion,
        "angulo": _limpiar(semiangulo),
        "penumbra": max(0.0, min(1.0, float(penumbra))),
        "color": color,
        "intensidad": float(energia) / (4.0 * math.pi),
    }


def construir_nodos_v2(posiciones, distancia=1.0, prefijo="p"):
    """Nodos v2: xy relativo al inicio en metros y salidas cardinales dirigidas."""
    nodos = {}
    for indice, posicion in enumerate(posiciones):
        origen = str(posicion["id"])
        sufijo = origen[1:] if origen.startswith("n") and origen[1:].isdigit() else str(indice)
        identificador = prefijo + sufijo
        salidas = {}
        for rumbo, destino in posicion["salidas"].items():
            destino = str(destino)
            sufijo_destino = destino[1:] if destino.startswith("n") else destino
            salidas[str(int(rumbo))] = prefijo + sufijo_destino
        nodos[identificador] = {
            "nombre": "Posición %d" % (int(sufijo) + 1 if sufijo.isdigit() else indice + 1),
            "xy": [posicion["ix"] * distancia, posicion["iy"] * distancia],
            "salidas": salidas,
        }
    return nodos


def construir_escenario_v2(posiciones, titulo, rumbo, modelo, camara, ambiente, luces,
                           distancia=1.0):
    """Manifiesto v2 completo a partir de posiciones, cámara, ambiente y luces."""
    if not isinstance(titulo, str) or not titulo.strip():
        raise nucleo.ErrorCaptura("El título no puede quedar vacío")
    if rumbo not in nucleo.RUMBOS:
        raise nucleo.ErrorCaptura("El rumbo inicial debe ser 0, 90, 180 o 270")
    if not isinstance(modelo, str) or not modelo.strip():
        raise nucleo.ErrorCaptura("El modelo no puede quedar vacío")
    nodos = construir_nodos_v2(posiciones, distancia=distancia)
    if "p0" not in nodos:
        raise nucleo.ErrorCaptura("El recorrido debe tener al menos una posición")
    return {
        "version": 2,
        "titulo": titulo,
        "inicio": {"nodo": "p0", "rumbo": rumbo},
        "modelo": modelo,
        "camara": {"altura": float(camara["altura"]), "fov": float(camara["fov"])},
        "ambiente": dict(ambiente),
        "luces": list(luces),
        "nodos": nodos,
    }
