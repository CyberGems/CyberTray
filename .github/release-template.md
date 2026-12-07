<p align="center">
  <img src="https://raw.githubusercontent.com/CyberGems/CyberTray/main/public/icon.png" width="120" alt="CyberTray">
</p>

## 🗂️ CyberTray {{VERSION}}: Release Notes

### 🚀 What's new in this release

<!-- IMPORTANT FOR AGENTS & MAINTAINERS: Always rewrite this entire section and highlights with the ACTUAL release notes for this specific new version before tagging. NEVER leave or copy previous version notes! Use 25-45 words for the summary, lead with user-facing changes, and do not repeat the app name or version. Keep the Spanish mirror inside the details block in sync: translate the summary and rewrite the highlights. -->
<!-- COVERAGE: list every commit since the previous tag before drafting. Give every user-facing change at least one highlight and group related commits into one. Skip internal refactors, CI, tests and dependency bumps with no visible effect; keep small visible fixes such as copy, tooltips, shortcuts, themes, icons, spacing, stability and perceptible performance. Review the draft if 15+ user-facing commits produce fewer than 6 highlights, or 40+ total commits fewer than 8. Patch releases may have 1-3 highlights or a plain maintenance-only note. -->
<!-- changelog-summary:start -->
Ships the interface and installer in six languages, adds the optional GitHub Star action, refines update notices and tray pinning guidance, and lets Alt+F4 quit the app.
<!-- changelog-summary:end -->

> **New to CyberTray?** A system tray launchpad for Windows with a searchable shelf of apps, files and links, live system metrics, a process viewer, and a PIN-protected vault.

---

### ✨ Key Features & Highlights

- 🌍 **Six shipped languages**: The interface, the installer and the language dialog are available in English, Spanish, German, French, Italian and Portuguese (Brazil). Guard checks fail when a catalog or a native table drifts.
- ⭐ **Optional GitHub Star**: About, Help and the tray menu can star the repository through your own GitHub CLI session, or open the repository page when the CLI is unavailable.
- 🔔 **Update notices you control**: Update checks now show a floating notice with a setting to allow or suppress automatic notifications. Installing still requires confirmation.
- ⌨️ **Quit and pinning details**: `Alt+F4` now quits CyberTray, the tray tooltip stays in sync with the global hotkey, and a pinning guide tip appears after onboarding.

<details>
<summary><b>🇪🇸 Ver notas de la versión en Español</b></summary>

### 🚀 Novedades de esta versión

Publica la interfaz y el instalador en seis idiomas, añade la acción opcional de estrella en GitHub, mejora los avisos de actualización y la guía de fijación en bandeja, y permite salir con Alt+F4.

> **¿Nuevo en CyberTray?** Un lanzador desde la bandeja del sistema para Windows, con una estantería con búsqueda de apps, archivos y enlaces, métricas del sistema en vivo, visor de procesos y bóveda protegida con PIN.

---

### ✨ Novedades destacadas

- 🌍 **Seis idiomas incluidos**: La interfaz, el instalador y el diálogo de idioma están disponibles en inglés, español, alemán, francés, italiano y portugués (Brasil). Las guardias fallan si un catálogo o una tabla nativa se desincroniza.
- ⭐ **Estrella opcional en GitHub**: Acerca de, Ayuda y el menú de bandeja pueden marcar el repositorio con tu propia sesión de GitHub CLI, o abrir la página del repositorio si la CLI no está disponible.
- 🔔 **Avisos de actualización bajo tu control**: Las comprobaciones muestran ahora un aviso flotante con un ajuste para permitir o suprimir las notificaciones automáticas. Instalar sigue requiriendo confirmación.
- ⌨️ **Salida y fijación**: `Alt+F4` cierra CyberTray, el tooltip de la bandeja sigue sincronizado con el atajo global y aparece una punta de fijación tras la bienvenida.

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

*Crafted with precision by [CyberGems](https://cybergems.org)*
