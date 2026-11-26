import { ChangeDetectionStrategy, Component, Input, OnDestroy, signal } from '@angular/core';
import { money } from '../core/format';

/**
 * Importe que "corre" hasta el nuevo valor en vez de saltar de golpe.
 *
 * La animacion es decorativa: el valor mostrado SIEMPRE termina siendo el real.
 * requestAnimationFrame no corre con la pantalla apagada o la app en segundo
 * plano, asi que hay un temporizador de respaldo que fija el importe final
 * aunque el bucle nunca haya arrancado.
 */
@Component({
  selector: 'app-money',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="tnum">{{ text() }}</span>`,
  styles: [':host{display:inline}'],
})
export class MoneyComponent implements OnDestroy {
  private target = 0;
  private current = 0;
  private raf = 0;
  private guard: any = null;
  private started = false;
  readonly text = signal(money(0));

  /** ms que dura la animacion */
  @Input() duration = 420;

  @Input({ required: true })
  set value(v: number) {
    const next = Number(v) || 0;
    if (next === this.target && this.started) return;
    this.target = next;

    const reduce =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hidden = typeof document !== 'undefined' && document.hidden;

    // primer render, saltos chicos, sin movimiento o pantalla oculta: directo
    if (!this.started || reduce || hidden || Math.abs(next - this.current) < 1) {
      this.started = true;
      this.snap(next);
      return;
    }
    this.animate();
  }

  private animate() {
    this.stop();
    const from = this.current;
    const to = this.target;
    const t0 = performance.now();
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);

    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / this.duration);
      this.current = from + (to - from) * ease(t);
      this.text.set(money(this.current));
      if (t < 1) this.raf = requestAnimationFrame(step);
      else this.snap(to);
    };
    this.raf = requestAnimationFrame(step);

    // red de seguridad: si el bucle no llega a correr, el importe igual queda bien
    this.guard = setTimeout(() => {
      if (this.target === to) this.snap(to);
    }, this.duration + 150);
  }

  private snap(v: number) {
    this.stop();
    this.current = v;
    this.text.set(money(v));
  }

  private stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.guard) clearTimeout(this.guard);
    this.raf = 0;
    this.guard = null;
  }

  ngOnDestroy() {
    this.stop();
  }
}
