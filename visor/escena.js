// Lógica pura de la escena 3D v2: pose de cámara, giros y luces.
// No usa three.js ni el DOM para poder probarla en Node.

                                                                 

                                               
                                             
                                                                                                             
                   
                                                                         
                                                                                                                                                     
                                                                          
                                                                                                                                
                                                                                                       
                              
             
                 
               
                 
                                          
                                                                     
                 
                                
                       
 

export const FACTOR_AMBIENTE = 0.3;

                                                            

                        
                                                                         
     
                   
                        
                                                    
                    
                   
                   
                         
     
                                                                          
     
                   
                        
                         
                        
                     
                       
                   
                         
      

const gradosARadianes = (grados        ) => grados * Math.PI / 180;

function normalizar(valor          )           {
  let largo = 0;
  for (const parte of valor) largo += parte * parte;
  largo = Math.sqrt(largo);
  return valor.map(parte => parte / largo);
}

function copiarColor(color       )        {
  return [color[0], color[1], color[2]];
}

/** Giro del plano: el norte es -Z y el este es +X en three.js. */
export function yawDeRumbo(rumbo        )         {
  return -gradosARadianes(rumbo);
}

export function posicionDe(escenario             , nodo        )          {
  const [x, y] = escenario.nodos[nodo].xy;
  return [x, escenario.camara.altura, y === 0 ? 0 : -y];
}

export function poseDe(escenario             , pose      )             {
  return { posicion: posicionDe(escenario, pose.nodo), yaw: yawDeRumbo(pose.rumbo) };
}

/** Diferencia angular con signo entre dos rumbos, en grados y por el camino corto. */
export function giroMasCorto(desde        , hasta        )         {
  const diferencia = ((hasta - desde) % 360 + 360) % 360;
  return diferencia > 180 ? diferencia - 360 : diferencia;
}

export function poseInterpolada(escenario             , desde      , hasta      , t        )             {
  const inicio = posicionDe(escenario, desde.nodo);
  const fin = posicionDe(escenario, hasta.nodo);
  const posicion          = [
    inicio[0] + (fin[0] - inicio[0]) * t,
    escenario.camara.altura,
    inicio[2] + (fin[2] - inicio[2]) * t
  ];
  const rumbo = desde.rumbo + giroMasCorto(desde.rumbo, hasta.rumbo) * t;
  return { posicion, yaw: yawDeRumbo(rumbo) };
}

/** Convierte el campo de visión horizontal del contrato al vertical de three.js. */
export function fovVertical(fovHorizontal        , aspecto        )         {
  if (!(aspecto > 0) || !Number.isFinite(aspecto)) throw new RangeError("Aspecto inválido");
  return 2 * Math.atan(Math.tan(gradosARadianes(fovHorizontal) / 2) / aspecto) * 180 / Math.PI;
}

export function mapearAmbiente(ambiente                         ) {
  return {
    color: copiarColor(ambiente.color),
    luzAmbiente: Math.PI * ambiente.intensidad * FACTOR_AMBIENTE,
    exposicion: 2 ** ambiente.exposicion
  };
}

export function mapearLuz(luz       )             {
  if (luz.tipo === "sol") {
    const direccion = normalizar(luz.direccion)           ;
    return { tipo: "sol", direccion, color: copiarColor(luz.color), intensidad: luz.intensidad };
  }
  if (luz.tipo === "area") {
    const orientacion = normalizar(luz.orientacion)                                    ;
    return {
      tipo: "area",
      posicion: [...luz.posicion]           ,
      orientacion,
      ancho: luz.ancho,
      alto: luz.alto,
      color: copiarColor(luz.color),
      intensidad: luz.intensidad
    };
  }
  if (luz.tipo === "punto") {
    return {
      tipo: "punto",
      posicion: [...luz.posicion]           ,
      color: copiarColor(luz.color),
      intensidad: luz.intensidad
    };
  }
  const direccion = normalizar(luz.direccion)           ;
  const objetivo          = [
    luz.posicion[0] + direccion[0],
    luz.posicion[1] + direccion[1],
    luz.posicion[2] + direccion[2]
  ];
  return {
    tipo: "foco",
    posicion: [...luz.posicion]           ,
    direccion,
    objetivo,
    angulo: luz.angulo,
    penumbra: luz.penumbra,
    color: copiarColor(luz.color),
    intensidad: luz.intensidad
  };
}

/** Índices de las luces de área más cercanas al visitante, ordenados por distancia. */
export function lucesAreaCercanas(
  posiciones           ,
  visitante         ,
  maximo        
)           {
  if (!(maximo > 0)) return [];
  const limite = Math.min(Math.floor(maximo), posiciones.length);
  return posiciones
    .map((posicion, indice) => {
      const dx = posicion[0] - visitante[0];
      const dy = posicion[1] - visitante[1];
      const dz = posicion[2] - visitante[2];
      return { indice, distancia: dx * dx + dy * dy + dz * dz };
    })
    .sort((a, b) => a.distancia - b.distancia || a.indice - b.indice)
    .slice(0, limite)
    .map(({ indice }) => indice);
}

const offsets = { avanzar: 0, pasoDer: 90, retroceder: 180, pasoIzq: 270 }         ;

/** Clave de pose para la interfaz del controlador; en v2 no hay imagen que cargar. */
export function vistaDe(escenario             , pose      )         {
  return pose.nodo + "/" + pose.rumbo;
}

export function resolverV2(escenario             , desde      , accion        )            {
  if (accion === "girarIzq" || accion === "girarDer") {
    const delta = accion === "girarDer" ? 90 : 270;
    return { tipo: "permitido", destino: { nodo: desde.nodo, rumbo: (desde.rumbo + delta) % 360          } };
  }
  const direccion = (desde.rumbo + offsets[accion]) % 360         ;
  const nodo = escenario.nodos[desde.nodo].salidas[direccion];
  if (nodo === undefined) return { tipo: "bloqueado" };
  return { tipo: "permitido", destino: { nodo, rumbo: desde.rumbo } };
}

export function seleccionarV2(escenario             , desde      , hasta      ) {
  return {
    origen: vistaDe(escenario, desde),
    destino: vistaDe(escenario, hasta),
    intermedia: undefined
  };
}
