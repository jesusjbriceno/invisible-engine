// La validación vive en visor/contrato-v2.ts para que el visor y los comandos
// en Node compartan una sola copia. Este módulo mantiene la ruta de importación
// que usan la conversión y las pruebas.
export {
  LIMITE_NODOS,
  LIMITE_LUCES,
  LIMITE_CARTELAS,
  validarEscenarioV2
} from "../../visor/contrato-v2.js";
