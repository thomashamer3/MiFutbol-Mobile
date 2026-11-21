/**
 * Puente tipado con la pantalla de arranque que vive en index.html.
 *
 * El overlay de arranque es HTML/CSS/JS plano a propósito: se muestra aunque
 * Angular todavía no haya arrancado, de modo que un fallo de bootstrap o una
 * base de datos lenta nunca dejen la pantalla en blanco.
 */

export interface OverlayArranque {
  ocultar(): void;
  error(titulo: string, cuerpo?: string): void;
  registrarError(motivo: unknown): void;
  visible(): boolean;
  errores: string[];
}

declare global {
  interface Window {
    __MF_BOOT__?: OverlayArranque;
  }
}

export function overlayArranque(): OverlayArranque | undefined {
  return typeof window === 'undefined' ? undefined : window.__MF_BOOT__;
}

/** Se llama cuando la primera pantalla ya se pintó. */
export function marcarArranqueListo(): void {
  overlayArranque()?.ocultar();
}

/** Muestra el panel de error del overlay (sólo si el arranque no terminó). */
export function reportarErrorDeArranque(titulo: string, motivo?: unknown): void {
  const overlay = overlayArranque();
  if (!overlay) {
    return;
  }
  overlay.registrarError(motivo);
  const cuerpo = overlay.errores.length > 0 ? overlay.errores.join('\n') : undefined;
  overlay.error(titulo, cuerpo);
}

/** Igual que reportarErrorDeArranque, pero nunca tapa la app si ya está lista. */
export function reportarError(motivo: unknown): void {
  overlayArranque()?.registrarError(motivo);
}

export function mensajeDeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}
