"""Genera un manifiesto de ejemplo con el núcleo y lo imprime como JSON.

Lo usa tests/blender-nucleo.test.mjs para comprobar que el manifiesto del
núcleo lo acepta `preparar` del motor del visor. Parámetros opcionales:
distancia y máximo de posiciones.
"""

import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "blender"))

import nucleo  # noqa: E402

COLUMNA = (2, 2)


def dentro(x, y):
    return 0 <= x <= 4 and 0 <= y <= 4


def suelo_sala(x, y):
    return 0.0 if dentro(x, y) else None


def libre_sala(x1, y1, x2, y2):
    if not (dentro(x1, y1) and dentro(x2, y2)):
        return False
    return (round(x1), round(y1)) != COLUMNA and (round(x2), round(y2)) != COLUMNA


distancia = float(sys.argv[1]) if len(sys.argv) > 1 else 1.0
maximo = int(sys.argv[2]) if len(sys.argv) > 2 else 24
posiciones = nucleo.recorrer(suelo_sala, libre_sala, distancia=distancia, max_posiciones=maximo)
manifiesto = nucleo.construir_manifiesto(
    posiciones, titulo="Sala de prueba", rumbo=0, intermedias=False, distancia=distancia
)
print(json.dumps(manifiesto, ensure_ascii=False))
