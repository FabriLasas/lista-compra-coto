import { Injectable, signal } from '@angular/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/**
 * Vibracion haptica con nombres por intencion, no por intensidad.
 *
 * Todo se dispara y se olvida: si el dispositivo no tiene motor haptico, o el
 * usuario la apago desde Ajustes, no pasa nada. Nunca bloquea la interaccion.
 */
@Injectable({ providedIn: 'root' })
export class HapticsService {
  /** lo sincroniza el shell con el ajuste del usuario */
  readonly enabled = signal(true);

  private go(fn: () => Promise<unknown>) {
    if (!this.enabled()) return;
    try {
      void fn().catch(() => {});
    } catch {
      /* sin motor haptico */
    }
  }

  /** Toque comun: botones, chips, sumar/restar. */
  tap() {
    this.go(() => Haptics.impact({ style: ImpactStyle.Light }));
  }

  /** Accion con peso: agregar a la lista, confirmar. */
  press() {
    this.go(() => Haptics.impact({ style: ImpactStyle.Medium }));
  }

  /** Algo cayo en su lugar: borrar al deslizar, soltar el pull-to-refresh. */
  thud() {
    this.go(() => Haptics.impact({ style: ImpactStyle.Heavy }));
  }

  /** Cambio de seleccion: pestañas, sucursal, orden de pasillos. */
  select() {
    this.go(() => Haptics.selectionChanged());
  }

  /** Salio bien: precios actualizados, promo activada. */
  success() {
    this.go(() => Haptics.notification({ type: NotificationType.Success }));
  }

  /** Ojo: vaciar la lista, quedarse sin conexion. */
  warning() {
    this.go(() => Haptics.notification({ type: NotificationType.Warning }));
  }

  error() {
    this.go(() => Haptics.notification({ type: NotificationType.Error }));
  }
}
