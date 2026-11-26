import { Directive, ElementRef, HostListener, Input, inject } from '@angular/core';
import { HapticsService } from '../core/haptics.service';

export type TapFeel = 'tap' | 'press' | 'select' | 'none';

/**
 * Feedback al tocar: onda de expansion desde el dedo + vibracion.
 *
 * Se aplica con `appTap` (toque comun) o `appTap="press"` para acciones con mas
 * peso. Respeta "reducir movimiento" y el ajuste de vibracion del usuario.
 */
@Directive({
  selector: '[appTap]',
  standalone: true,
})
export class TapDirective {
  private host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
  private haptics = inject(HapticsService);

  /** intensidad de la vibracion */
  @Input('appTap') feel: TapFeel | '' = 'tap';
  /** apagar solo la onda visual (util en filas largas) */
  @Input() rippleOff = false;

  @HostListener('pointerdown', ['$event'])
  onDown(ev: PointerEvent) {
    if (this.host.hasAttribute('disabled')) return;

    const feel = this.feel || 'tap';
    if (feel === 'press') this.haptics.press();
    else if (feel === 'select') this.haptics.select();
    else if (feel === 'tap') this.haptics.tap();

    if (this.rippleOff) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.ripple(ev);
  }

  private ripple(ev: PointerEvent) {
    const el = this.host;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const cs = getComputedStyle(el);
    if (cs.position === 'static') el.style.position = 'relative';
    // el overflow se restaura solo cuando termina la animacion
    const prevOverflow = el.style.overflow;
    el.style.overflow = 'hidden';

    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const r = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));

    const dot = document.createElement('span');
    dot.setAttribute('aria-hidden', 'true');
    dot.dataset['ripple'] = '1';
    Object.assign(dot.style, {
      position: 'absolute',
      left: x - r + 'px',
      top: y - r + 'px',
      width: r * 2 + 'px',
      height: r * 2 + 'px',
      borderRadius: '50%',
      pointerEvents: 'none',
      background: 'currentColor',
      opacity: '0.16',
      transform: 'scale(0)',
      transition: 'transform .42s cubic-bezier(.22,1,.36,1), opacity .42s ease-out',
      zIndex: '0',
    } as CSSStyleDeclaration);

    el.appendChild(dot);
    requestAnimationFrame(() => {
      dot.style.transform = 'scale(1)';
      dot.style.opacity = '0';
    });
    setTimeout(() => {
      dot.remove();
      if (!el.querySelector('[data-ripple]')) el.style.overflow = prevOverflow;
    }, 460);
  }
}
