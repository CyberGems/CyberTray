<p align="center">
  <img src="https://raw.githubusercontent.com/CyberGems/CyberTray/main/public/icon.png" width="120" alt="CyberTray">
</p>

## 🗂️ CyberTray {{VERSION}}: Release Notes

### 🚀 What's new in this release

<!-- IMPORTANT FOR AGENTS & MAINTAINERS: Always rewrite this entire section and highlights with the ACTUAL release notes for this specific new version before tagging. NEVER leave or copy previous version notes! Use 25-45 words for the summary, lead with user-facing changes, and do not repeat the app name or version. Keep the Spanish mirror inside the details block in sync: translate the summary and rewrite the highlights. -->
<!-- COVERAGE: list every commit since the previous tag before drafting. Give every user-facing change at least one highlight and group related commits into one. Skip internal refactors, CI, tests and dependency bumps with no visible effect; keep small visible fixes such as copy, tooltips, shortcuts, themes, icons, spacing, stability and perceptible performance. Review the draft if 15+ user-facing commits produce fewer than 6 highlights, or 40+ total commits fewer than 8. Patch releases may have 1-3 highlights or a plain maintenance-only note. -->
<!-- LENGTH: GitHub cuts release bodies around 10,000 characters on the releases list page and can split a link or table there, so keep this rendered body under 9,700 characters. `node .github/scripts/validate-release-summary.mjs` enforces it. -->
<!-- changelog-summary:start -->
Adds surface themes with original artwork, settings search with Ctrl+F, a keyboard shortcuts sheet, standardized accent tints with Silver, localized notices, tray flyout and accessibility polish, and a donation link in release notes.
<!-- changelog-summary:end -->

> **New to CyberTray?** A system tray launchpad for Windows with a searchable shelf of apps, files and links, live system metrics, a process viewer.

---

### ✨ Key Features & Highlights

**New features**

- 🎨 **Surface themes**: Light and Gray palettes match the suite, with original procedural artwork and Light variants of the image backgrounds.
- 🔎 **Settings search**: Ctrl+F finds controls in the active tab, with a focus highlight, per-tab titles and short descriptions.
- ⌨️ **Keyboard shortcuts sheet**: open it from Help or Ctrl+/, with arrow navigation and focus return in dropdowns and modals.
- 💛 **Donation link**: release notes now end with a direct donation link.

**Improvements**

- 🪙 **Standardized accent tints**: the Silver preset joins the set and the tint picker sits below the surface theme selector.
- 🖱️ **Themed tray flyouts**: the menu, watcher prompt and pin tip follow the surface and accent, flyouts align with their row and hovered labels stay legible on Light.
- 🌍 **Notices follow your language**: notification text comes from catalog parts and open prompts and pin tips refresh when the language changes.
- 🧹 **Shelf and toast polish**: dead-zone clicks between cards hide the shelf, and toasts pause on hover or focus.
- ♿ **Clearer accessibility**: telemetry meters are exposed to assistive technology, with better labels, pressed states and secondary contrast.

<details>
<summary><b>🇪🇸 Ver notas de la versión en Español</b></summary>

### 🚀 Novedades de esta versión

Añade temas de superficie con arte original, búsqueda en ajustes con Ctrl+F, una hoja de atajos de teclado, tints de acento estandarizados con Silver, avisos localizados, mejoras en flyouts y accesibilidad de la bandeja, y un enlace de donación en las notas.

> **¿Nuevo en CyberTray?** Un lanzador desde la bandeja del sistema para Windows, con una estantería con búsqueda de apps, archivos y enlaces, métricas del sistema en vivo, visor de procesos.

---

### ✨ Novedades destacadas

**Funciones nuevas**

- 🎨 **Temas de superficie**: las paletas Light y Gray se alinean con la suite, con arte procedural original y variantes Light de los fondos de imagen.
- 🔎 **Búsqueda en ajustes**: Ctrl+F encuentra controles en la pestaña activa, con resaltado del foco, títulos y descripciones breves por pestaña.
- ⌨️ **Hoja de atajos de teclado**: ábrela desde Ayuda o con Ctrl+/, con navegación con flechas y retorno del foco en menús y modales.
- 💛 **Enlace de donación**: las notas de la versión terminan ahora con un enlace directo de donación.

**Mejoras**

- 🪙 **Tints de acento estandarizados**: el preset Silver se suma al conjunto y el selector de tints queda debajo del tema de superficie.
- 🖱️ **Flyouts de bandeja con temática**: el menú, el aviso del watcher y el tip de fijación siguen la superficie y el acento, los flyouts se alinean con su fila y las etiquetas siguen legibles en Light.
- 🌍 **Avisos en tu idioma**: el texto de las notificaciones sale de las partes de los catálogos y los avisos y tips abiertos se actualizan al cambiar de idioma.
- 🧹 **Estante y toasts pulidos**: los clics en los huecos entre tarjetas ocultan el estante y los toasts se pausan al pasar el cursor o enfocarlos.
- ♿ **Accesibilidad más clara**: los medidores de telemetría se exponen a tecnologías de asistencia, con mejores etiquetas, estados presionados y contraste secundario.

### ℹ️ Antes de instalar

- **Windows:** esta versión aún no está firmada digitalmente. SmartScreen puede avisar antes de ejecutarla: **Más información › Ejecutar de todas formas**. Cuando Smart App Control está activado, Windows rechaza programas sin firmar; consulta la [política de firma de código](https://github.com/CyberGems/.github/blob/main/CODE_SIGNING.md). Verifica la descarga con los checksums SHA256 que aparecen más abajo.

</details>

---

### ℹ️ Before you install

- **Windows:** this release is not code-signed yet. SmartScreen may ask before it runs: **More info › Run anyway**. Where Smart App Control is on, Windows refuses unsigned programs; see the [code signing policy](https://github.com/CyberGems/.github/blob/main/CODE_SIGNING.md). Verify the download with the SHA256 checksums below.

---

### 📦 Downloads & Packages

> ⬇️ **Direct download:** click a file name to download it now. Same files as in **Assets** at the bottom of this page.

| File | Description | Platform |
| :--- | :--- | :--- |
| **[`CyberTray-Setup-{{VERSION_NUM}}.exe`](https://github.com/CyberGems/CyberTray/releases/download/{{VERSION}}/CyberTray-Setup-{{VERSION_NUM}}.exe)** | 🚀 **Recommended Installer** (NSIS Setup with Start Menu & Desktop shortcuts) | Windows 10 / 11 (x64) |
| **[`CyberTray-Portable-{{VERSION_NUM}}.exe`](https://github.com/CyberGems/CyberTray/releases/download/{{VERSION}}/CyberTray-Portable-{{VERSION_NUM}}.exe)** | 💼 **Portable Edition** (single executable, keeps its data in a `data` folder beside it, no installation) | Windows 10 / 11 (x64) |

---

### 🔐 VirusTotal and SHA256

> 🇺🇸 🛡️ The report opens on VirusTotal and does not download anything. Sometimes one or two antivirus providers flag a safe file while the rest clear it; that is usually a false alarm. Our software is threat-free and the [source code is public](https://github.com/CyberGems/CyberTray), so anyone can check it. Compare the SHA-256 below with your download and use only the links on this page.
> 🇪🇸 🛡️ El informe se abre en VirusTotal y no descarga nada. A veces uno o dos proveedores de antivirus marcan un archivo seguro como amenaza, mientras los demás lo dan por limpio; suele ser una falsa alarma. Nuestro software está libre de amenazas y el [código es público](https://github.com/CyberGems/CyberTray), cualquiera puede comprobarlo. Compara el SHA-256 de abajo con tu descarga y usa solo los enlaces de esta página.

**Installer**: [View VirusTotal report](https://www.virustotal.com/gui/file/{{INSTALLER_HASH}})

```text
{{INSTALLER_HASH}}
```

**Portable**: [View VirusTotal report](https://www.virustotal.com/gui/file/{{PORTABLE_HASH}})

```text
{{PORTABLE_HASH}}
```

The checksums are also available as a downloadable [SHA256SUMS.txt](https://github.com/CyberGems/CyberTray/releases/download/{{VERSION}}/SHA256SUMS.txt).

---

📜 **Full changelog:** browse every version in [CHANGELOG.md](https://github.com/CyberGems/CyberTray/blob/main/CHANGELOG.md).

*Crafted with precision by [CyberGems](https://cybergems.org) · 🇺🇸 Support the project: [Donate](https://cybergems.org/donate) · 🇪🇸 Apoya el proyecto: [Donar](https://cybergems.org/donate)*
