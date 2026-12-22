"""Pruebas del núcleo de recorrido, sin Blender.

Se ejecutan con: python3 -m unittest discover -s tests/blender
La envoltura de Node (tests/blender-nucleo.test.mjs) las lanza dentro de
`npm test` y las omite con un aviso si python3 no está disponible.
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "blender"))

from nucleo import (  # noqa: E402
    ErrorCaptura,
    TOLERANCIA_SUELO,
    construir_manifiesto,
    contar,
    recorrer,
)

# Interior de la sala del spike: suelo de x,y en [0, 4], columna en (2, 2).
COLUMNA = (2, 2)


def dentro(x, y):
    return 0 <= x <= 4 and 0 <= y <= 4


def suelo_sala(x, y):
    return 0.0 if dentro(x, y) else None


def libre_sala(x1, y1, x2, y2):
    if not (dentro(x1, y1) and dentro(x2, y2)):
        return False
    return (round(x1), round(y1)) != COLUMNA and (round(x2), round(y2)) != COLUMNA


class PruebaRecorrido(unittest.TestCase):
    def celdas(self, posiciones):
        return {(p["ix"], p["iy"]) for p in posiciones}

    def test_columna_excluida_con_24_posiciones_y_72_enlaces(self):
        posiciones = recorrer(suelo_sala, libre_sala, distancia=1.0)
        self.assertEqual(len(posiciones), 24)
        self.assertEqual(sum(len(p["salidas"]) for p in posiciones), 72)
        self.assertNotIn((2, 2), self.celdas(posiciones))

    def test_pared_entre_celdas_deja_una_posicion_aislada(self):
        # Decisión documentada: un punto inicial aislado se acepta y produce
        # una visita de una sola posición sin salidas.
        posiciones = recorrer(suelo_sala, lambda *argumentos: False, distancia=1.0)
        self.assertEqual(len(posiciones), 1)
        manifiesto = construir_manifiesto(posiciones, titulo="Aislada")
        self.assertEqual(manifiesto["nodos"]["n0"]["salidas"], {})

    def test_inicio_invalido_sin_suelo(self):
        with self.assertRaises(ErrorCaptura) as captura:
            recorrer(lambda x, y: None, lambda *argumentos: True)
        self.assertIn("suelo", str(captura.exception))

    def test_escalón_de_suelo_excluye_al_vecino(self):
        suelo = lambda x, y: 0.4 if (round(x), round(y)) == (1, 0) else 0.0
        posiciones = recorrer(suelo, libre_sala, distancia=1.0)
        self.assertEqual(len(posiciones), 23)
        self.assertNotIn((1, 0), self.celdas(posiciones))
        self.assertNotIn((2, 2), self.celdas(posiciones))

    def test_tolerancia_de_suelo(self):
        # Un desnivel menor que la tolerancia se acepta; mayor, se rechaza.
        suelo = lambda x, y: 0.9 * TOLERANCIA_SUELO if (round(x), round(y)) == (1, 0) else 0.0
        self.assertIn((1, 0), self.celdas(recorrer(suelo, libre_sala)))
        suelo = lambda x, y: 1.1 * TOLERANCIA_SUELO if (round(x), round(y)) == (1, 0) else 0.0
        self.assertNotIn((1, 0), self.celdas(recorrer(suelo, libre_sala)))

    def test_limite_de_posiciones_superado(self):
        with self.assertRaises(ErrorCaptura) as captura:
            recorrer(lambda x, y: 0.0, lambda *argumentos: True, max_posiciones=5)
        self.assertIn("Demasiadas posiciones", str(captura.exception))
        self.assertIn("distancia", str(captura.exception))

    def test_distancia_decimal_con_alineación_exacta(self):
        # Sala de 1 por 1: 11 por 11 posiciones separadas 10 cm.
        cabe = lambda x, y: -0.01 <= x <= 1.01 and -0.01 <= y <= 1.01
        posiciones = recorrer(lambda x, y: 0.0, lambda x1, y1, x2, y2: cabe(x2, y2), distancia=0.1)
        self.assertEqual(len(posiciones), 121)
        manifiesto = construir_manifiesto(posiciones, titulo="Decimal", distancia=0.1)
        coordenadas = {}
        for posicion in posiciones:
            xy = manifiesto["nodos"][posicion["id"]]["xy"]
            self.assertEqual(xy[1], posicion["iy"] * 0.1)
            if posicion["ix"] in coordenadas:
                self.assertEqual(coordenadas[posicion["ix"]], xy[0])
            coordenadas[posicion["ix"]] = xy[0]

    def test_sondea_en_metros_y_no_en_índices(self):
        # Con pasos de 2 m la sala de 4 por 4 solo tiene 3 por 3 puntos,
        # menos la columna central.
        posiciones = recorrer(suelo_sala, libre_sala, distancia=2.0)
        self.assertEqual(len(posiciones), 8)
        self.assertEqual(sum(len(p["salidas"]) for p in posiciones), 16)
        self.assertNotIn((1, 1), self.celdas(posiciones))
        self.assertEqual(contar(suelo_sala, libre_sala, distancia=2.0)["extension"], (0.0, 0.0, 4.0, 4.0))

    def test_enlaces_dirigidos(self):
        # Solo el paso al este desde (0, 0) es libre: la vuelta no existe.
        def libre(x1, y1, x2, y2):
            if not (dentro(x1, y1) and dentro(x2, y2)):
                return False
            return (round(x1), round(y1)) == (0, 0) and (round(x2), round(y2)) == (1, 0)

        posiciones = recorrer(suelo_sala, libre, distancia=1.0)
        salidas = {p["id"]: p["salidas"] for p in posiciones}
        self.assertEqual(salidas["n0"], {90: "n1"})
        self.assertEqual(salidas["n1"], {})

    def test_zona_recorta_el_recorrido_y_admite_esquinas_en_cualquier_orden(self):
        posiciones = recorrer(suelo_sala, libre_sala, zona=(0, 0, 2, 2))
        self.assertEqual(len(posiciones), 8)
        for p in posiciones:
            self.assertLessEqual(p["ix"], 2)
            self.assertLessEqual(p["iy"], 2)
        # Esquinas en cualquier orden: misma zona.
        self.assertEqual(len(recorrer(suelo_sala, libre_sala, zona=(2, 2, 0, 0))), 8)

    def test_zona_inclusive_y_inicio_fuera_falla(self):
        # El borde inclusive se admite: con zona desde x=0 el inicio entra.
        self.assertIn((0, 0), self.celdas(recorrer(suelo_sala, libre_sala, zona=(0, 0, 1, 1))))
        with self.assertRaises(ErrorCaptura) as captura:
            recorrer(suelo_sala, libre_sala, zona=(1, 1, 4, 4))
        self.assertIn("fuera de la zona", str(captura.exception))

    def test_manifiesto_v1(self):
        posiciones = recorrer(suelo_sala, libre_sala, distancia=1.0)
        manifiesto = construir_manifiesto(posiciones, titulo="Sala", rumbo=90, intermedias=True)
        self.assertEqual(manifiesto["version"], 1)
        self.assertEqual(manifiesto["inicio"], {"nodo": "n0", "rumbo": 90})
        n0 = manifiesto["nodos"]["n0"]
        self.assertEqual(n0["nombre"], "Posición 1")
        self.assertEqual(n0["xy"], [0, 0])
        self.assertEqual(n0["vistas"]["0"], "vistas/n0-0.jpg")
        self.assertEqual(n0["vistas"]["90"], "vistas/n0-90.jpg")
        self.assertEqual(set(n0["vistas"]), {"0", "90", "180", "270"})
        self.assertEqual(set(n0["intermedias"]), {"45", "135", "225", "315"})
        for destino in n0["salidas"].values():
            self.assertIn(destino, manifiesto["nodos"])

    def test_manifiesto_sin_intermedias_omita_la_clave(self):
        manifiesto = construir_manifiesto(recorrer(suelo_sala, libre_sala), titulo="Sala")
        self.assertNotIn("intermedias", manifiesto["nodos"]["n0"])

    def test_manifiesto_rechaza_titulo_vacío_y_rumbo_ajeno(self):
        posiciones = recorrer(suelo_sala, libre_sala)
        with self.assertRaises(ErrorCaptura):
            construir_manifiesto(posiciones, titulo="  ")
        with self.assertRaises(ErrorCaptura):
            construir_manifiesto(posiciones, titulo="Sala", rumbo=45)


if __name__ == "__main__":
    unittest.main()
