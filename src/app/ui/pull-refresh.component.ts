import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  computed,
  inject,
  signal,
} from '@angular/core';
import { HapticsService } from '../core/haptics.service';
import { IconComponent } from './icon.component';

const THRESHOLD = 76;
const MAX_PULL = 130;

/**
 * "Tirar para actualizar" al estilo Android.
 *
 * Solo engancha si la pagina ya esta arriba de todo y el gesto es claramente
 * vertical, para no pelearse con los carruseles horizontales de filtros.
 * La resistencia es logaritmica: cuanto mas tiras, menos avanza.
 */
@Component({
  selector: 'app-pull-refresh',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="pointer-events-none fixed inset-x-0 z-40 flex justify-center"
      style="top: calc(var(--safe-top) + 0.25rem)"
      [style.opacity]="indicatorOpacity()"
      [style.transform]="'translateY(' + indicatorY() + 'px)'"
    >
      <div
        class="grid h-10 w-10 place-items-center rounded-full border border-line bg-surface shadow-pop"
        [class.text-accent]="armed() || busy"
        [class.text-muted]="!armed() && !busy"
      >
        <app-icon
          name="refresh"
          [size]="19"
          [stroke]="2.4"
          [class.animate-spin]="busy"
          [style.transform]="busy ? '' : 'rotate(' + spin() + 'deg)'"
        />
      </div>
    </div>

    <div
      [style.transform]="contentTransform()"
      [style.transition]="dragging() ? 'none' : 'transform .32s cubic-bezier(.22,1,.36,1)'"
    >
      <ng-content />
    </div>
  `,
})
export class PullRefreshComponent {
  private host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
  private haptics = inject(HapticsService);

  /** true mientras corre la actualizacion: mantiene el spinner girando */
  @Input() busy = false;
  @Input() disabled = false;
  @Output() refresh = new EventEmitter<void>();

  private startY = 0;
  private startX = 0;
  private tracking = false;
  readonly dragging = signal(false);
  readonly pull = signal(0);
  readonly armed = computed(() => this.pull() >= THRESHOLD);

  contentY = computed(() => (this.busy ? 44 : this.pull() * 0.5));
  contentTransform = computed(() => {
    const y = this.contentY();
    return y > 0.5 ? 'translateY(' + y + 'px)' : null;
  });
  indicatorY = computed(() => (this.busy ? 8 : Math.min(this.pull() * 0.55, 60) - 44));
  indicatorOpacity = computed(() => (this.busy ? 1 : Math.min(1, this.pull() / (THRESHOLD * 0.7))));
  spin = computed(() => this.pull() * 2.4);

  private atTop(): boolean {
    const el = document.scrollingElement || document.documentElement;
    return el.scrollTop <= 0;
  }

  @HostListener('touchstart', ['$event'])
  onStart(ev: TouchEvent) {
    if (this.disabled || this.busy || ev.touches.length !== 1 || !this.atTop()) return;
    this.startY = ev.touches[0].clientY;
    this.startX = ev.touches[0].clientX;
    this.tracking = true;
  }

  @HostListener('touchmove', ['$event'])
  onMove(ev: TouchEvent) {
    if (!this.tracking) return;
    const dy = ev.touches[0].clientY - this.startY;
    const dx = ev.touches[0].clientX - this.startX;

    if (!this.dragging()) {
      // gesto ambiguo o hacia arriba: soltamos el control
      if (dy < 6 || Math.abs(dx) > Math.abs(dy) * 0.8) {
        if (Math.abs(dx) > 8 || dy < -4) this.tracking = false;
        return;
      }
      this.dragging.set(true);
    }

    if (!this.atTop()) {
      this.reset();
      return;
    }
    if (ev.cancelable) ev.preventDefault();

    const was = this.armed();
    // resistencia: se va poniendo cada vez mas duro
    this.pull.set(Math.min(MAX_PULL, MAX_PULL * (1 - Math.exp(-dy / MAX_PULL))) * 1.35);
    if (!was && this.armed()) this.haptics.tap();
  }

  @HostListener('touchend')
  @HostListener('touchcancel')
  onEnd() {
    if (!this.tracking) return;
    const fire = this.armed();
    this.tracking = false;
    this.dragging.set(false);
    this.pull.set(0);
    if (fire) {
      this.haptics.thud();
      this.refresh.emit();
    }
  }

  private reset() {
    this.tracking = false;
    this.dragging.set(false);
    this.pull.set(0);
  }
}
