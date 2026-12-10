/**
 * Clasificación mínima de un destino de acceso.
 *
 * Vive aparte de `appUtils` porque la necesita también el proceso main (al
 * resolver accesos y al migrar iconos), y `appUtils` arrastra más peso.
 */

/** `true` si el destino es una URL web, es decir un acceso `.url`. */
export function isUrlPath(value: string | undefined | null): boolean {
  return /^https?:\/\//i.test(String(value || '').trim());
}

/**
 * Protocolo de un destino (`steam://`, `https://`, `mailto:`), o cadena vacía si
 * es una ruta. Se exigen dos letras o más para no confundir la unidad `C:`.
 */
export function protocolScheme(target: string): string {
  const match = String(target || '').trim().match(/^([a-z][a-z0-9+.\-]+):/i);
  return match ? match[1].toLowerCase() : '';
}
