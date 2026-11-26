import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  inject,
  signal,
} from '@angular/core';
import { HapticsService } from '../core/haptics.service';
import { IconComponent } from './icon.component';

/**
 * Control -/+ con soporte para productos por peso (kg con decimales).
 *
 * Se puede mantener apretado para repetir: arranca lento y se va acelerando,
 * asi cargar 12 unidades no son 12 toques.
 */
@Component({
  selector: 'app-qty-stepper',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex items-center gap-0.5 rounded-full border border-line bg-surface2 p-0.5 select-none"
      [class.opacity-60]="disabled"
    >
      <button
        type="button"
        class="grid place-items-center rounded-full bg-surface text-ink shadow-sm
               transition active:scale-90 disabled:opacity-40"
        [style.width.px]="btn"
        [style.height.px]="btn"
        [disabled]="disabled"
        [attr.aria-label]="atMin ? 'Quitar de la lista' : 'Restar'"
        (pointerdown)="hold(-1, $event)"
        (pointerup)="release()"
        (pointerleave)="release()"
        (pointercancel)="release()"
        (click)="$event.stopPropagation()"
      >
        <app-icon [name]="atMin ? 'trash' : 'minus'" [size]="iconSize" [stroke]="2.4" />
      </button>

      <span
        class="tnum min-w-[3rem] text-center text-[13px] font-bold tabular-nums transition-transform"
        [class.scale-110]="pulsing()"
        aria-live="polite"
      >
        {{ label }}
      </span>

      <button
        type="button"
        class="grid place-items-center rounded-full bg-accent text-onAccent shadow-sm
               transition active:scale-90 disabled:opacity-40"
        [style.width.px]="btn"
        [style.height.px]="btn"
        [disabled]="disabled"
        aria-label="Sumar uno"
        (pointerdown)="hold(1, $event)"
        (pointerup)="release()"
        (pointerleave)="release()"
        (pointercancel)="release()"
        (click)="$event.stopPropagation()"
      >
        <app-icon name="plus" [size]="iconSize" [stroke]="2.4" />
      </button>
    </div>
  `,
})
export class QtyStepperComponent implements OnDestroy {
  private haptics = inject(HapticsService);

  @Input() qty = 1;
  @Input() step = 1;
  /** cantidad minima vendible; por debajo, el "-" saca el producto */
  @Input() min = 0;
  @Input() weighable = false;
  @Input() unit: string | null = null;
  @Input() disabled = false;
  @Input() compact = false;

  @Output() changed = new EventEmitter<number>();

  readonly pulsing = signal(false);
  private timer: any = null;
  private delay = 380;

  get btn() {
    return this.compact ? 30 : 36;
  }
  get iconSize() {
    return this.compact ? 15 : 17;
  }

  /** minimo efectivo: el que declara COTO o, si no hay, el paso */
  get effMin(): number {
    return this.min > 0 ? this.min : this.step > 0 ? this.step : 1;
  }

  /** true = restar una vez mas saca el producto de la lista */
  get atMin(): boolean {
    return this.qty - (this.step > 0 ? this.step : 1) < this.effMin - 0.0001;
  }

  get label(): string {
    if (this.weighable) {
      const v = Math.round(this.qty * 1000) / 1000;
      if (v < 1) return Math.round(v * 1000) + ' g';
      return v.toLocaleString('es-AR', { maximumFractionDigits: 2 }) + ' kg';
    }
    return String(Math.round(this.qty));
  }

  hold(dir: 1 | -1, ev: Event) {
    ev.stopPropagation();
    if (this.disabled) return;
    this.bump(dir);
    this.delay = 380;
    this.queue(dir);
  }

  /** Repeticion con aceleracion mientras se mantiene apretado. */
  private queue(dir: 1 | -1) {
    this.timer = setTimeout(() => {
      // no se baja hasta sacarlo: llegar a 0 tiene que ser una decision, no
      // el resultado de haber dejado el dedo apoyado
      if (dir === -1 && this.atMin) return this.release();
      this.bump(dir);
      this.delay = Math.max(60, this.delay * 0.72);
      this.queue(dir);
    }, this.delay);
  }

  release() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pulsing.set(false);
  }

  private bump(dir: 1 | -1) {
    const s = this.step > 0 ? this.step : 1;
    const next = Math.round((this.qty + dir * s) * 1000) / 1000;
    this.haptics.tap();
    this.pulsing.set(true);
    setTimeout(() => this.pulsing.set(false), 130);
    this.changed.emit(Math.max(0, next));
  }

  ngOnDestroy() {
    this.release();
  }
}
