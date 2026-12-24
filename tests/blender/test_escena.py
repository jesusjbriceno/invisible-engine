"""Pruebas de las conversiones puras de escena v2, sin Blender.

Se ejecutan con: python3 -m unittest discover -s tests/blender
"""

import math
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "blender"))

import escena  # noqa: E402
import nucleo  # noqa: E402
from nucleo import ErrorCaptura  # noqa: E402


def cerca(a, b, margen=1e-9):
    return abs(a - b) <= margen


class PruebaCoordenadas(unittest.TestCase):
    def test_a_gltf_convierte_eje_vertical_de_blender_a_y_de_three(self):
        # Blender: X este, Y norte, Z arriba. glTF/three: X este, Y arriba, Z sur.
        self.assertEqual(escena.a_gltf((1, 2, 3)), [1, 3, -2])

    def test_metros_relativos_y_encuadre_gltf_comparten_la_misma_matriz(self):
        # Un punto en BU (escala 0,01) se pasa a metros relativos al inicio.
        metro = escena.a_metros_relativos((500, -200, 25), 0.01, (4, -2, 0))
        self.assertEqual(metro, [1, 0, 0.25])
        self.assertEqual(escena.a_gltf(metro), [1, 0.25, 0])
        self.assertEqual(escena.encuadre_gltf(0.01, (4, -2, 0)),
                         {"escala": 0.01, "posicion": [-4, 0, -2]})

    def test_limite_por_defecto_de_conversion_cabe_en_el_tope_de_seguridad(self):
        self.assertLessEqual(2000, nucleo.TOPE_SEGURIDAD)
        self.assertGreater(nucleo.TOPE_SEGURIDAD, 2000)

    def test_identidad_de_luz_mira_hacia_abajo_en_gltf(self):
        # En Blender una luz sin girar apunta a -Z; en glTF debe apuntar a -Y.
        quaternion = escena.cuaternion_a_gltf([0, 0, 0, 1])
        direccion = escena.rotar_vector(quaternion, (0, 0, -1))
        self.assertTrue(cerca(direccion[0], 0))
        self.assertTrue(cerca(direccion[1], -1))
        self.assertTrue(cerca(direccion[2], 0))

    def test_cuaternion_conserva_giro_alrededor_del_eje_vertical(self):
        # Giro de 90 grados en Z de Blender: -Z local sigue apuntando abajo.
        s = math.sqrt(0.5)
        quaternion = escena.cuaternion_a_gltf([0, 0, s, s])
        direccion = escena.rotar_vector(quaternion, (0, 0, -1))
        self.assertTrue(cerca(direccion[1], -1))

    def test_giro_de_90_grados_en_x_apunta_al_norte_o_sur(self):
        # Rotar la luz 90 grados sobre X en Blender: -Z local pasa a +Y (norte)
        # y el norte de Blender es -Z en three.
        s = math.sqrt(0.5)
        quaternion = escena.cuaternion_a_gltf([s, 0, 0, s])
        direccion = escena.rotar_vector(quaternion, (0, 0, -1))
        self.assertTrue(cerca(direccion[0], 0, 1e-9))
        self.assertTrue(cerca(direccion[1], 0, 1e-9))
        self.assertTrue(cerca(direccion[2], -1, 1e-9))


class PruebaLuces(unittest.TestCase):
    def test_sol_direccion_irradiancia_y_color(self):
        luz = escena.construir_luz("sol", rotacion=[0, 0, 0, 1], color=(1, 0.5, 0.25), energia=3)
        self.assertEqual(luz["tipo"], "sol")
        self.assertTrue(cerca(luz["direccion"][1], -1))
        self.assertEqual(luz["color"], [1, 0.5, 0.25])
        self.assertEqual(luz["intensidad"], 3)

    def test_area_convierte_energia_a_radiancia_y_conserva_orientacion(self):
        luz = escena.construir_luz(
            "area", posicion=(1, 2, 3), rotacion=[0, 0, 0, 1],
            color=(1, 1, 1), energia=10, ancho=2, alto=1,
        )
        self.assertEqual(luz["tipo"], "area")
        self.assertEqual(luz["posicion"], [1, 3, -2])
        self.assertEqual(len(luz["orientacion"]), 4)
        self.assertTrue(cerca(luz["intensidad"], 10 / (math.pi * 2 * 1)))
        self.assertEqual(luz["ancho"], 2)
        self.assertEqual(luz["alto"], 1)

    def test_area_sin_normalizar_escala_la_potencia_por_el_area_de_la_fuente(self):
        normal = escena.construir_luz("area", energia=100, ancho=2, alto=2, normalizada=True)
        suelta = escena.construir_luz(
            "area", energia=100, ancho=2, alto=2, normalizada=False, area_fuente=4,
        )
        self.assertTrue(cerca(suelta["intensidad"], 4 * normal["intensidad"]))
        self.assertTrue(cerca(suelta["intensidad"], 100 / math.pi))
        disco = escena.construir_luz(
            "area", energia=100, ancho=2, alto=2, normalizada=False, area_fuente=math.pi,
        )
        self.assertTrue(cerca(disco["intensidad"], 25))
        disco_normalizado = escena.construir_luz("area", energia=100, ancho=2, alto=2, normalizada=True)
        self.assertTrue(cerca(disco_normalizado["intensidad"] * math.pi * 4, 100))

    def test_punto_usa_la_potencia_entre_cuatro_pi(self):
        luz = escena.construir_luz("punto", posicion=(0, 3, 0), color=(1, 1, 1), energia=10)
        self.assertEqual(luz["posicion"], [0, 0, -3])
        self.assertTrue(cerca(luz["intensidad"], 10 / (4 * math.pi)))

    def test_foco_convierte_cono_completo_a_semiangulo_y_limita(self):
        luz = escena.construir_luz(
            "foco", posicion=(0, 3, 0), rotacion=[0, 0, 0, 1],
            color=(1, 1, 1), energia=10, angulo=math.pi, penumbra=0.25,
        )
        self.assertEqual(luz["tipo"], "foco")
        self.assertTrue(cerca(luz["intensidad"], 10 / (4 * math.pi)))
        self.assertTrue(cerca(luz["angulo"], math.pi / 2))
        self.assertEqual(luz["penumbra"], 0.25)
        self.assertTrue(cerca(luz["direccion"][1], -1))

    def test_angulo_y_penumbra_se_limitan_al_rango_valido(self):
        luz = escena.construir_luz("foco", energia=1, angulo=-1, penumbra=4)
        self.assertEqual(luz["angulo"], 0)
        self.assertEqual(luz["penumbra"], 1)

    def test_tipo_de_luz_desconocido_es_error_claro(self):
        with self.assertRaises(ErrorCaptura) as captura:
            escena.construir_luz("disco", energia=1)
        self.assertIn("Tipo de luz desconocido", str(captura.exception))

    def test_ambiente_convierte_color_lineal_e_intensidad(self):
        ambiente = escena.construir_ambiente((0.42, 0.66, 1, 1), 1, 0)
        self.assertEqual(ambiente, {"color": [0.42, 0.66, 1], "intensidad": 1, "exposicion": 0})


class PruebaEscenarioV2(unittest.TestCase):
    def posiciones(self):
        return [
            {"id": "n0", "ix": 0, "iy": 0, "salidas": {90: "n1"}},
            {"id": "n1", "ix": 1, "iy": 0, "salidas": {270: "n0"}},
        ]

    def test_nodos_usan_identificadores_p_xy_sin_vistas_y_salidas_dirigidas(self):
        nodos = escena.construir_nodos_v2(self.posiciones(), distancia=1.5)
        self.assertEqual(list(nodos), ["p0", "p1"])
        self.assertEqual(nodos["p0"]["xy"], [0.0, 0.0])
        self.assertEqual(nodos["p0"]["salidas"], {"90": "p1"})
        self.assertEqual(nodos["p1"]["xy"], [1.5, 0.0])
        self.assertEqual(nodos["p1"]["salidas"], {"270": "p0"})
        self.assertNotIn("vistas", nodos["p0"])
        self.assertEqual(nodos["p0"]["nombre"], "Posición 1")

    def test_escenario_contiene_todos_los_campos_del_contrato(self):
        luces = [escena.construir_luz("sol", energia=3)]
        escenario = escena.construir_escenario_v2(
            self.posiciones(), titulo="Instituto", rumbo=0, modelo="escena.glb",
            camara={"altura": 1.6, "fov": 100},
            ambiente={"color": [0.42, 0.66, 1], "intensidad": 1, "exposicion": 0},
            luces=luces, distancia=1.5,
        )
        self.assertEqual(escenario["version"], 2)
        self.assertEqual(escenario["titulo"], "Instituto")
        self.assertEqual(escenario["inicio"], {"nodo": "p0", "rumbo": 0})
        self.assertEqual(escenario["modelo"], "escena.glb")
        self.assertEqual(escenario["camara"], {"altura": 1.6, "fov": 100})
        self.assertEqual(escenario["ambiente"]["color"], [0.42, 0.66, 1])
        self.assertEqual(escenario["luces"], luces)
        self.assertEqual(set(escenario["nodos"]), {"p0", "p1"})

    def test_titulo_vacio_o_rumbo_ajeno_son_error(self):
        with self.assertRaises(ErrorCaptura):
            escena.construir_escenario_v2(self.posiciones(), titulo=" ", rumbo=0, modelo="escena.glb",
                                         camara={"altura": 1.6, "fov": 100},
                                         ambiente={"color": [0, 0, 0], "intensidad": 0, "exposicion": 0},
                                         luces=[])
        with self.assertRaises(ErrorCaptura):
            escena.construir_escenario_v2(self.posiciones(), titulo="Sala", rumbo=45, modelo="escena.glb",
                                         camara={"altura": 1.6, "fov": 100},
                                         ambiente={"color": [0, 0, 0], "intensidad": 0, "exposicion": 0},
                                         luces=[])


if __name__ == "__main__":
    unittest.main()
