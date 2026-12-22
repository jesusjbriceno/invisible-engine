import { imagenDe, resolver, seleccionar } from "./motor.js";
                                                          

const ACCIONES           = ["girarIzq", "girarDer", "avanzar", "retroceder", "pasoIzq", "pasoDer"];

                         
             
                                                      
                   
                                                      
                 
 

                       
                 
              
              
                
                                      
                
                                                                                 
                      
 

/** Lo que aporta la interfaz. El controlador no toca el DOM. */
                                     
                                        
                                                                                   
                                         
                                                                   
                                                         
                                  
                         
 

                                                                    

export function crearControlador                      (escenario           , interfaz                    ) {
  let pose       = { ...escenario.inicio };
  let ocupado = true, error = false;

  const estado = ()         => ({ pose: { ...pose }, ocupado, error });
  const notificar = () => interfaz.alCambiar(estado());

  function destino(accion        )                   {
    const resultado = resolver(escenario, pose, accion);
    return resultado.tipo === "permitido" ? resultado.destino : undefined;
  }

  function planear(hasta      ) {
    const { destino: vista, intermedia } = seleccionar(escenario, pose, hasta);
    return { vista, intermedia: interfaz.intermedias() ? intermedia : undefined };
  }

  /** Adelanta la carga de los destinos posibles; sus fallos se tratan al dar el paso. */
  function precargar() {
    for (const accion of ACCIONES) {
      const hasta = destino(accion);
      if (!hasta) continue;
      const { vista, intermedia } = planear(hasta);
      for (const src of [vista, intermedia]) if (src) void interfaz.cargar(src).catch(() => {});
    }
  }

  return {
    get estado() { return estado(); },
    destino,
    precargar,

    /** Muestra la vista inicial. Si falla, el visor queda sin habilitar. */
    async iniciar()                {
      notificar();
      await interfaz.mostrar(imagenDe(escenario, pose));
      ocupado = false;
      notificar();
      precargar();
    },

    /** Nunca rechaza por un fallo de carga o de animación: conserva la pose y devuelve «fallida». */
    async actuar(accion        , contexto           )                           {
      const hasta = ocupado ? undefined : destino(accion);
      if (!hasta) return "ignorada";
      ocupado = true;
      error = false;
      notificar();
      let resultado                  = "completada";
      try {
        const { vista, intermedia } = planear(hasta);
        await interfaz.cargar(vista);
        if (intermedia) await interfaz.cargar(intermedia);
        await interfaz.animar(
          { accion, desde: { ...pose }, hasta: { ...hasta }, giro: hasta.rumbo !== pose.rumbo, vista, intermedia }, contexto);
        pose = hasta;
      } catch {
        error = true;
        resultado = "fallida";
        void interfaz.mostrar(imagenDe(escenario, pose)).catch(() => {});
      }
      ocupado = false;
      notificar();
      precargar();
      return resultado;
    }
  };
}
