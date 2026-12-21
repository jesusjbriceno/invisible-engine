# Laboratorio

Experimentos de la prueba de concepto que dieron lugar al visor. La [memoria del laboratorio](../docs/laboratorio.md) recoge las decisiones de cada ensayo. Se conservan como referencia y no forman parte del visor distribuido.

| Carpeta | Ensayo |
| --- | --- |
| `00-paquetes` | Visitas empaquetadas en un único HTML de la sala original y la galería verde. |
| `01-sala` | Primera sala con tres posiciones y vistas SVG. |
| `02-lateral` | Paso lateral conservando el rumbo. |
| `03-giros` | Giros con vistas intermedias. |
| `04-sala` | Sala completa generada desde coordenadas. `exportar-vistas.mjs` regenera los SVG de `visor/escenarios/sala`. |
| `05-fotos` | Primer recorrido fotográfico. `empaquetar.mjs` genera un HTML autónomo. |
| `06-bifurcacion` | Bifurcación con fotografías. |
| `07-bucle` | Bucle cerrado con fotografías. |

Las fotografías de 05–07 y los HTML empaquetados que las contienen son privados y Git los ignora. Para regenerarlos hay que colocar las fotos en la carpeta `vistas/` de cada ensayo.
