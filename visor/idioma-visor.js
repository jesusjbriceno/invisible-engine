// Traducciones que solo usa el visor 3D. Se añaden al mismo mecanismo de
// idioma del visor sin tocar el adaptador clásico de Studio.
import { INGLES } from "./idioma.js";

export const TRADUCCIONES_VISOR                         = {
  "Cargando escena 3D…": "Loading 3D scene…",
  "Cargando escena 3D… {porcentaje}%": "Loading 3D scene… {porcentaje}%",
  "Este navegador no tiene WebGL y no puede mostrar la escena 3D.": "This browser has no WebGL and cannot show the 3D scene.",
  "No se pudo cargar el modelo 3D. Comprueba la conexión y vuelve a intentarlo.": "The 3D model could not be loaded. Check your connection and try again.",
  "Una escena 3D no se puede abrir solo con el JSON: necesita también su modelo.": "A 3D scene cannot be opened from its JSON alone: it also needs its model.",
  "Se ha perdido el contexto de WebGL. Esperando a que se recupere…": "The WebGL context was lost. Waiting for it to recover…",
  "Escenario inválido: debe ser un objeto": "Invalid scenario: it must be an object",
  "Campo camara.altura inválido": "Invalid field camara.altura",
  "Campo camara.fov inválido": "Invalid field camara.fov",
  "Campo ambiente.color inválido": "Invalid field ambiente.color",
  "Campo ambiente.intensidad inválido": "Invalid field ambiente.intensidad",
  "Campo ambiente.exposicion inválido": "Invalid field ambiente.exposicion",
  "Demasiadas luces: máximo {n}": "Too many lights: maximum {n}",
  "Luz inválida: debe ser un objeto": "Invalid light: it must be an object",
  "Tipo de luz desconocido: {tipo}": "Unknown light type: {tipo}",
  "Luz inválida: campo {campo}": "Invalid light: field {campo}",
  "URL no permitida en modelo": "URL not allowed in model"
};

Object.assign(INGLES, TRADUCCIONES_VISOR);
