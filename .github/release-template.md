<p align="center">
  <img src="https://raw.githubusercontent.com/CyberGems/CyberTray/main/public/icon.png" width="120" alt="CyberTray">
</p>

## 🗂️ CyberTray {{VERSION}}: Release Notes

### 🚀 What's new in this release

<!-- IMPORTANT FOR AGENTS & MAINTAINERS: Always rewrite this entire section and highlights with the ACTUAL release notes for this specific new version before tagging. NEVER leave or copy previous version notes! Use 25-45 words for the summary, lead with user-facing changes, and do not repeat the app name or version. Keep the Spanish mirror inside the details block in sync: translate the summary and rewrite the highlights. -->
<!-- COVERAGE: list every commit since the previous tag before drafting. Give every user-facing change at least one highlight and group related commits into one. Skip internal refactors, CI, tests and dependency bumps with no visible effect; keep small visible fixes such as copy, tooltips, shortcuts, themes, icons, spacing, stability and perceptible performance. Review the draft if 15+ user-facing commits produce fewer than 6 highlights, or 40+ total commits fewer than 8. Patch releases may have 1-3 highlights or a plain maintenance-only note. -->
<!-- changelog-summary:start -->
Removes the PIN-protected Cyber-Vault and its desktop sweep, replaces the native text-field menu with the app's own themed one, polishes update notices and tray tip icons, and gives corner hotspots a cold-start grace period.
<!-- changelog-summary:end -->

> **New to CyberTray?** A system tray launchpad for Windows with a searchable shelf of apps, files and links, live system metrics, a process viewer.

---

### ✨ Key Features & Highlights

- 🗄️ **Cyber-Vault removed**: the PIN-protected file vault, its desktop sweep and the vault settings section are gone. The shelf, telemetry, process viewer and backups are unchanged.
- 🔄 **Factory reset, honest copy**: the reset confirmation no longer promises that Files-folder contents are kept, a vault leftover.
- 📋 **Themed text-field menu**: right-click in any text field opens the app's own menu — undo, redo, cut, copy, paste, select all and delete — instead of the Windows default, themed with the app's palette.
- 🔔 **Clearer update notices**: the floating notice lists every release highlight, keeps its squared titlebar look and names the version.
- 📌 **Tray pin tip icon**: the app icon no longer clips at the corners in the floating pinning tip.
- 🎯 **Hotspot cold-start grace**: corner hotspots no longer misfire while the cursor helper is still starting up.
- 🌍 **Localized native dialogs**: file and folder pickers read their titles and filters from the language catalogs.

<details>
<summary><b>🇪🇸 Ver notas de la versión en Español</b></summary>

### 🚀 Novedades de esta versión

Elimina la Ciber-Bóveda protegida con PIN y su barrido de escritorio, sustituye el menú nativo de campos de texto por el propio de la app, pule los avisos de actualización y el icono del tip de bandeja, y da gracia de arranque a las esquinas activas.

> **¿Nuevo en CyberTray?** Un lanzador desde la bandeja del sistema para Windows, con una estantería con búsqueda de apps, archivos y enlaces, métricas del sistema en vivo, visor de procesos.

---

### ✨ Novedades destacadas

- 🗄️ **Ciber-Bóveda eliminada**: la bóveda de archivos protegida con PIN, su barrido de escritorio y la sección de ajustes de la bóveda han desaparecido. La estantería, la telemetría, el visor de procesos y los respaldos no cambian.
- 🔄 **Restablecimiento de fábrica, texto honesto**: la confirmación ya no promete conservar el contenido de la carpeta Files, un resto de la bóveda.
- 📋 **Menú propio en campos de texto**: el clic derecho en cualquier campo abre el menú de la app — deshacer, rehacer, cortar, copiar, pegar, seleccionar todo y borrar — en vez del predeterminado de Windows, con la paleta de la app.
- 🔔 **Avisos de actualización más claros**: el aviso flotante lista todos los highlights de la release, mantiene su aspecto cuadrado en la barra de título y nombra la versión.
- 📌 **Icono del tip de bandeja**: el icono de la app ya no se recorta en las esquinas del aviso flotante de fijación.
- 🎯 **Gracia de arranque en esquinas activas**: los hotspots ya no se disparan por error mientras el cursor auxiliar aún está arrancando.
- 🌍 **Diálogos nativos localizados**: los selectores de archivo y carpeta leen sus títulos y filtros de los catálogos de idioma.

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
