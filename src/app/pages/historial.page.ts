import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DbService } from '../core/db.service';
import { HapticsService } from '../core/haptics.service';
import { money, relTime } from '../core/format';
import { PricePoint, Product } from '../core/models';
import { StoreService } from '../core/store.service';
import { IconComponent } from '../ui/icon.component';
import { PullRefreshComponent } from '../ui/pull-refresh.component';
import { SparklineComponent } from '../ui/sparkline.component';
import { TapDirective } from '../ui/tap.directive';
import { ToastService } from '../ui/toast.service';

interface HistRow {
  product: Product;
  points: PricePoint[];
  current: number;
  first: number;
  prev: number | null;
  deltaPct: number;
  deltaAbs: number;
  min: number;
  max: number;
  lastT: number;
  inCart: boolean;
  tracked: boolean;
}

type Filter = 'todos' | 'lista' | 'seguidos' | 'cambios';
type Order = 'recientes' | 'suben' | 'bajan' | 'nombre';

@Component({
  standalone: true,
  imports: [DecimalPipe, IconComponent, SparklineComponent, PullRefreshComponent, TapDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-pull-refresh [busy]="store.sync().running" (refresh)="update()">
    <div class="mx-auto max-w-lg page-in">
      <header
        class="sticky top-0 z-30 border-b border-line bg-bg/90 px-4 pb-2.5 backdrop-blur-xl"
        style="padding-top: calc(var(--safe-top) + 0.85rem)"
      >
        <div class="flex items-start justify-between gap-3">
          <div>
            <h1 class="text-[26px] font-extrabold leading-none tracking-tight">
              Historial de precios
            </h1>
            <p class="mt-1.5 text-[11.5px] font-medium text-muted">
              {{ rows().length }} producto{{ rows().length === 1 ? '' : 's' }} con registro ·
              {{ branchLabel() }}
            </p>
          </div>
          <button
            type="button"
            appTap="press"
            class="btn-accent h-10 shrink-0 gap-1.5 px-3.5 text-[12.5px]"
            [disabled]="store.sync().running"
            (click)="update()"
          >
            <app-icon
              name="refresh"
              [size]="16"
              [stroke]="2.4"
              [class.animate-spin]="store.sync().running"
            />
            Actualizar
          </button>
        </div>

        <div class="-mx-4 mt-2.5 flex gap-1.5 overflow-x-auto px-4 pb-0.5">
          @for (f of filters; track f.id) {
            <button
              type="button"
              appTap="select"
              class="chip shrink-0 whitespace-nowrap ring-1 transition active:scale-95"
              [class]="
                filter() === f.id ? 'bg-ink text-bg ring-transparent' : 'bg-surface2 text-muted ring-line'
              "
              (click)="filter.set(f.id); reload()"
            >
              {{ f.label }}
            </button>
          }
          <span class="w-px shrink-0 bg-line"></span>
          @for (o of orders; track o.id) {
            <button
              type="button"
              appTap="select"
              class="chip shrink-0 whitespace-nowrap ring-1 transition active:scale-95"
              [class]="
                order() === o.id ? 'bg-accent text-onAccent ring-transparent' : 'bg-surface2 text-muted ring-line'
              "
              (click)="order.set(o.id)"
            >
              {{ o.label }}
            </button>
          }
        </div>
      </header>

      <section class="space-y-3 px-4 pb-4 pt-4">
        @if (loading()) {
          @for (i of [1, 2, 3]; track i) {
            <div class="skeleton h-40 w-full"></div>
          }
        } @else if (!visible().length) {
          <div class="flex flex-col items-center px-8 pt-20 text-center animate-fade-up">
            <div class="grid h-20 w-20 place-items-center rounded-3xl bg-surface2 text-muted">
              <app-icon name="chart" [size]="34" [stroke]="1.6" />
            </div>
            <h2 class="mt-5 text-[19px] font-extrabold">Todavía no hay historial</h2>
            <p class="mt-1.5 max-w-[19rem] text-[13px] leading-relaxed text-muted">
              Cada vez que tocás <span class="font-bold text-ink">Actualizar precios</span> se
              guarda el valor del día de los productos de tu lista y de los que seguís. Con dos o
              más registros vas a ver la curva.
            </p>
            <button appTap="press" class="btn-accent mt-6 h-11 gap-2 px-5 text-[14px]" (click)="update()">
              <app-icon name="refresh" [size]="17" [stroke]="2.4" />
              Registrar precios de hoy
            </button>
          </div>
        } @else {
          @for (r of visible(); track r.product.id; let i = $index) {
            <article class="card overflow-hidden rise" [style.animation-delay]="delay(i)">
              <button
                type="button"
                class="flex w-full items-start gap-3 p-3.5 text-left"
                (click)="open(r)"
              >
                <div
                  class="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl
                         border border-line bg-white"
                >
                  @if (r.product.image) {
                    <img
                      [src]="r.product.image"
                      [alt]="r.product.name"
                      loading="lazy"
                      class="h-full w-full object-contain p-1"
                    />
                  } @else {
                    <app-icon name="package" [size]="20" class="text-muted/60" />
                  }
                </div>

                <div class="min-w-0 flex-1">
                  @if (r.product.brand) {
                    <p class="truncate text-[10px] font-bold uppercase tracking-wide text-muted">
                      {{ r.product.brand }}
                    </p>
                  }
                  <p class="line-clamp-2 text-[13px] font-semibold leading-tight">
                    {{ r.product.name }}
                  </p>
                  <div class="mt-1 flex items-center gap-2">
                    <span class="tnum text-[17px] font-extrabold leading-none">
                      {{ money(r.current) }}
                    </span>
                    @if (r.prev !== null && r.deltaAbs !== 0) {
                      <span
                        class="chip"
                        [class]="
                          r.deltaAbs > 0 ? 'bg-accent/12 text-accent' : 'bg-ok/14 text-ok'
                        "
                      >
                        <app-icon
                          [name]="r.deltaAbs > 0 ? 'arrowUp' : 'arrowDown'"
                          [size]="11"
                          [stroke]="3"
                        />
                        {{ r.deltaPct > 0 ? '+' : '' }}{{ r.deltaPct | number: '1.0-1' }}%
                      </span>
                    }
                  </div>
                  <p class="mt-1 text-[10.5px] font-medium text-muted">
                    {{ r.points.length }} registro{{ r.points.length === 1 ? '' : 's' }} ·
                    últ. {{ rel(r.lastT) }}
                    @if (r.inCart) { · <span class="text-accent">en tu lista</span> }
                  </p>
                </div>

                <button
                  type="button"
                  class="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line
                         transition active:scale-90"
                  [class]="r.tracked ? 'bg-warn/15 text-warn border-warn/30' : 'bg-surface2 text-muted'"
                  [attr.aria-label]="r.tracked ? 'Dejar de seguir' : 'Seguir precio'"
                  (click)="toggleTrack(r, $event)"
                >
                  <app-icon name="star" [size]="15" [stroke]="r.tracked ? 0 : 2" />
                </button>
              </button>

              <div class="border-t border-line px-3.5 pb-3 pt-3">
                <app-sparkline
                  [points]="r.points"
                  [color]="r.deltaAbs > 0 ? 'rgb(var(--c-accent))' : 'rgb(var(--c-ok))'"
                />
              </div>

              @if (r.points.length >= 2) {
                <div class="grid grid-cols-3 divide-x divide-line border-t border-line text-center">
                  <div class="px-2 py-2">
                    <p class="text-[9.5px] font-bold uppercase tracking-wider text-muted">Primero</p>
                    <p class="tnum text-[12px] font-extrabold">{{ money(r.first) }}</p>
                  </div>
                  <div class="px-2 py-2">
                    <p class="text-[9.5px] font-bold uppercase tracking-wider text-muted">Mínimo</p>
                    <p class="tnum text-[12px] font-extrabold text-ok">{{ money(r.min) }}</p>
                  </div>
                  <div class="px-2 py-2">
                    <p class="text-[9.5px] font-bold uppercase tracking-wider text-muted">Máximo</p>
                    <p class="tnum text-[12px] font-extrabold text-accent">{{ money(r.max) }}</p>
                  </div>
                </div>
              }
            </article>
          }
        }
      </section>
    </div>
    </app-pull-refresh>
  `,
})
export class HistorialPage {
  private db = inject(DbService);
  private haptics = inject(HapticsService);
  private toast = inject(ToastService);
  private router = inject(Router);
  store = inject(StoreService);

  money = money;
  rel = relTime;

  branchLabel = computed(() => {
    const b = this.store.branch();
    return b ? `Suc. ${b.id} · ${b.name}` : 'lista ' + this.store.settings().store;
  });

  /** Escalona la entrada de las tarjetas. */
  delay(i: number) {
    return Math.min(i, 6) * 45 + 'ms';
  }

  filters: { id: Filter; label: string }[] = [
    { id: 'todos', label: 'Todos' },
    { id: 'lista', label: 'En mi lista' },
    { id: 'seguidos', label: 'Seguidos' },
    { id: 'cambios', label: 'Con cambios' },
  ];
  orders: { id: Order; label: string }[] = [
    { id: 'recientes', label: 'Recientes' },
    { id: 'suben', label: 'Subieron' },
    { id: 'bajan', label: 'Bajaron' },
  ];

  filter = signal<Filter>('todos');
  order = signal<Order>('recientes');
  loading = signal(true);
  rows = signal<HistRow[]>([]);

  visible = computed(() => {
    const f = this.filter();
    const o = this.order();
    let list = [...this.rows()];
    if (f === 'lista') list = list.filter((r) => r.inCart);
    if (f === 'seguidos') list = list.filter((r) => r.tracked);
    if (f === 'cambios') list = list.filter((r) => r.points.length >= 2 && r.deltaAbs !== 0);
    if (o === 'suben') list.sort((a, b) => b.deltaPct - a.deltaPct);
    else if (o === 'bajan') list.sort((a, b) => a.deltaPct - b.deltaPct);
    else list.sort((a, b) => b.lastT - a.lastT);
    return list;
  });

  constructor() {
    void this.reload();
  }

  async reload() {
    this.loading.set(true);
    try {
      const all = await this.db.allHistory();
      const byProduct = new Map<string, PricePoint[]>();
      for (const p of all) {
        const arr = byProduct.get(p.productId);
        if (arr) arr.push(p);
        else byProduct.set(p.productId, [p]);
      }
      const cartIds = new Set(this.store.cartItems().map((i) => i.productId));
      const tracked = this.store.trackedIds();
      const products = this.store.products();
      const rows: HistRow[] = [];
      for (const [id, pts] of byProduct) {
        const product = products.get(id);
        if (!product) continue;
        const points = pts.sort((a, b) => a.t - b.t);
        const prices = points.map((p) => p.price);
        const current = prices[prices.length - 1];
        const prev = prices.length >= 2 ? prices[prices.length - 2] : null;
        const deltaAbs = prev !== null ? current - prev : 0;
        rows.push({
          product,
          points,
          current,
          first: prices[0],
          prev,
          deltaAbs,
          deltaPct: prev ? ((current - prev) / prev) * 100 : 0,
          min: Math.min(...prices),
          max: Math.max(...prices),
          lastT: points[points.length - 1].t,
          inCart: cartIds.has(id),
          tracked: tracked.has(id),
        });
      }
      this.rows.set(rows);
    } finally {
      this.loading.set(false);
    }
  }

  open(r: HistRow) {
    void this.router.navigate(['/producto', r.product.id]);
  }

  async toggleTrack(r: HistRow, ev: Event) {
    ev.stopPropagation();
    const on = await this.store.toggleTracked(r.product);
    this.toast.info(on ? 'Siguiendo el precio' : 'Dejaste de seguir el precio');
    await this.reload();
  }

  async update() {
    try {
      const res = await this.store.updatePrices('all');
      await this.reload();
      if (res.updated) this.haptics.success();
      if (res.changed) this.toast.ok(`${res.changed} precio${res.changed === 1 ? '' : 's'} cambió`);
      else if (res.updated) this.toast.ok('Precios al día');
      else this.toast.info('Agregá productos a tu lista para seguir sus precios');
    } catch {
      this.haptics.error();
      this.toast.error('No se pudo conectar con COTO');
    }
  }
}
