# Contribuir

Para reproducir un fallo indica navegador, escenario, nodo, rumbo, controles y resultado esperado. Utiliza recursos propios que puedas compartir. Evita adjuntar proyectos privados con fotografías embebidas.

Para cambios en el motor, modifica TypeScript, regenera los módulos con Node 24 y ejecuta las pruebas indicadas en el README. Incluye un caso de regresión cuando cambie la navegación. Describe cómo comprobar el resultado en los dos escenarios y cualquier cambio del formato.

Las aportaciones se publican con la [licencia del proyecto](README.md#licencia). Aporta solo material que puedas distribuir con ella.

## Flujo de trabajo (Git Flow)

`develop` es la rama de integración y `main` la de versiones estables.

- Crea las ramas `feature/*` desde `develop` y abre una PR hacia `develop`.
- Crea las ramas `release/x.y.z` desde `develop`; se fusionan en `main` y de vuelta en `develop`.
- Crea las ramas `hotfix/*` desde `main`; se fusionan en `main` y de vuelta en `develop`.
- Usa mensajes de commit con el formato Conventional Commits.
- Etiqueta las versiones estables en `main` con SemVer (por ejemplo, `v0.1.0`).

## Comprobación local

Con Node 24 (`nvm use`) ejecuta una única orden antes de abrir la PR:

```bash
npm run check
```

Si cambias el visor, el servidor o la carga de Studio, ejecuta también las pruebas de navegador (la CI las ejecuta siempre). Usan Chromium mediante Playwright; la primera línea lo descarga y solo hace falta la primera vez o al actualizar Playwright:

```bash
npx playwright-core install chromium-headless-shell
npm run test:navegador
```
