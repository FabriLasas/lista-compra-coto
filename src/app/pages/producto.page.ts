import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CotoService } from '../core/coto.service';
import { DbService } from '../core/db.service';
import { fullDate, money } from '../core/format';
import { PricePoint, Product } from '../core/models';
import { calcLine, priceOf, promosOf, promoTotal } from '../core/promo';
import { StoreService } from '../core/store.service';
import { sucursalById } from '../core/sucursales';
import { IconComponent } from '../ui/icon.component';
import { PromoBadgeComponent } from '../ui/promo-badge.component';
import { QtyStepperComponent } from '../ui/qty-stepper.component';
import { SparklineComponent } from '../ui/sparkline.component';
import { TapDirective } from '../ui/tap.directive';
import { ToastService } from '../ui/toast.service';

@Component({
  standalone: true,
  imports: [
    DecimalPipe,
    IconComponent,
    QtyStepperComponent,
    PromoBadgeComponent,
    SparklineComponent,
    TapDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-lg pb-6 page-in-push">
      <header
        class="sticky top-0 z-30 flex items-center gap-2 border-b border-line bg-bg/90 px-3 pb-2.5
               backdrop-blur-xl"
        style="padding-top: calc(var(--safe-top) + 0.6rem)"
      >
        <button
          type="button"
          appTap
          class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface2 active:scale-90"
          aria-label="Volver"
          (click)="back()"
        >
          <app-icon name="chevronRight" [size]="19" [stroke]="2.4" class="rotate-180" />
        </button>
        <p class="min-w-0 flex-1 truncate text-[14px] font-extrabold">
          {{ product()?.name || 'Producto' }}
        </p>
        @if (product(); as p) {
          <button
            type="button"
            class="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line
                   transition active:scale-90"
            appTap
            [class]="store.isTracked(p.id) ? 'bg-warn/15 text-warn border-warn/30' : 'bg-surface2 text-muted'"
            [attr.aria-label]="store.isTracked(p.id) ? 'Dejar de seguir' : 'Seguir precio'"
            (click)="toggleTrack(p)"
          >
            <app-icon name="star" [size]="17" [stroke]="store.isTracked(p.id) ? 0 : 2" />
          </button>
        }
      </header>

      @if (loading()) {
        <div class="space-y-3 p-4">
          <div class="skeleton h-56 w-full"></div>
          <div class="skeleton h-28 w-full"></div>
        </div>
      } @else if (!product()) {
        <div class="flex flex-col items-center px-8 pt-24 text-center">
          <app-icon name="package" [size]="32" class="text-muted/50" />
          <p class="mt-3 text-[15px] font-bold">No encontramos el producto</p>
          <button class="btn-ghost mt-5 h-11 px-5 text-[13px]" (click)="back()">Volver</button>
        </div>
      } @else {
        @if (product(); as p) {
        <!-- ------------------------------------------------------ ficha -->
        <section class="px-4 pt-4">
          <div class="card overflow-hidden">
            <div class="grid place-items-center bg-white p-5">
              @if (p.image) {
                <img
                  [src]="p.image"
                  [alt]="p.name"
                  class="h-44 w-full object-contain"
                  decoding="async"
                />
              } @else {
                <app-icon name="package" [size]="60" class="text-neutral-300" />
              }
            </div>

            <div class="p-4">
              @if (p.brand) {
                <p class="text-[11px] font-bold uppercase tracking-wider text-muted">{{ p.brand }}</p>
              }
              <h1 class="mt-0.5 text-[17px] font-extrabold leading-snug">{{ p.name }}</h1>

              <div class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] font-medium text-muted">
                <span>{{ p.aisle }}@if (p.section) { · {{ p.section }} }</span>
                @if (p.ean) {
                  <span class="opacity-40">·</span>
                  <span class="tnum">EAN {{ p.ean }}</span>
                }
              </div>

              <div class="mt-3 flex items-end gap-2">
                <span class="tnum text-[30px] font-extrabold leading-none">
                  {{ money(unit()) }}
                </span>
                <span class="pb-1 text-[12px] font-semibold text-muted">
                  {{ p.weighable ? 'por kg' : 'por unidad' }}
                </span>
              </div>

              @if (promos().length) {
                <div class="mt-3 space-y-2">
                  @for (pr of promos(); track pr.raw.id) {
                    <div
                      class="flex items-start gap-2.5 rounded-xl border border-line bg-surface2/60 p-2.5"
                    >
                      <app-promo-badge [promo]="pr" />
                      <div class="min-w-0 flex-1">
                        <p class="text-[12px] font-bold leading-tight">{{ pr.detail }}</p>
                        @if (pr.unitPrice) {
                          <p class="tnum mt-0.5 text-[11px] font-semibold text-muted">
                            queda a {{ money(pr.unitPrice) }} c/u
                            @if (pr.groupSize > 1) { llevando {{ pr.groupSize }} }
                          </p>
                        }
                        @if (pr.raw.comments) {
                          <p class="mt-0.5 text-[10.5px] text-muted">{{ pr.raw.comments }}</p>
                        }
                      </div>
                    </div>
                  }
                </div>
              }

              <!-- agregar / cantidad -->
              <div class="mt-4 flex items-center gap-3">
                @if (qty() > 0) {
                  <app-qty-stepper
                    [qty]="qty()"
                    [step]="p.step"
                    [min]="p.minQty"
                    [weighable]="p.weighable"
                    (changed)="store.setQty(p.id, $event)"
                  />
                  <div class="ml-auto text-right">
                    <p class="text-[10.5px] font-bold uppercase tracking-wider text-muted">
                      Subtotal
                    </p>
                    <p class="tnum text-[17px] font-extrabold leading-none">
                      {{ money(lineTotal()) }}
                    </p>
                    @if (lineSaving() > 0) {
                      <p class="tnum text-[11px] font-bold text-ok">
                        ahorrás {{ money(lineSaving()) }}
                      </p>
                    }
                  </div>
                } @else {
                  <button appTap="press" class="btn-accent h-12 w-full gap-2 text-[14px]" (click)="add(p)">
                    <app-icon name="cartPlus" [size]="18" [stroke]="2.2" />
                    Agregar a la compra
                  </button>
                }
              </div>
            </div>
          </div>
        </section>

        <!-- ------------------------------------------ simulador de promo -->
        @if (bestPromo(); as bp) {
          @if (bp.groupSize > 1) {
            <section class="px-4 pt-3">
              <div class="card p-4">
                <h2 class="text-[12px] font-bold uppercase tracking-wider text-muted">
                  Cuánto pagás según cuánto llevás
                </h2>
                <div class="mt-2.5 grid grid-cols-4 gap-2">
                  @for (n of simQtys(); track n) {
                    <div
                      class="rounded-xl border p-2 text-center"
                      [class]="
                        n === qty()
                          ? 'border-accent bg-accent/8'
                          : 'border-line bg-surface2/50'
                      "
                    >
                      <p class="tnum text-[11px] font-bold text-muted">{{ n }} un.</p>
                      <p class="tnum text-[12.5px] font-extrabold leading-tight">
                        {{ money(simTotal(n)) }}
                      </p>
                      @if (simSaving(n) > 0) {
                        <p class="tnum text-[9.5px] font-bold text-ok">−{{ money(simSaving(n)) }}</p>
                      }
                    </div>
                  }
                </div>
              </div>
            </section>
          }
        }

        <!-- ------------------------------------------------- historial -->
        <section class="px-4 pt-3">
          <div class="card p-4">
            <div class="flex items-center justify-between">
              <h2 class="text-[12px] font-bold uppercase tracking-wider text-muted">
                Historial de precios
              </h2>
              @if (points().length >= 2) {
                <span
                  class="chip"
                  [class]="delta() > 0 ? 'bg-accent/12 text-accent' : delta() < 0 ? 'bg-ok/14 text-ok' : 'bg-surface2 text-muted'"
                >
                  {{ delta() > 0 ? '+' : '' }}{{ deltaPct() | number: '1.0-1' }}% desde el inicio
                </span>
              }
            </div>

            <div class="mt-3">
              <app-sparkline
                [points]="points()"
                [color]="delta() > 0 ? 'rgb(var(--c-accent))' : 'rgb(var(--c-ok))'"
              />
            </div>

            @if (points().length) {
              <ul class="mt-3 divide-y divide-line">
                @for (pt of reversedPoints(); track pt.key) {
                  <li class="flex items-center justify-between py-2">
                    <div>
                      <p class="text-[12px] font-semibold">{{ date(pt.t) }}</p>
                      @if (pt.promo) {
                        <p class="text-[10.5px] font-medium text-muted">con {{ pt.promo }}</p>
                      }
                    </div>
                    <span class="tnum text-[13px] font-extrabold">{{ money(pt.price) }}</span>
                  </li>
                }
              </ul>
            }

            <button
              appTap="press"
              class="btn-ghost mt-3 h-10 w-full text-[12.5px]"
              [disabled]="refreshing()"
              (click)="refresh()"
            >
              <app-icon
                name="refresh"
                [size]="15"
                [stroke]="2.4"
                [class.animate-spin]="refreshing()"
              />
              {{ refreshing() ? 'Consultando…' : 'Registrar precio de hoy' }}
            </button>
          </div>
        </section>

        <!-- ------------------------------------------- precio por sucursal -->
        @if (storeRows().length > 1) {
          <section class="px-4 pt-3">
            <div class="card p-4">
              <h2 class="text-[12px] font-bold uppercase tracking-wider text-muted">
                Precio por lista
              </h2>
              <ul class="mt-2 divide-y divide-line">
                @for (s of storeRows(); track s.store) {
                  <li class="flex items-center justify-between py-2">
                    <button
                      type="button"
                      appTap="select"
                      class="flex items-center gap-2 text-left"
                      (click)="useStore(s.store)"
                    >
                      <span
                        class="grid h-6 w-6 place-items-center rounded-full text-[10px] font-extrabold"
                        [class]="
                          s.store === store.settings().store
                            ? 'bg-accent text-onAccent'
                            : 'bg-surface2 text-muted'
                        "
                      >
                        <app-icon name="store" [size]="12" />
                      </span>
                      <span class="text-[12.5px] font-semibold">{{ listLabel(s.store) }}</span>
                      @if (s.store === store.settings().store) {
                        <span class="chip bg-accent/12 text-accent">actual</span>
                      }
                    </button>
                    <span class="tnum text-[13px] font-bold">{{ money(s.price) }}</span>
                  </li>
                }
              </ul>
              <p class="mt-2 text-[10.5px] leading-relaxed text-muted">
                COTO publica 35 listas de precios y 30 de ellas son idénticas. Tocá una para usarla
                en todos los cálculos.
              </p>
            </div>
          </section>
        }
        }
      }
    </div>
  `,
})
export class ProductoPage {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private db = inject(DbService);
  private coto = inject(CotoService);
  private toast = inject(ToastService);
  store = inject(StoreService);

  money = money;
  date = fullDate;

  id = signal<string>('');
  product = signal<Product | null>(null);
  points = signal<PricePoint[]>([]);
  loading = signal(true);
  refreshing = signal(false);

  constructor() {
    const id = this.route.snapshot.paramMap.get('id') || '';
    this.id.set(id);
    void this.load(id);
  }

  private async load(id: string) {
    this.loading.set(true);
    try {
      let p = this.store.products().get(id) || (await this.db.getProduct(id)) || null;
      if (!p) {
        const got = await this.coto.itemsByIds([id]);
        p = got[0] || null;
        if (p) await this.store.cacheProduct(p);
      }
      this.product.set(p);
      this.points.set(await this.db.historyOf(id));
    } catch {
      this.product.set(this.store.products().get(id) || null);
    } finally {
      this.loading.set(false);
    }
  }

  qty = computed(() => this.store.qtyOf(this.id()));
  promos = computed(() => {
    const p = this.product();
    return p ? promosOf(p) : [];
  });
  unit = computed(() => {
    const p = this.product();
    return p ? priceOf(p, this.store.settings().store) : 0;
  });
  bestPromo = computed(() => {
    const list = this.promos().filter((x) => x.unitPrice != null);
    if (!list.length) return null;
    return list.reduce((a, b) => ((a.unitPrice ?? 0) <= (b.unitPrice ?? 0) ? a : b));
  });

  private line = computed(() => {
    const p = this.product();
    if (!p) return null;
    const s = this.store.settings();
    return calcLine(p, Math.max(this.qty(), 0), s.store, s.applyPaymentDiscounts);
  });
  lineTotal = computed(() => this.line()?.total ?? 0);
  lineSaving = computed(() => this.line()?.saving ?? 0);

  simQtys = computed(() => {
    const g = this.bestPromo()?.groupSize ?? 1;
    return [1, g, g * 2, g * 3].filter((v, i, a) => a.indexOf(v) === i).slice(0, 4);
  });

  simTotal(n: number): number {
    const bp = this.bestPromo();
    const u = this.unit();
    if (!bp) return n * u;
    return promoTotal(bp, n, u);
  }
  simSaving(n: number): number {
    return Math.max(0, n * this.unit() - this.simTotal(n));
  }

  reversedPoints = computed(() => [...this.points()].reverse().slice(0, 12));
  delta = computed(() => {
    const p = this.points();
    return p.length >= 2 ? p[p.length - 1].price - p[0].price : 0;
  });
  deltaPct = computed(() => {
    const p = this.points();
    return p.length >= 2 && p[0].price ? ((p[p.length - 1].price - p[0].price) / p[0].price) * 100 : 0;
  });

  storeRows = computed(() => {
    const p = this.product();
    if (!p) return [];
    return Object.entries(p.prices || {})
      .map(([store, price]) => ({ store, price }))
      .sort((a, b) => a.price - b.price || a.store.localeCompare(b.store));
  });

  back() {
    if (history.length > 1) history.back();
    else void this.router.navigate(['/compra']);
  }

  async add(p: Product) {
    await this.store.addProduct(p);
    this.toast.ok('Agregado a la compra');
  }

  async toggleTrack(p: Product) {
    const on = await this.store.toggleTracked(p);
    this.toast.info(on ? 'Siguiendo el precio' : 'Dejaste de seguir el precio');
  }

  /** Nombre lindo para un codigo de lista: si coincide con una sucursal, la nombra. */
  listLabel(code: string): string {
    const su = sucursalById(String(Number(code)));
    return su ? `${su.id} · ${su.name}` : 'Lista ' + code;
  }

  async useStore(code: string) {
    const su = sucursalById(String(Number(code)));
    if (su) {
      await this.store.setBranch(su.id);
      this.toast.ok(`Usando ${su.id} · ${su.name}`);
    } else {
      await this.store.patchSettings({ store: code });
      this.toast.ok('Usando la lista ' + code);
    }
  }

  async refresh() {
    const id = this.id();
    this.refreshing.set(true);
    try {
      const got = await this.coto.itemsByIds([id]);
      if (got[0]) {
        await this.store.cacheProduct(got[0]);
        this.product.set(got[0]);
        this.points.set(await this.db.historyOf(id));
        this.toast.ok('Precio registrado');
      } else {
        this.toast.error('COTO ya no publica este producto');
      }
    } catch {
      this.toast.error('No se pudo consultar COTO');
    } finally {
      this.refreshing.set(false);
    }
  }
}
