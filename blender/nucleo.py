"""Núcleo del recorrido para la captura desde Blender.

Solo biblioteca estándar: no importa bpy. Recibe las funciones de sondeo
como parámetros —altura de suelo bajo un punto y ruta libre entre dos
puntos—, de modo que se puede probar sin Blender y el adaptador conecta
los rayos reales de la escena.
"""

from collections import deque

# Variación máxima del suelo entre posiciones, en metros (documentada).
TOLERANCIA_SUELO = 0.05
MAX_POSICIONES_DEFECTO = 200

# Margen para comparar metros con decimales en el borde de la zona.
MARGEN = 1e-6

# Tope de seguridad para el recuento de --simular: un suelo infinito no
# debe colgar el recuento para nunca. Al alcanzarlo se avisa en el informe.
TOPE_SEGURIDAD = 20000

# +Y de Blender es norte.
RUMBOS = (0, 90, 180, 270)
RUMBOS_INTERMEDIOS = (45, 135, 225, 315)
VECTORES = {0: (0, 1), 90: (1, 0), 180: (0, -1), 270: (-1, 0)}


class ErrorCaptura(Exception):
    """Error claro de la captura, con mensaje en español para el usuario."""


def normalizar_zona(zona):
    """Acepta (x1, y1, x2, y2) con las esquinas en cualquier orden y devuelve
    (xmin, ymin, xmax, ymax), inclusive, en metros. None si no hay zona."""
    if zona is None:
        return None
    try:
        x1, y1, x2, y2 = zona
        return (min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2))
    except (TypeError, ValueError):
        raise ErrorCaptura("La zona debe ser cuatro números: x1, y1, x2, y2 en metros")


def _recorrer(suelo, libre, distancia, max_posiciones, zona, tope):
    """Recorrido en anchura común. Devuelve (posiciones, total, tope_alcanzado).

    Con max_posiciones None (modo informe de --simular) el límite no corta
    el recuento: solo lo corta el tope de seguridad, y se indica en el
    resultado.
    """
    limite = tope if max_posiciones is None else max_posiciones
    altura_inicio = suelo(0, 0)
    if altura_inicio is None:
        raise ErrorCaptura("El punto inicial no tiene suelo: elige otro --inicio dentro del escenario")
    if zona is not None and not (
        zona[0] - MARGEN <= 0 <= zona[2] + MARGEN and zona[1] - MARGEN <= 0 <= zona[3] + MARGEN
    ):
        raise ErrorCaptura("El punto inicial está fuera de la zona: ajusta --zona o --inicio")
    inicio = {"id": "n0", "ix": 0, "iy": 0, "salidas": {}}
    posiciones = [inicio]
    alcanzadas = {(0, 0): inicio}
    pendientes = deque([inicio])
    tope_alcanzado = False

    def fuera(ix, iy):
        if zona is None:
            return False
        x, y = ix * distancia, iy * distancia
        return not (zona[0] - MARGEN <= x <= zona[2] + MARGEN and zona[1] - MARGEN <= y <= zona[3] + MARGEN)

    def paso_libre(ix, iy, jx, jy):
        # Las celdas son índices; las funciones de sondeo trabajan en metros.
        return libre(ix * distancia, iy * distancia, jx * distancia, jy * distancia)

    while pendientes and not tope_alcanzado:
        actual = pendientes.popleft()
        ix, iy = actual["ix"], actual["iy"]
        for rumbo, (dx, dy) in VECTORES.items():
            destino = alcanzadas.get((ix + dx, iy + dy))
            if destino is not None:
                # Ya alcanzada por otro camino: basta enlazar si el trayecto
                # en este rumbo es libre (el suelo ya fue comprobado).
                if paso_libre(ix, iy, ix + dx, iy + dy):
                    actual["salidas"][rumbo] = destino["id"]
                continue
            if fuera(ix + dx, iy + dy) or not paso_libre(ix, iy, ix + dx, iy + dy):
                continue
            altura = suelo((ix + dx) * distancia, (iy + dy) * distancia)
            if altura is None or abs(altura - altura_inicio) > TOLERANCIA_SUELO:
                continue
            if len(posiciones) >= limite:
                if max_posiciones is None:
                    tope_alcanzado = True
                    break
                raise ErrorCaptura(
                    "Demasiadas posiciones: se supera el máximo de %d. Aumenta la distancia "
                    "entre posiciones (--distancia), limita la zona con --zona o sube el "
                    "límite (--max-posiciones)." % max_posiciones
                )
            nueva = {"id": "n%d" % len(posiciones), "ix": ix + dx, "iy": iy + dy, "salidas": {}}
            posiciones.append(nueva)
            alcanzadas[(ix + dx, iy + dy)] = nueva
            pendientes.append(nueva)
            actual["salidas"][rumbo] = nueva["id"]
    return posiciones, len(posiciones), tope_alcanzado


def recorrer(suelo, libre, distancia=1.0, max_posiciones=MAX_POSICIONES_DEFECTO, zona=None):
    """Recorre en anchura una cuadrícula cardinal desde (0, 0).

    Las funciones de sondeo reciben metros relativos al punto inicial.
    suelo(x, y) devuelve la altura del suelo bajo el punto, en metros, o
    None si no hay; libre(x1, y1, x2, y2) dice si el trayecto entre dos
    puntos es libre para un cuerpo de radio configurable. Los enlaces son
    dirigidos: se sondea cada rumbo por separado.

    Devuelve una lista de posiciones {"id", "ix", "iy", "salidas"} en orden
    de anchura, con identificadores estables n0, n1, … El manifiesto calcula
    los metros como índice × distancia, de modo que las posiciones
    alineadas comparten exactamente la misma coordenada.

    zona acota el recorrido al rectángulo x1, y1, x2, y2 (esquinas en
    cualquier orden, inclusive, en metros relativos al inicio): las posiciones fuera se
    descartan y el punto inicial debe quedar dentro.

    Un punto inicial sin suelo es un error. Un punto inicial aislado se
    acepta: produce una visita de una sola posición sin salidas (decisión
    documentada en docs/captura-blender.md).
    """
    if isinstance(distancia, bool) or not isinstance(distancia, (int, float)) or not distancia > 0:
        raise ErrorCaptura("La distancia entre posiciones debe ser un número mayor que cero")
    if isinstance(max_posiciones, bool) or not isinstance(max_posiciones, int) or max_posiciones < 1:
        raise ErrorCaptura("El límite de posiciones debe ser un número entero mayor que cero")
    posiciones, _, _ = _recorrer(
        suelo, libre, distancia, max_posiciones, normalizar_zona(zona), TOPE_SEGURIDAD
    )
    return posiciones


def contar(suelo, libre, distancia=1.0, zona=None):
    """Recuento para --simular, útil por encima del límite de la captura.

    Devuelve {"total", "extension", "tope"}: número real de posiciones
    alcanzables, extensión XY (xmin, ymin, xmax, ymax) en metros y si se
    alcanzó el tope de seguridad TOPE_SEGURIDAD.
    """
    if isinstance(distancia, bool) or not isinstance(distancia, (int, float)) or not distancia > 0:
        raise ErrorCaptura("La distancia entre posiciones debe ser un número mayor que cero")
    posiciones, total, tope = _recorrer(
        suelo, libre, distancia, None, normalizar_zona(zona), TOPE_SEGURIDAD
    )
    xs = [p["ix"] * distancia for p in posiciones]
    ys = [p["iy"] * distancia for p in posiciones]
    extension = (min(xs), min(ys), max(xs), max(ys)) if posiciones else (0.0, 0.0, 0.0, 0.0)
    return {"total": total, "extension": extension, "tope": tope}


def construir_manifiesto(posiciones, titulo, rumbo=0, intermedias=False, distancia=1.0):
    """Construye el manifiesto v1 con rutas de imagen relativas.

    Cada nodo declara sus cuatro vistas cardinales y, si se piden, las
    intermedias 45/135/225/315. Las imágenes se llaman vistas/<id>-<rumbo>.jpg.
    """
    if not isinstance(titulo, str) or not titulo.strip():
        raise ErrorCaptura("El título no puede quedar vacío")
    if rumbo not in RUMBOS:
        raise ErrorCaptura("El rumbo inicial debe ser 0, 90, 180 o 270")
    nodos = {}
    for posicion in posiciones:
        identificador = posicion["id"]
        nodo = {
            "nombre": "Posición %d" % (int(identificador[1:]) + 1),
            "xy": [posicion["ix"] * distancia, posicion["iy"] * distancia],
            "salidas": {str(r): destino for r, destino in posicion["salidas"].items()},
            "vistas": {str(r): "vistas/%s-%d.jpg" % (identificador, r) for r in RUMBOS},
        }
        if intermedias:
            nodo["intermedias"] = {
                str(r): "vistas/%s-%d.jpg" % (identificador, r) for r in RUMBOS_INTERMEDIOS
            }
        nodos[identificador] = nodo
    return {
        "version": 1,
        "titulo": titulo,
        "inicio": {"nodo": "n0", "rumbo": rumbo},
        "nodos": nodos,
    }
