# Auditoría documental de CyberTray

**Fecha:** 2026-12-06
**Commit auditado:** `62f7aa7` (rama `main`, árbol limpio, alineada con `origin/main`)
**Alcance repo:** `README.md`, `README.es.md`, `CHANGELOG.md`, `PRIVACY.md` / `PRIVACY.es.md`, `AI-DISCLOSURE.md` / `AI-DISCLOSURE.es.md`, `.github/release-template.md`, manifiestos `winget-*.yaml`, workflows y scripts de `.github/` cuando sustentan una afirmación documental, y las 19 parejas EN/ES de `C:/CyberGems/CyberTray.wiki`.
**Alcance web (segunda pasada, solo lectura):** `src/data/apps/cybertray.json`, `public/suite.json`, entrada `cybertray` de `src/data/translation-status.json`, fila CyberTray de `src/data/suite-i18n.md`, `docs/screenshots.md`, `docs/screenshots-log.md` y `public/screenshots/cybertray/*`.
**Naturaleza:** solo lectura. No se ha modificado código, no se ha abierto la aplicación y no se han aplicado las correcciones propuestas. Se hizo `git fetch --all --prune` en los tres repositorios antes de empezar. En `_Website` no se ha editado ni stageado absolutamente nada; allí no habrá commit.

**Actualización posterior a la autorización (2026-12-06):** Carlos autorizó todos los ajustes salvo P-12 (WinGet). Se aplicaron P-01 a P-11 y P-13 a P-18 en el repo, la wiki y `_Website`, con un commit por repositorio. P-10 se abrió como `1.10.0` sin cambiar `package.json`, que sigue en 1.9.3 hasta la publicación. P-18 se resolvió con la nota histórica del log, sin regenerar capturas: hoy 1.9.3 sigue siendo la versión publicada, así que una nueva captura mostraría la misma cadena. P-12 permanece intacto y WinGet queda excluido hasta nueva orden.

## Método y límites

Cada afirmación se contrastó con el código, los catálogos de los seis idiomas, los manifiestos, los workflows y los artefactos reales. La verificación es estática: lectura de fuentes, `grep`, `git log`, `npm run i18n:check`, `npm run installer:check`, `node --test .github/scripts/submit-winget.checks.mjs` y `node .github/scripts/validate-release-summary.mjs`.

Se consultó la API de GitHub para releases, tags, assets, check-runs y protección de rama, y la API de `microsoft/winget-pkgs` para el estado del paquete. Las capturas web se inspeccionaron visualmente en su tamaño publicado; no se han regenerado ni sustituido, porque hacerlo exigiría abrir la app. No se abrieron los enlaces externos de marketing (banners, shields, VirusTotal, cybergems.org): quedan fuera de esta pasada.

`AGENTS.md` se leyó completo y es archivo protegido. No se ha editado ni stageado. Sus reglas se usaron como fuente de verdad para los seis idiomas, la salvedad de revisores nativos, la prohibición de fijar versiones corrientes y la política de WinGet. No se encontraron divergencias que documentar en el propio archivo.

El mínimo real de Node se calculó con `semver` sobre todos los campos `engines.node` de `package-lock.json`, no por memoria: la intersección de todas las restricciones da **22.22.2**, impuesta por `jsdom@30.1.3`, `@asamuzakjp/css-color` y `@asamuzakjp/dom-selector`. La toolchain de CI usa Node 22 en `release.yml`, `smoke.yml`, `tray-tooltip-check.yml` y `verify-suite-icons.yml`, y Node 24 en `submit-winget.yml`.

## Resumen

| Prioridad | Nº |
|---|---|
| Alta | 4 |
| Media | 9 |
| Baja | 5 |
| **Total** | **18** |

Los hallazgos se separan en «Confirmados» y «Necesita decisión de Carlos». Los de `_Website` se agrupan al final, dentro de la misma sección, con propuesta exacta aunque no se aplique ahora.

---

## Hallazgos confirmados en el repo

### P-01 · Alta · `Installation-and-Setup.md:84-91`, `Installation-and-Setup-es.md:84-91`: la arquitectura de doble ventana no existe

**Cita exacta:**

> `### Dual-Window Architecture`

> `| **Shelf** | Main shortcut panel | Resizable, always-on-top, slide animation |`

> `| **Handle** | Activator bar | Non-focusable, mouse-pass-through, auto-hide |`

> `La comunicación usa IPC de Electron mediante \`contextBridge\`. El sondeo de esquinas activas se ejecuta en intervalos de 100 ms.`

**Evidencia:** `electron/main.ts:2218` crea una sola ventana principal `shelfWindow` con `resizable: false`, `maximizable: false` y `fullscreenable: false`. No existe ninguna ventana `Handle` ni barra activadora: `grep -rn "new BrowserWindow" electron/*.ts` solo encuentra la ventana principal y tres ventanas transitorias (menú de bandeja, aviso del vigilante y punta de fijación). `README.md:238` describe con acierto «Single shelf window with system tray integration», y `CHANGELOG.md:137` documenta desde la 1.6.0 que la ventana no es redimensionable. El sondeo de esquinas no es fijo: `electron/main.ts:2938-2994` empieza en 100 ms, baja a 250 ms lejos de una esquina y vuelve a 100 ms cerca de ella.

**Propuesta EN (sustituir el bloque):**

```text
### Window architecture

The app has one main shelf window plus transient tray, watcher and pin-tip windows. There is no separate activator bar.

| Window | Purpose | Behavior |
|---|---|---|
| **Shelf** | Main shortcut panel | Fixed-size work-area overlay; resizable is disabled; always-on-top only when enabled |

Communication uses Electron IPC via `contextBridge`. A native helper checks the input desktop before a corner gesture fires. Hotspot sampling starts at 100 ms and settles to 250 ms away from a corner.
```

**Propuesta ES:**

```text
### Arquitectura de ventanas

La app tiene una ventana principal de estante más ventanas transitorias de bandeja, vigilante y punta de fijación. No existe una barra activadora independiente.

| Ventana | Función | Comportamiento |
|---|---|---|
| **Estante** | Panel principal de accesos | Superposición de área de trabajo de tamaño fijo; redimensionamiento desactivado; siempre al frente solo cuando está activado |

La comunicación usa IPC de Electron mediante `contextBridge`. Un asistente nativo comprueba el escritorio de entrada antes de admitir un gesto de esquina. El sondeo empieza en 100 ms y baja a 250 ms lejos de una esquina.
```

**Riesgo:** la guía de instalación describe componentes y comportamientos que el usuario no verá, y contradice directamente el README y el CHANGELOG.

### P-02 · Alta · `PRIVACY.md:9-15`, `PRIVACY.es.md:9-15`, `README.md:69`, `README.es.md:69`: la lista exhaustiva de conexiones omite la acción Star

**Cita exacta:**

> `These are all the connections CyberTray makes by itself. None of them sends your shortcuts, notifications or vault files.`

> `Estas son todas las conexiones que CyberTray hace por su cuenta. Ninguna envía tu accesos directos, notificaciones o archivos de la bóveda.`

> `A link you click inside the app, or a web page you open in your browser, is your own action and is not a connection the app makes by itself.`

**Evidencia:** la tabla solo recoge la comprobación de actualizaciones. En cambio, `electron/github-star.ts:5-18` ejecuta `gh api --hostname github.com --method PUT user/starred/CyberGems/CyberTray` con la sesión del usuario y abre el repositorio si la CLI falla. `electron/main.ts:51-52` expone la acción por IPC, `:3337-3339` la enlaza desde el menú de bandeja, y `src/App.tsx:3035` y `src/components/AboutModal.tsx:66` desde Más y Acerca de. Es una petición autenticada iniciada por una pulsación del usuario, pero realizada por la app; la frase «todas las conexiones que hace por su cuenta» invita a pensar que solo existe la comprobación de actualizaciones. El párrafo siguiente solo contempla enlaces y páginas web, no esta petición.

**Propuesta EN (añadir fila a la tabla):**

```text
| When you press Star in About, Help or the tray menu | `github.com` through the GitHub CLI (`gh api --method PUT user/starred/CyberGems/CyberTray`) | Star the repository with your own GitHub session; if the CLI is missing or not signed in, the repository page opens in your browser | Do not press Star |
```

**Propuesta ES:**

```text
| Cuando pulsas Star en Acerca de, Ayuda o el menú de bandeja | `github.com` mediante la CLI de GitHub (`gh api --method PUT user/starred/CyberGems/CyberTray`) | Marcar el repositorio con tu propia sesión de GitHub; si la CLI no está o no tiene sesión, se abre la página del repositorio en el navegador | No pulses Star |
```

**Propuesta EN (ampliar el párrafo posterior):**

```text
A link you click inside the app, or a web page you open in your browser, is your own action. Pressing Star is also your own action, but after you press it the app makes an authenticated request through your GitHub CLI session.
```

**Propuesta ES:**

```text
Un enlace que pulsas dentro de la app o una página web que abres en tu navegador es una acción tuya. Pulsar Star también es una acción tuya, pero después de pulsarla la app hace una petición autenticada con tu sesión de GitHub CLI.
```

**Riesgo:** una política que dice ser exhaustiva no lo es. El usuario puede descubrir después una petición autenticada que no esperaba. «No telemetry» sigue siendo cierto: no hay SDK de analítica ni endpoint de telemetría.

### P-03 · Media · `README.md:166`, `README.es.md:165`, `Sound-System.md:13,34`, `Sound-System-es.md:13,34`: el sonido se reproduce al abrir el estante, no al lanzar accesos, y no hay pestaña Sound

**Cita exacta:**

> `- **Launch Sound**: Default chime on shortcut launch`

> `- **Sonido de lanzamiento**: campanada predeterminada al lanzar un atajo`

> `| **Launch** | Plays when a shortcut is launched |`

> `Enable or disable individual sound events in **Settings → Sound**.`

**Evidencia:** `electron/main.ts:2389-2391` envía `play-launch-sound` desde `showShelf()`, no desde el lanzamiento de un acceso. `src/shared/locales/en.json:267-268` rotula el control como `OPEN SOUND` / `Play a sound when CyberTray opens.` El panel tiene cuatro pestañas (`src/components/SettingsPanel.tsx:157,343-346`): General, Appearance, Backup and data y Automatic backups; no existe Sound. Solo hay un interruptor general, `soundEnabled` (`src/lib/configDefaults.ts:311`), y el sonido de carpetas se reproduce sin comprobación previa (`src/App.tsx:2450-2457`). `Settings.md:22` y `Settings-es.md:22` sí lo describen bien como «Open sound», lo que deja las otras cuatro páginas en desacuerdo.

**Propuesta EN (README):**

```text
- **Open Sound**: Default chime when the shelf opens; choose an MP3 or WAV file, preview it or restore the default
```

**Propuesta ES:**

```text
- **Sonido al abrir**: campanada predeterminada al abrir el estante; elige un archivo MP3 o WAV, previuénalo o restaura el predeterminado
```

**Propuesta EN (wiki, sustituir la fila y la última frase):**

```text
| **Open** | Plays when the shelf opens |
| **Folder navigation** | Audio feedback when browsing categories |

The open sound is the only sound switch. It lives in **Settings → General** as **Open sound**; folder navigation sound has no separate toggle. Volume follows the system master volume.
```

**Propuesta ES:**

```text
| **Apertura** | Se reproduce al abrir el estante |
| **Navegación por carpetas** | Respuesta sonora al recorrer las categorías |

El sonido de apertura es el único con interruptor. Está en **Configuración → General** como **Sonido al abrir**; el sonido de navegación no tiene interruptor propio. El volumen sigue al volumen maestro del sistema.
```

**Riesgo:** el usuario busca un ajuste inexistente y atribuye el sonido al lanzamiento de apps cuando en realidad marca la apertura del estante.

### P-04 · Media · `README.md:64,66`, `README.es.md:64,66`, `PRIVACY.md:3,19`, `PRIVACY.es.md:3,19`: «telemetry» significa dos cosas distintas en el mismo documento

**Cita exacta:**

> `Beside it, real-time RAM, CPU, disk and VRAM telemetry` / `*Free and open source: no ads, no tracking, no telemetry and no analytics SDK.*`

> `Al lado, telemetría en vivo de RAM, CPU, disco y VRAM` / `*Gratuito y de código abierto: sin anuncios, sin rastreo, sin telemetría y sin SDK de analítica.*`

> `It has **no account, no telemetry, no analytics SDK and no ads**.`

> `CyberTray reads Desktop and Start Menu shortcuts, your Steam library, GPU memory and disk information. That information stays on your screen.`

**Evidencia:** no hay SDK de analítica, endpoint de telemetría ni servicio de cuentas en `package.json` ni en el código; la única petición automática es el actualizador (`electron/updater.ts:27`) y las notas se leen de `api.github.com` solo al comprobar una versión. La palabra «telemetría» se usa además como nombre de producto (`Neural Telemetry`, `TelemetryBar.tsx`) para métricas locales. El lector ve «telemetría en vivo» y «sin telemetría» a dos líneas de distancia. El propio `winget-locale.yaml:11-12` y el release template repiten la misma ambigüedad.

**Propuesta EN (README):**

```text
Beside it, live RAM, CPU, disk and VRAM system metrics, shown as Neural Telemetry in the interface, a process viewer that can end what is misbehaving, and a PIN-protected vault you can sweep the desktop into.

*Free and open source: no ads, no tracking, no network telemetry and no analytics SDK. Just enjoy it.*
```

**Propuesta ES:**

```text
Al lado, métricas locales de RAM, CPU, disco y VRAM, llamadas Telemetría neuronal en la interfaz, un visor de procesos que puede terminar lo que se desboca y una bóveda con PIN a la que puedes barrer el escritorio.

*Gratuito y de código abierto: sin anuncios, sin rastreo, sin telemetría de red y sin SDK de analítica. Solo disfrútalo.*
```

**Propuesta EN (PRIVACY):**

```text
CyberTray runs on your PC and keeps your data on your PC. It has **no account, no network telemetry, no analytics SDK and no ads**. Its system metrics are read from your PC and stay on your screen.
```

**Propuesta ES:**

```text
CyberTray funciona en tu PC y guarda tus datos en tu PC. **No tiene cuenta, telemetría de red, SDK de analítica ni anuncios.** Sus métricas del sistema se leen de tu PC y se quedan en pantalla.
```

**Riesgo:** una contradicción aparente en la primera pantalla del README y en la política de privacidad. Aclarar el término evita tener que eliminar el nombre de producto «Neural Telemetry».

### P-05 · Media · `Languages-and-Localization.md:27`, `Languages-and-Localization-es.md:27`: la guía de idiomas arrastra texto de otra app

**Cita exacta:**

> `User content is not translated. Article titles, notes, file names and clipboard items keep the language they were created in.`

> `El contenido del usuario no se traduce. Los títulos de artículos, notas, nombres de archivo y elementos del portapapeles conservan el idioma en que se crearon.`

**Evidencia:** CyberTray no tiene artículos, notas ni portapapeles. Sus datos de usuario son accesos, carpetas, rutas, favoritos y archivos de la bóveda (`src/lib/configDefaults.ts:55-105`). El resto de la página sí describe correctamente menús, tooltips, bandeja e instalador. La frase parece heredada de una plantilla de la suite.

**Propuesta EN:**

```text
Your own content is not translated. Shortcut names, folder names, paths and vault files keep the language and the names you gave them.
```

**Propuesta ES:**

```text
Tu contenido no se traduce. Los nombres de accesos, carpetas, rutas y archivos de la bóveda conservan el idioma y los nombres que les diste.
```

**Riesgo:** la guía muestra conceptos ajenos a la app y no responde la pregunta que el lector se hace sobre sus propios accesos.

### P-06 · Media · `README.md:174-175`, `README.es.md:173-174`, `Languages-and-Localization.md:31-35`, `Languages-and-Localization-es.md:31-35`: falta la salvedad de revisores nativos

**Cita exacta:**

> `- **Six languages**: Complete interface in English, Spanish, German, French, Italian and Portuguese (Brazil)`

> `- **Seis idiomas**: interfaz completa en inglés, español, alemán, francés, italiano y portugués (Brasil)`

**Evidencia:** `AGENTS.md:36` obliga a decir en el README que alemán, francés, italiano y portugués no tienen revisor nativo y su redacción es no verificada. El commit `02274d9` («Drop the unreviewed notice from the READMEs») eliminó esa salvedad después de la 1.9.3. `npm run i18n:check` confirma 634 claves en los seis catálogos, pero no revisión humana. La wiki «Fallback and limitations» tampoco recoge la salvedad.

**Propuesta EN (añadir tras la lista de idiomas del README):**

```text
German, French, Italian and Portuguese (Brazil) have no native reviewer on record, so treat their wording as unverified.
```

**Propuesta ES:**

```text
El alemán, el francés, el italiano y el portugués (Brasil) no tienen revisor nativo registrado, así que considera su redacción sin verificar.
```

**Propuesta EN (añadir a «Fallback and limitations» de la wiki):**

```text
- German, French, Italian and Portuguese (Brazil) have no native reviewer on record; their wording is unverified until a speaker revises it.
```

**Propuesta ES:**

```text
- El alemán, el francés, el italiano y el portugués (Brasil) no tienen revisor nativo registrado; su redacción está sin verificar hasta que la revise un hablante.
```

**Riesgo:** «complete interface» puede leerse como garantía de corrección lingüística en los seis idiomas. `AGENTS.md` queda como única fuente de una obligación que el usuario no ve.

### P-07 · Baja · `README.md:288`, `README.es.md:287`, `Installation-and-Setup.md:53`, `Installation-and-Setup-es.md:53`: «Node.js v22+» no fija el mínimo real

**Cita exacta:**

> `- [Node.js](https://nodejs.org/) v22+`

**Evidencia:** la intersección de los `engines.node` de `package-lock.json` da 22.22.2. El límite lo imponen `jsdom@30.1.3` (`^22.22.2 || ^24.15.0 || >=26.0.0`), `@asamuzakjp/css-color` y `@asamuzakjp/dom-selector`. Con Node 22.0.0, `npm ci` falla por motores. CI usa la última 22.x en cuatro workflows y 24 en `submit-winget.yml`, así que no contradice el hallazgo; la wiki tampoco menciona el requisito de compilador C# que sí aparece en ambos README.

**Propuesta EN:**

```text
- [Node.js](https://nodejs.org/) 22.22.2+ (CI uses the latest 22.x and 24.x)
```

**Propuesta ES:**

```text
- [Node.js](https://nodejs.org/) 22.22.2+ (CI usa la última 22.x y 24.x)
```

**Riesgo:** un colaborador con Node 22.0 instala dependencias y obtiene un fallo de motores antes de compilar. Reducir el número a la versión mínima verificable evita adivinar.

### P-08 · Baja · `FAQ.md:50`, `FAQ-es.md:50`: se habla de cinco temas donde hay cinco colores de acento

**Cita exacta:**

> `Go to **Settings → Appearance** and select from 5 neon themes.`

> `Ve a **Configuración → Apariencia** y elige entre 5 temas neón.`

**Evidencia:** `src/components/SettingsPanel.tsx:1466` y `src/shared/locales/en.json` exponen `Accent color` con cinco presets (Cyan, Purple, Amber, Crimson, Emerald). `README.md:158` y `Settings.md:33` usan «accent colors», igual que la ficha web. No existe un selector de temas con cinco entradas.

**Propuesta EN:**

```text
Go to **Settings → Appearance** and choose one of the five accent colors. You can also customize the background, blur level, and opacity.
```

**Propuesta ES:**

```text
Ve a **Configuración → Apariencia** y elige uno de los cinco colores de acento. También puedes personalizar el fondo, el nivel de desenfoque y la opacidad.
```

**Riesgo:** el lector busca un menú de temas que no está donde se le indica.

### P-09 · Baja · `README.es.md:34`, `README.es.md:51`: dos encabezados siguen en inglés

**Cita exacta:**

> `## 📑 Table of Contents`

> `<summary><strong>🔗 Related links (outside this README)</strong></summary>`

**Evidencia:** el resto del README español está traducido y los anclajes internos apuntan a las secciones españolas. El mismo patrón se corrigió en CyberManager y CyberPaste en auditorías anteriores de la suite.

**Propuesta ES:**

```text
## 📑 Índice

<summary><strong>🔗 Enlaces relacionados (fuera de este README)</strong></summary>
```

**Riesgo:** ruptura estética en la primera pantalla del README español.

---

## Hallazgos que necesitan decisión de Carlos en el repo

### P-10 · Alta · `CHANGELOG.md:5`: no hay entrada para 78 commits posteriores a la 1.9.3

**Cita exacta:** la última sección es `## [1.9.3] - 2026-11-19`; no existe ninguna sección posterior.

**Evidencia:** `git rev-list --count v1.9.3..HEAD` devuelve 78. La API confirma que `v1.9.3` es el último release publicado (19-nov-2026), así que no hay una nota oficial donde recogerlos. Entre los cambios visibles están `7e3d268` a `e852db5` (seis idiomas, registro compartido, catálogos y guardias), `4e6249c` y `6234e45` (seis idiomas en el instalador con título localizado), `d1a50f5` (Star en Acerca de y Ayuda), `9b2a9a4`/`2dbcce2` (avisos de actualización configurables), `8162e61` (Alt+F4 sale de la app), `fc6c06d` (punta de fijación en bandeja), `1a78e92` (Dogecoin) y `62f7aa7` (SPDX GPL-3.0-only en winget). `AGENTS.md:286` prohíbe `[Unreleased]`, así que hoy no hay dónde leerlos.

**Propuesta:** al decidir la próxima versión, abrir `## [X.Y.Z] - YYYY-MM-DD` con estas balizas, sin fijar un número inventado.

EN:

```text
- Ship the interface in English, Spanish, German, French, Italian and Portuguese (Brazil), with six installer languages, a localized language dialog and guards that fail when a catalog or a native table drifts.
- Add the optional GitHub Star action in About, Help and the tray, using your own GitHub CLI session or opening the repository when the CLI is unavailable.
- Move update notices into a floating panel with a setting to allow or suppress automatic notifications; installing still requires confirmation.
- Quit with Alt+F4 instead of hiding the shelf, and keep the tray tooltip in sync with the configured global hotkey.
- Show a tray pinning guide tip after onboarding and align its typography and checkbox with the suite pattern.
- Add the bilingual Star section, screenshot links, AI disclosure, per-app privacy links and translation contribution guidance to both READMEs.
- Publish bilingual main and tray screenshots in the repository and the website gallery.
- Add Dogecoin to the crypto donation table and use the GPL-3.0-only SPDX identifier in the winget manifests.
```

ES:

```text
- Publica la interfaz en inglés, español, alemán, francés, italiano y portugués (Brasil), con seis idiomas en el instalador, un diálogo de idioma localizado y guardias que fallan si un catálogo o una tabla nativa se desincroniza.
- Añade la acción opcional de estrella en GitHub desde Acerca de, Ayuda y la bandeja, con tu sesión de GitHub CLI o abriendo el repositorio si la CLI no está disponible.
- Traslada los avisos de actualización a un panel flotante con un ajuste para permitir o suprimir las notificaciones automáticas; instalar sigue requiriendo confirmación.
- Permite salir con Alt+F4 en lugar de ocultar el estante y mantiene el tooltip de la bandeja sincronizado con el atajo global configurado.
- Muestra una punta de fijación en bandeja tras la bienvenida y alinea su tipografía y casilla con el patrón de la suite.
- Añade a ambos README la sección bilingüe de Star, enlaces a capturas, declaración de IA, enlace a la privacidad de la app y guía para contribuir traducciones.
- Publica capturas principales y del menú de bandeja en inglés y español en el repositorio y en la galería web.
- Añade Dogecoin a la tabla de donaciones y usa el identificador SPDX GPL-3.0-only en los manifiestos winget.
```

**Riesgo:** el CHANGELOG describe una versión que ya no es la que construye `main`. Hay que decidir si estos cambios forman parte de la próxima versión o si deben reescribir notas ya publicadas.

### P-11 · Media · `.github/release-template.md:12-38`: la plantilla sigue con las notas de la 1.9.3 y el release publicado conserva comentarios internos

**Cita exacta:**

> `Eliminates system tray menu flicker on repeated opens and position jumps across mixed-DPI monitors using a fresh prewarmed tray window with two-step reveal, aligns the flyout gap to 4px, and adds Exit to the titlebar More menu.`

> `<!-- IMPORTANT FOR AGENTS & MAINTAINERS: Always rewrite this entire section and highlights with the ACTUAL release notes for this specific new version before tagging. ... -->`

**Evidencia:** el cuerpo del release `v1.9.3`, obtenido por API, reproduce literalmente la plantilla actual, incluidos los comentarios HTML de instrucciones para mantenedores. El commit `ca042c6` («Strip maintainer comments from published release notes») llegó después de esa publicación, así que la próxima release ya los quitará. `node .github/scripts/validate-release-summary.mjs` pasa con 37 palabras: el validador mide longitud, no vigencia ni cobertura. `release.yml` copia el cuerpo publicado al manifiesto del actualizador, así que reescribir una nota antigua también cambiaría `latest.yml`.

**Propuesta (solo para la próxima release, sin reescribir la publicada):**

EN:

```text
Ships the interface and installer in six languages, adds the optional GitHub Star action, refines update notices and tray pinning guidance, and lets Alt+F4 quit the app.
```

ES:

```text
Publica la interfaz y el instalador en seis idiomas, añade la acción opcional de estrella en GitHub, mejora los avisos de actualización y la guía de fijación en bandeja, y permite salir con Alt+F4.
```

Los highlights deben reescribirse con el mismo conjunto de cambios de P-10; conviene además borrar los dos comentarios de instrucciones de la plantilla antes de generar el borrador.

**Riesgo:** publicar notas de una versión anterior como si fueran nuevas. Reescribir el cuerpo de la 1.9.3 alteraría también el manifiesto del actualizador, así que la decisión no es solo editorial.

### P-12 · Media · `CHANGELOG.md:41,53`, `.github/workflows/submit-winget.yml:58-65`, `AGENTS.md:303-309`: la automatización de WinGet está descrita en pasado y sigue desarmada

**Cita exacta:**

> `- Ship winget manifests with every release and automate Windows Package Manager submissions.`

> `WINGET_PAT is not configured; skipping winget submission until the secret is added.`

**Evidencia:** la API de `microsoft/winget-pkgs` devuelve 404 para `manifests/c/CyberGems/CyberTray` y la búsqueda de PRs con ese identificador devuelve `total_count: 0`. `submit-winget.yml:62-64` sale sin enviar nada si falta `WINGET_PAT`, y `AGENTS.md:307` ordena armarlo solo después de que CyberSnap tenga el paquete mergeado; hoy CyberSnap también da 404 y tiene seis PRs abiertos. Los manifiestos generados por release son correctos (`CyberGems.CyberTray`, `Scope: user`, `InstallerType: nullsoft`) y `node --test .github/scripts/submit-winget.checks.mjs` pasa las 23 pruebas. La frase del CHANGELOG es históricamente cierta como descripción del mecanismo añadido, pero puede leerse como «el paquete ya se publica».

**Propuesta de texto futura (no se propone ninguna acción, cambio ni envío de WinGet):**

EN:

```text
Every release publishes the WinGet manifests and the submission workflow is in place; the package is not published yet and submissions stay dormant until the suite phase plan allows arming WINGET_PAT.
```

ES:

```text
Cada release publica los manifiestos de WinGet y el flujo de envío está preparado; el paquete aún no está publicado y los envíos permanecen inactivos hasta que el plan de fases de la suite permita configurar WINGET_PAT.
```

**Riesgo:** un lector puede creer que CyberTray se instala con `winget install` hoy mismo. Queda excluido de cualquier lote de correcciones hasta nueva orden, según lo pedido.

---

## Ficha en _Website

### Confirmados

#### P-13 · Alta · `src/data/apps/cybertray.json:146-152`, `docs/screenshots-log.md:25-26`: el `alt` y el pie de la captura principal describen otra interfaz

**Cita exacta:**

> `"en": "CyberTray main window showing monitored tray icon inventory, category folders and preview pane"`

> `"en": "Organized system tray workspace with active/hidden icon folders, quick actions and live state preview."`

**Evidencia:** la inspección visual de `public/screenshots/cybertray/main-en.webp` y `main-es.webp` muestra el estante de accesos: barra lateral con All, Favorites, Files, Development, Utilities, Project Orion y Design; una cuadrícula de accesos con iconos reales, contadores de lanzamiento y búsqueda; y un pie con `FOLDERS 5`, `SHORTCUTS 12`, `LAUNCHES 0`, uptime, CPU, RAM y disco. No hay inventario de iconos de bandeja, panel de vista previa, acciones rápidas ni iconos activos/ocultos. `docs/screenshots.md:45` sí describe la imagen correctamente («Estantería con accesos a apps, carpetas y enlaces, categorías y el estado del sistema visible»). El mismo texto erróneo se repite en el log de producción, así que seguiría propagándose.

**Propuesta exacta EN:**

```json
  "screenshotAlt": {
    "en": "CyberTray shelf showing categorized shortcut tiles, a folder sidebar, the search bar and a system metrics footer",
    "es": "Estante de CyberTray con accesos por categorías, barra lateral de carpetas, buscador y pie con métricas del sistema"
  },
  "screenshotCaption": {
    "en": "Shortcut shelf with real application icons, folder categories, launch counts and live RAM, CPU and disk metrics.",
    "es": "Estantería de accesos con iconos reales de aplicaciones, carpetas, contadores de lanzamiento y métricas en vivo de RAM, CPU y disco."
  }
```

**Propuesta para las dos filas de `docs/screenshots-log.md`:** sustituir las celdas de `alt` y `caption` por los cuatro textos anteriores, conservando versión, tema, escala, fecha, ruta y tamaño.

**Riesgo:** el texto alternativo, que es la única descripción para lectores de pantalla, no corresponde a la imagen. El pie induce a error a todos los visitantes.

#### P-14 · Baja · `src/data/apps/cybertray.json:9`: el stack omite React

**Cita exacta:** `"stack": "Electron · TypeScript",`

**Evidencia:** `package.json:122-124` declara React 19 y React DOM, y `README.md:235` dice «Electron 42 + React 19 + TypeScript». La fila CyberTray de `src/data/suite-i18n.md:21` también dice «Electron + React». Todas las demás fichas Electron de la suite usan `Electron · React · TypeScript`.

**Propuesta exacta:**

```json
  "stack": "Electron · React · TypeScript",
```

**Riesgo:** la ficha pública describe un stack incompleto en un chip que el visitante usa para comparar apps.

### Necesita decisión de Carlos

#### P-15 · Media · `src/data/translation-status.json:83-91`: `nativeReview` dice «sin especificar» donde el repo tiene una respuesta documentada

**Cita exacta:**

```json
    {
      "name": "CyberTray",
      "slug": "cybertray",
      "languages": 6,
      "published": true,
      "nativeReview": "unspecified",
      "visualReview": "unspecified",
      "reviewIssues": []
    }
```

**Evidencia:** `AGENTS.md:36` y los READMEs (P-06) establecen que alemán, francés, italiano y portugués no tienen revisor nativo. Otras fichas de la tabla usan `nativeReview: "pending"` con incidencias de revisión. La búsqueda de incidencias de traducción en `CyberGems/CyberTray` devuelve `total_count: 0`, así que no hay URLs reales que citar.

**Propuesta exacta del único campo que se puede corregir sin inventar datos:**

```json
      "nativeReview": "pending",
```

`reviewIssues` debe seguir vacío hasta que existan incidencias reales. La alternativa es conservar `unspecified` y redefinir la semántica de la columna en la web, decisión que afecta a toda la suite.

**Riesgo:** la tabla pública dice «sin especificar» donde el repositorio ya tiene una salvedad explícita.

#### P-16 · Media · `src/data/apps/cybertray.json:10`: `GPLv3` frente al SPDX `GPL-3.0-only`

**Cita exacta:** `"license": "GPLv3",`

**Evidencia:** `package.json:6` declara `GPL-3.0-only`; `winget-locale.yaml:8` usa el mismo identificador desde el commit `62f7aa7`; `LICENSE` es el texto canónico de 35.149 bytes y sha256 `3972dc9744f6499f...`. En la web, CyberPaste ya usa `GPL-3.0-only`, así que existe precedente para cambiar una sola ficha. Las demás siguen con `GPLv3`.

**Propuesta exacta:**

```json
  "license": "GPL-3.0-only",
```

**Riesgo:** `GPLv3` es un nombre informal, no un identificador SPDX. Cambiar solo CyberTray rompe la uniformidad visual del resto de fichas; conviene decidir si se homogeneiza la suite.

#### P-17 · Media · `src/data/apps/cybertray.json:24`: «telemetry» en la descripción pública necesita la misma distinción que en el repo

**Cita exacta:**

> `Beside it, live RAM, CPU and disk telemetry, plus VRAM details, a process viewer that can end what is misbehaving, and a PIN-protected vault you can sweep the desktop into.`

**Evidencia:** no hay analítica de red en el código, así que «telemetry» es literalmente cierto si se lee como métricas del sistema. Pero `PRIVACY.md:3` dice «no telemetry» y la ficha web no incluye el enlace a esa política junto a la descripción. El highlight de `cybertray.json:40` ya usa «information» y el rasgo de la línea 70 usa «status», así que basta con alinear la descripción con esos dos textos. La decisión es de redacción comercial, no de funcionalidad.

**Propuesta exacta EN:**

```text
Beside it, live RAM, CPU, disk and VRAM system metrics from your PC, a process viewer that can end what is misbehaving, and a PIN-protected vault you can sweep the desktop into.
```

**Propuesta exacta ES:**

```text
Junto a ella, métricas locales de RAM, CPU, disco y VRAM de tu PC, un visor de procesos capaz de finalizar lo que falla y una bóveda protegida con PIN donde puedes barrer el escritorio.
```

**Riesgo:** un visitante que lea «telemetry» y luego «no telemetry» puede dudar de la privacidad de la app. La propuesta mantiene la idea de monitorización en vivo sin usar una palabra con dos sentidos.

#### P-18 · Baja · `public/screenshots/cybertray/tray-menu-en.webp`, `tray-menu-es.webp`: la imagen fija `v1.9.3`

**Cita exacta:** texto visible en la cabecera del menú: `CyberTray v1.9.3` en ambos archivos.

**Evidencia:** inspección visual de ambos WebP. El log registra 1.9.3 como versión de producción el 2026-11-27, dato histórico correcto. `docs/screenshots.md:72` pide no incluir cadenas de versión en el contenido visible y `AGENTS.md:65-71` prohíbe fijar versiones corrientes en documentación de usuario. Hoy no hay desfase porque 1.9.3 sigue siendo la última release, pero la imagen parecerá antigua en cuanto se publique otra.

**Propuesta:** regenerar el par EN/ES tras la próxima release, manteniendo `alt` y `caption` actuales, que sí describen la imagen. Si se prefiere conservar las imágenes históricas, añadir una nota al log:

EN:

```text
The version string in the menu header is part of the captured interface and documents the build used on 2026-11-27; it is not a recommended version.
```

ES:

```text
La cadena de versión de la cabecera forma parte de la interfaz capturada y documenta la build usada el 2026-11-27; no es una versión recomendada.
```

**Riesgo:** una imagen que parece actual muestra una versión fijada. No se puede corregir en esta pasada porque exige abrir la app.

---

## Comprobado y correcto

- **WinGet técnico y estado:** los tres manifiestos declaran `CyberGems.CyberTray`, `PackageVersion: {{VERSION}}`, `Scope: user` e `InstallerType: nullsoft`. `node --test .github/scripts/submit-winget.checks.mjs` pasa las 23 pruebas. El paquete no está publicado y el workflow queda inactivo sin `WINGET_PAT`, coherente con la política de `AGENTS.md` (CyberSnap aún no ha mergeado el suyo). El hallazgo P-12 es de redacción, no de funcionamiento.
- **Releases y assets:** la API lista nueve releases publicadas, de `v1.5.1` a `v1.9.3`, sin drafts ni prereleases entre ellas. La última incluye los tres manifiestos, `CyberTray-Setup-1.9.3.exe`, `CyberTray-Portable-1.9.3.exe`, `.blockmap`, `latest.yml` y `SHA256SUMS.txt`. `package.json`, `package-lock.json` y los dos fallbacks de `public/tray/tray-menu.js` coinciden en 1.9.3.
- **LICENSE:** 35.149 bytes, 674 líneas y sha256 `3972dc9744f6499f...`, idéntico al canónico de la suite. El badge de ambos README usa `GPL--3.0`, coherente con el archivo. `AI-DISCLOSURE.md` y su espejo describen con exactitud que no hay firmas de IA en commits y que la app no llama a modelos en tiempo de ejecución.
- **Localización:** `npm run i18n:check` pasa para `en`, `es`, `de`, `fr`, `it` y `pt` con 634 claves referenciadas; también cubre los 21 claves del menú de bandeja, 7 de la punta de fijación y 9 del aviso del vigilante. `npm run installer:check` confirma los seis idiomas del instalador y las tablas nativas del builder. El registro `src/shared/languages.json` es leído por TS y Node. `tests/inline-language-tables.test.ts` existe y la fila de `suite-i18n.md` describe el estado real.
- **Conexiones:** no hay SDK de analítica, endpoint de telemetría ni servicio de cuentas. La comprobación de actualizaciones y la lectura de notas desde `api.github.com` están documentadas en `PRIVACY.md`. Falta documentar Star (P-02), pero no hay telemetría encubierta.
- **Rutas de Settings:** las cuatro pestañas citadas en la wiki existen (`general`, `appearance`, `shortcuts` con etiqueta «Backup and data», `backups` con «Automatic backups»). Los valores por defecto citados también: icono 60 px, opacidad 85, desenfoque 20, copias cada 24 h y 3 conservadas, vigilante y always-on-top desactivados, aviso de 10 s y sonido activado.
- **Atajos:** `Alt+Shift+T`, atajos por acceso, flechas, `Home`/`End`, `Enter`, `Espacio`, `Supr`/`Retroceso`, búsqueda por prefijo de 800 ms, `Ctrl`/`Cmd+A`, `Esc`, `Alt+F4` y las teclas `1` a `0` del flyout están implementadas y coinciden con la wiki. `Ctrl`/`Cmd+A` usa `ctrlKey || metaKey` en `src/App.tsx:623`.
- **Versiones en documentación de usuario:** los README usan `releases/latest` y nombres `CyberTray-Portable-x.x.x.exe` / `{version}`; la plantilla usa marcadores. No hay versiones corrientes fijadas salvo el hallazgo P-18 en una imagen.
- **Web, datos generales:** las seis versiones del `tagline` en `cybertray.json:11-18` y `public/suite.json:113-120` coinciden literalmente con el README. El comentario de `src/data/apps.ts:6-9` explica que el sitio renderiza EN/ES mientras las apps ofrecen seis idiomas: es correcto, no una contradicción. La galería EN/ES de `docs/screenshots.md:25-26` habla del sitio y de las wikis, no del número de idiomas de CyberTray.
- **Web, capturas del menú:** los dos WebP de `tray-menu-*.webp` existen y sus `alt` y `caption` describen con fidelidad lo que se ve: interruptor de visibilidad, atajo `Alt+Shift+T`, accesos recientes, ajustes, ayuda, salida y flyout numerado. La única salvedad es la versión impresa (P-18).
- **AGENTS.md:** sin hallazgos. Sus reglas sobre seis idiomas, menús contextuales, versiones, WinGet y actualizador se corresponden con el código y la documentación revisada, salvo la salvedad de revisión nativa que los README dejaron de repetir (P-06), que es un problema del README, no del archivo protegido.

## Recuento por categoría

| Categoría | Nº | IDs |
|---|---|---|
| README (EN y ES) | 5 | P-02, P-04, P-06, P-07, P-09 |
| Wiki EN/ES | 5 | P-01, P-03, P-05, P-06, P-08 |
| Privacidad (repo) | 2 | P-02, P-04 |
| CHANGELOG y notas de release | 2 | P-10, P-11 |
| WinGet (documentación) | 1 | P-12 |
| Ficha `_Website` | 6 | P-13, P-14, P-15, P-16, P-17, P-18 |

Hay solapamiento deliberado entre categorías: un mismo hallazgo puede afectar a README, wiki y web a la vez y por eso se cuenta en cada superficie que corrige.

## Estado de CI observado

Antes de este commit, en `62f7aa7`:

- `readme-sync / README.md and README.es.md`: **success**. Es el único check obligatorio en la protección de `main`.
- `shortcut-check / Announced shortcuts have handlers`: **success**.
- `tray-tooltip / Tray tooltip format` y `Tray tooltip tests`: **success**.
- `smoke`: **failure**. Cuatro pruebas de `src/lib/backupService.test.ts` fallan en `ubuntu-latest` (la carpeta personalizada cae a `backups` en lugar de `mis-respaldos`, y aparecen avisos `undefined`). 307 pruebas pasan, 4 fallan y 4 se omiten. No es un fallo causado por esta auditoría y no se ha tocado código para intentar arreglarlo; se reporta tal cual.

Las comprobaciones locales `i18n:check`, `installer:check`, el validador de resumen y las 23 pruebas de WinGet pasan, como se detalla arriba. No se ejecutó `npm test` en local: el fallo ya está documentado desde CI y esta pasada no debía modificar ni reparar código.

## Lo que necesito de ti

1. Autorización para aplicar los hallazgos **confirmados** (P-01 a P-09, P-13 y P-14) en el repo, la wiki y, por separado, en `_Website`. Hoy no se ha tocado ningún archivo de `_Website`.
2. Decisiones pendientes:
   - P-10: qué número de versión abrir en el CHANGELOG, o si los 78 commits posteriores a la 1.9.3 se incorporan a notas ya publicadas.
   - P-11: si la próxima release reescribe la plantilla completa o solo el resumen, y confirmación de que no se reescribe la 1.9.3 publicada.
   - P-12: confirmación de que la nota sobre WinGet se deja para más adelante y de que no se toca nada de WinGet en el próximo lote.
   - P-15: cambiar `nativeReview` a `pending` o conservar `unspecified` y redefinir la columna.
   - P-16: cambiar solo la licencia de CyberTray a `GPL-3.0-only` o homogeneizar las fichas de la suite.
   - P-17: mantener «telemetry» en la descripción web o adoptar «system metrics».
   - P-18: regenerar el par de capturas del menú de bandeja o conservarlas como documento histórico con nota explicativa.

No se ha aplicado ninguna corrección, incluida la de `AGENTS.md`, que sigue protegido y sin cambios. Si autorizas correcciones, WinGet queda excluido hasta nueva orden.

## Propuestas

1. Aplicar primero P-01, P-02, P-03, P-04 y P-06 en un solo commit del repo con sus espejos EN/ES y wiki, y ejecutar `npm run i18n:check` y el guard de README sincronizado antes de pushear. Riesgo: bajo, son cambios de texto sin tocar código.
2. Preparar un lote separado para `_Website` solo después de decidir P-15 a P-18. P-13 y P-14 se pueden corregir sin abrir la app; P-18 exige una nueva sesión de capturas.
