import { ChangeDetectionStrategy, Component, Input, computed, signal } from '@angular/core';
import { PricePoint } from '../core/models';
import { money, shortDate } from '../core/format';

interface Pt {
  x: number;
  y: number;
  p: PricePoint;
}

/** Grafico de la evolucion del precio de un producto. */
@Component({
  selector: 'app-sparkline',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (pts().length >= 2) {
      <div class="relative">
        <svg
          [attr.viewBox]="'0 0 ' + W + ' ' + H"
          class="w-full"
          [style.height.px]="H"
          preserveAspectRatio="none"
          role="img"
          aria-label="Evolución del precio"
        >
          <defs>
            <linearGradient [attr.id]="gid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" [attr.stop-color]="color" stop-opacity="0.28" />
              <stop offset="100%" [attr.stop-color]="color" stop-opacity="0" />
            </linearGradient>
          </defs>

          <path [attr.d]="area()" [attr.fill]="'url(#' + gid + ')'" />
          <path
            [attr.d]="line()"
            fill="none"
            [attr.stroke]="color"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            vector-effect="non-scaling-stroke"
          />
          @for (pt of pts(); track pt.p.key; let last = $last) {
            @if (last) {
              <circle [attr.cx]="pt.x" [attr.cy]="pt.y" r="3.5" [attr.fill]="color" />
            }
          }
        </svg>

        <div class="mt-1.5 flex items-center justify-between text-[10px] font-semibold text-muted">
          <span>{{ firstDate() }}</span>
          <span class="tnum">mín {{ minLabel() }} · máx {{ maxLabel() }}</span>
          <span>{{ lastDate() }}</span>
        </div>
      </div>
    } @else {
      <div
        class="flex h-[56px] items-center justify-center rounded-xl border border-dashed border-line
               text-[11px] font-medium text-muted"
      >
        Todavía no hay suficientes registros — actualizá precios para ir armando el historial
      </div>
    }
  `,
})
export class SparklineComponent {
  readonly W = 300;
  readonly H = 64;
  readonly gid = 'spark' + Math.random().toString(36).slice(2, 8);

  private _points = signal<PricePoint[]>([]);
  @Input() set points(v: PricePoint[]) {
    this._points.set(v || []);
  }
  @Input() color = 'rgb(var(--c-accent))';

  readonly pts = computed<Pt[]>(() => {
    const list = [...this._points()].sort((a, b) => a.t - b.t);
    if (list.length < 2) return [];
    const prices = list.map((p) => p.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const span = max - min || Math.max(1, max * 0.05);
    const pad = 8;
    const t0 = list[0].t;
    const tSpan = list[list.length - 1].t - t0 || 1;
    return list.map((p) => ({
      // si todos los puntos son del mismo dia, se reparten parejo
      x: pad + ((p.t - t0) / tSpan) * (this.W - pad * 2),
      y: this.H - pad - ((p.price - min) / span) * (this.H - pad * 2),
      p,
    }));
  });

  line = computed(() => {
    const pts = this.pts();
    if (!pts.length) return '';
    return pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ');
  });

  area = computed(() => {
    const pts = this.pts();
    if (!pts.length) return '';
    const d = this.line();
    return (
      d +
      ' L' + pts[pts.length - 1].x.toFixed(1) + ' ' + this.H +
      ' L' + pts[0].x.toFixed(1) + ' ' + this.H + ' Z'
    );
  });

  /** ordenados por fecha: las etiquetas no pueden depender del orden de entrada */
  private sorted = computed(() => [...this._points()].sort((a, b) => a.t - b.t));

  minLabel = computed(() => money(Math.min(...this._points().map((p) => p.price))));
  maxLabel = computed(() => money(Math.max(...this._points().map((p) => p.price))));
  firstDate = computed(() => {
    const l = this.sorted();
    return l.length ? shortDate(l[0].t) : '';
  });
  lastDate = computed(() => {
    const l = this.sorted();
    return l.length ? shortDate(l[l.length - 1].t) : '';
  });
}
