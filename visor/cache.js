// Un giro completo en una posición usa como máximo 24 vistas:
// 4 propias, 4 intermedias y 16 de posiciones vecinas.
export const LIMITE_VISTAS = 32;

                           
                          
                                   
                                                             
                             
 

/** Guarda las últimas vistas usadas y descarta la más antigua al superar el límite. */
export function crearCache   (cargar                             , limite = LIMITE_VISTAS)           {
  if (!Number.isInteger(limite) || limite < 1) throw new RangeError("Límite de caché inválido");
  // Map conserva el orden de inserción: la primera entrada es la usada hace más tiempo.
  const vistas = new Map                    ();
  return {
    get tamano() { return vistas.size; },
    obtener(src) {
      const guardada = vistas.get(src);
      if (guardada) {
        vistas.delete(src);
        vistas.set(src, guardada);
        return guardada;
      }
      const carga             = cargar(src).catch(error => {
        if (vistas.get(src) === carga) vistas.delete(src);
        throw error;
      });
      vistas.set(src, carga);
      if (vistas.size > limite) vistas.delete(vistas.keys().next().value );
      return carga;
    },
    async completar() { await Promise.all(vistas.values()); }
  };
}
