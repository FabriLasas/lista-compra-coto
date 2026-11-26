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

const ENGAGE = 12;
const THRESHOLD = 96;

/**
 * Fila que se desliza hacia la izquierda para borrar.
 *
 * Se engancha recien a los 12px horizontales, asi no se pelea con el scroll
 * vertical ni con los botones de cantidad que viven adentro de la fila. Si el
 * dedo llego a arrastrar, el click posterior se cancela.
 */
@Component({
  selector: 'app-swipe-row',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative overflow-hidden">
      <!-- fondo que se descubre al arrastrar -->
      <div
        class="absolute inset-0 flex items-center justify-end gap-2 bg-accent pr-5 text-onAccent"
        [style.opacity]="bgOpacity()"
        aria-hidden="true"
      >
        <span class="text-[12px] font-extrabold" [style.opacity]="armed() ? 1 : 0.65">
          {{ armed() ? 'Soltá para quitar' : 'Quitar' }}
        </span>
        <app-icon name="trash" [size]="18" [stroke]="2.3" [style.scale]="armed() ? 1.15 : 1" />
      </div>

      <div
        class="relative bg-surface"
        [style.transform]="'translate3d(' + offset() + 'px,0,0)'"
        [style.transition]="dragging() ? 'none' : 'transform .3s cubic-bezier(.22,1,.36,1)'"
      >
        <ng-content />
      </div>
    </div>
  `,
})
export class SwipeRowComponent {
  private host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
  private haptics = inject(HapticsService);

  @Input() disabled = false;
  @Output() deleted = new EventEmitter<void>();

  readonly offset = signal(0);
  readonly dragging = signal(false);
  readonly armed = computed(() => this.offset() <= -THRESHOLD);
  bgOpacity = computed(() => Math.min(1, Math.abs(this.offset()) / 40));

  private startX = 0;
  private startY = 0;
  private tracking = false;
  private moved = false;

  constructor() {
    // fase de captura: llega antes que el handler del boton que este adentro
    this.host.addEventListener(
      'click',
      (ev) => {
        if (!this.moved) return;
        ev.stopPropagation();
        ev.preventDefault();
        this.moved = false;
      },
      true,
    );
  }

  @HostListener('touchstart', ['$event'])
  onStart(ev: TouchEvent) {
    if (this.disabled || ev.touches.length !== 1) return;
    this.startX = ev.touches[0].clientX;
    this.startY = ev.touches[0].clientY;
    this.tracking = true;
    this.moved = false;
  }

  @HostListener('touchmove', ['$event'])
  onMove(ev: TouchEvent) {
    if (!this.tracking) return;
    const dx = ev.touches[0].clientX - this.startX;
    const dy = ev.touches[0].clientY - this.startY;

    if (!this.dragging()) {
      if (Math.abs(dy) > Math.abs(dx)) {
        this.tracking = false; // es scroll vertical, no es lo nuestro
        return;
      }
      if (dx > -ENGAGE) return;
      this.dragging.set(true);
      this.moved = true;
    }

    if (ev.cancelable) ev.preventDefault();
    const was = this.armed();
    // hacia la derecha no se va: solo un poco de goma
    this.offset.set(dx < 0 ? Math.max(dx, -THRESHOLD - 40) : dx * 0.18);
    if (!was && this.armed()) this.haptics.tap();
  }

  @HostListener('touchend')
  @HostListener('touchcancel')
  onEnd() {
    if (!this.tracking) return;
    this.tracking = false;
    const fire = this.armed();
    this.dragging.set(false);
    if (fire) {
      this.haptics.thud();
      this.offset.set(-this.host.offsetWidth);
      setTimeout(() => this.deleted.emit(), 190);
    } else {
      this.offset.set(0);
    }
  }
}
