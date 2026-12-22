# Controlador del visor

El visor se divide en tres piezas. Para cambiar el aspecto solo hace falta tocar la tercera.

| Archivo | Responsabilidad | Usa el DOM |
| --- | --- | --- |
| `visor/controlador.ts` | Posición, rumbo, acciones, carga, errores y precarga | No |
| `visor/cache.ts` | Conserva las últimas 32 vistas usadas | No |
| `visor/visor.ts` | Botones, teclado, gestos, animaciones, minimapa y cartelas | Sí |

## Conectar una interfaz

```ts
const controlador = crearControlador(escenario, {
  cargar: src => cache.obtener(src),  // deja la imagen lista
  mostrar: async src => { /* fija la vista sin animar y cancela lo que hubiera en curso */ },
  animar: async paso => { /* anima hasta paso.vista y termina con ella fija */ },
  alCambiar: estado => { /* repinta controles, textos y minimapa */ },
  intermedias: () => false            // true para girar pasando por la vista a 45°
});
await controlador.iniciar();
await controlador.actuar("avanzar");
```

- **Acciones:** `girarIzq`, `girarDer`, `avanzar`, `retroceder`, `pasoIzq` y `pasoDer`.
- **`estado`** contiene `pose`, `ocupado` y `error`. Es una copia: modificarla no mueve el visor.
- **`destino(accion)`** devuelve la pose de llegada, o `undefined` si el paso está bloqueado. Sirve para activar o desactivar botones.
- **`animar(paso)`** recibe `accion`, `desde`, `hasta`, `giro`, `vista` e `intermedia`, con las imágenes ya cargadas. El segundo argumento de `actuar` le llega sin cambios.
- **`precargar()`** se ejecuta tras cada paso. Llámalo también al cambiar lo que devuelve `intermedias`.

## Qué garantiza

- Una acción durante otra, o hacia un destino bloqueado, se ignora: `actuar` devuelve `ignorada`.
- La pose solo cambia cuando la animación termina: `completada`.
- Si falla la carga o la animación, la pose se conserva, se repone la vista con `mostrar` y se puede reintentar: `fallida`.
- Si falla la vista inicial, `iniciar` rechaza y el visor queda sin habilitar.

Es una interfaz interna: puede cambiar hasta que se publique un SDK.
