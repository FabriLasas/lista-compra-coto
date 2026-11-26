import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Campaign, CotoService } from '../core/coto.service';
import { money } from '../core/format';
import { HapticsService } from '../core/haptics.service';
import { Product } from '../core/models';
import { StoreService } from '../core/store.service';
import { IconComponent } from '../ui/icon.component';
import { ProductRowComponent } from '../ui/product-row.component';
import { PullRefreshComponent } from '../ui/pull-refresh.component';
import { TapDirective } from '../ui/tap.directive';
import { ToastService } from '../ui/toast.service';

/** Las de combo primero: son las que más cambian el ticket. */
const ORDEN = ['x', 'unid', 'llevando', 'dto', 'exclusiv', 'comunidad', 'otras', 'todas'];

function rank(name: string): number {
  const n = name.toLowerCase();
  const i = ORDEN.findIndex((k) => n.includes(k));
  return i < 0 ? ORDEN.length : i;
}

@Component({
  standalone: true,
  imports: [
    DecimalPipe,
    IconComponent,
    ProductRowComponent,
    PullRefreshComponent,
    TapDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-pull-refresh [busy]="loadingCamps()" (refresh)="reload()">
      <div class="mx-auto max-w-lg page-in">
        <header
          class="sticky top-0 z-30 border-b border-line bg-bg/90 px-4 pb-2.5 backdrop-blur-xl"
          style="padding-top: calc(var(--safe-top) + 0.85rem)"
        >
          <h1 class="text-[26px] font-extrabold leading-none tracking-tight">Promos</h1>
          <p class="mt-1.5 text-[11.5px] font-medium text-muted first-letter:uppercase">{{ hoy }}</p>

          @if (campaigns().length) {
            <div class="-mx-4 mt-2.5 flex gap-1.5 overflow-x-auto px-4 pb-0.5">
              @for (c of campaigns(); track c.name) {
                <button
                  type="button"
                  appTap="select"
                  class="chip shrink-0 whitespace-nowrap ring-1 transition active:scale-95"
                  [class]="
                    active() === c.name
                      ? 'bg-accent text-onAccent ring-transparent'
                      : 'bg-surface2 text-muted ring-line'
                  "
                  (click)="pick(c)"
                >
                  {{ c.name }}
                  <span class="tnum opacity-70">{{ c.count | number }}</span>
                </button>
              }
            </div>
          }
        </header>

        <div class="space-y-3 px-4 pb-4 pt-4">
          <!-- ------------------------------------------- promos de tu lista -->
          @if (enLista().length) {
            <section class="card overflow-hidden rise">
              <div class="flex items-center gap-2.5 border-b border-line px-4 py-3">
                <span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-ok/15 text-ok">
                  <app-icon name="tag" [size]="15" [stroke]="2.4" />
                </span>
                <div class="min-w-0 flex-1">
                  <p class="text-[13.5px] font-extrabold leading-tight">Promos en tu lista</p>
                  <p class="text-[10.5px] font-semibold text-muted">
                    {{ enLista().length }}
                    {{ enLista().length === 1 ? 'producto tiene' : 'productos tienen' }}
                    promo hoy
                  </p>
                </div>
                <span class="tnum shrink-0 text-[13.5px] font-extrabold text-ok">
                  −{{ money(ahorroLista()) }}
                </span>
              </div>
              @for (l of enLista(); track l.item.productId) {
                <button
                  type="button"
                  class="flex w-full items-center gap-2.5 border-b border-line px-4 py-2 text-left last:border-0"
                  (click)="abrir(l.product)"
                >
                  <span class="chip shrink-0 bg-accent text-onAccent">
                    {{ l.calc.applied?.label }}
                  </span>
                  <span class="min-w-0 flex-1 truncate text-[12.5px] font-semibold">
                    {{ l.product.name }}
                  </span>
                  <span class="tnum shrink-0 text-[11.5px] font-bold text-ok">
                    −{{ money(l.calc.saving) }}
                  </span>
                </button>
              }
            </section>
          }

          <!-- --------------------------------------------- casi -->
          @if (casi().length) {
            <section class="card p-4 rise">
              <p class="flex items-center gap-1.5 text-[12px] font-bold text-warn">
                <app-icon name="info" [size]="14" [stroke]="2.4" />
                Te falta poco para {{ casi().length }}
                {{ casi().length === 1 ? 'promo' : 'promos' }}
              </p>
              <ul class="mt-1.5 space-y-1">
                @for (l of casi(); track l.item.productId) {
                  <li>
                    <button
                      type="button"
                      appTap="press"
                      class="flex w-full items-center gap-1.5 text-left text-[11.5px] font-medium
                             text-warn/90 active:scale-[.99]"
                      (click)="completar(l)"
                    >
                      <span class="min-w-0 flex-1 truncate">
                        +{{ l.calc.pending[0].missing }} de
                        <span class="font-bold">{{ l.product.name }}</span>
                        → {{ l.calc.pending[0].promo.label }}
                      </span>
                      <span class="shrink-0 font-extrabold underline">Sumar</span>
                    </button>
                  </li>
                }
              </ul>
            </section>
          }

          <!-- --------------------------------------------- catálogo de promos -->
          @if (error()) {
            <div class="card flex items-start gap-3 p-4">
              <app-icon name="wifiOff" [size]="20" class="mt-0.5 shrink-0 text-accent" />
              <div class="min-w-0 flex-1">
                <p class="text-[13px] font-bold">No se pudieron traer las promos</p>
                <p class="mt-0.5 text-[11.5px] text-muted">{{ error() }}</p>
              </div>
              <button appTap class="btn-ghost h-9 shrink-0 px-3 text-[12px]" (click)="reload()">
                Reintentar
              </button>
            </div>
          }

          @if (loadingCamps() && !campaigns().length) {
            @for (i of [1, 2, 3, 4]; track i) {
              <div class="skeleton h-[92px] w-full"></div>
            }
          } @else if (active()) {
            <p class="text-[11px] font-semibold text-muted">
              {{ total() | number }} producto{{ total() === 1 ? '' : 's' }} en “{{ active() }}”
            </p>
            @if (loading() && !results().length) {
              <div class="space-y-2">
                @for (i of [1, 2, 3, 4]; track i) {
                  <div class="skeleton h-[92px] w-full"></div>
                }
              </div>
            } @else {
              <div class="card divide-y divide-line overflow-hidden">
                @for (p of results(); track p.id) {
                  <app-product-row
                    [product]="p"
                    [store]="store.settings().store"
                    [qty]="store.qtyOf(p.id)"
                    [tracked]="store.isTracked(p.id)"
                    (add)="agregar($event)"
                    (qtyChange)="store.setQty(p.id, $event)"
                    (track)="seguir($event)"
                    (open)="abrir($event)"
                  />
                }
              </div>
              @if (results().length < total()) {
                <button
                  type="button"
                  appTap="press"
                  class="btn-ghost h-11 w-full text-[13px]"
                  [disabled]="loading()"
                  (click)="masResultados()"
                >
                  {{ loading() ? 'Cargando…' : 'Ver más' }}
                </button>
              }
            }
          }

          <p class="px-1 pt-1 text-center text-[10.5px] leading-relaxed text-muted">
            Son las promociones que COTO tiene publicadas hoy en su catálogo. Los descuentos por
            banco o tarjeta que cambian según el día de la semana no los publica de forma
            consultable: esos conviene confirmarlos en la caja o en cotodigital.
          </p>
        </div>
      </div>
    </app-pull-refresh>
  `,
})
export class PromosPage {
  private coto = inject(CotoService);
  private toast = inject(ToastService);
  private haptics = inject(HapticsService);
  private router = inject(Router);
  store = inject(StoreService);

  money = money;
  hoy = new Date().toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  campaigns = signal<Campaign[]>([]);
  active = signal<string | null>(null);
  results = signal<Product[]>([]);
  total = signal(0);
  page = signal(1);
  loading = signal(false);
  loadingCamps = signal(true);
  error = signal<string | null>(null);

  /** Productos de tu lista que hoy tienen una promo aplicada. */
  enLista = computed(() => this.store.lines().filter((l) => !!l.calc.applied));
  ahorroLista = computed(() =>
    Math.round(this.enLista().reduce((n, l) => n + l.calc.saving, 0) * 100) / 100,
  );
  casi = computed(() => this.store.pendingPromoLines());

  constructor() {
    void this.reload();
  }

  async reload() {
    this.loadingCamps.set(true);
    this.error.set(null);
    try {
      const list = await this.coto.campaigns();
      // combos primero, después descuentos, y las bolsas grandes al final
      list.sort((a, b) => rank(a.name) - rank(b.name) || b.count - a.count);
      this.campaigns.set(list);
      if (list.length && !this.active()) await this.pick(list[0]);
    } catch (e: any) {
      this.error.set(e?.message || 'Sin conexión');
    } finally {
      this.loadingCamps.set(false);
    }
  }

  async pick(c: Campaign) {
    this.active.set(c.name);
    this.page.set(1);
    await this.cargar(true);
  }

  masResultados() {
    this.page.set(this.page() + 1);
    void this.cargar(false);
  }

  private async cargar(reset: boolean) {
    const name = this.active();
    if (!name) return;
    this.loading.set(true);
    try {
      const r = await this.coto.browseCampaign(name, { page: this.page(), perPage: 30 });
      this.results.set(reset ? r.products : [...this.results(), ...r.products]);
      this.total.set(r.total);
    } catch (e: any) {
      this.error.set(e?.message || 'Sin conexión');
      if (reset) this.results.set([]);
    } finally {
      this.loading.set(false);
    }
  }

  async agregar(p: Product) {
    this.haptics.press();
    await this.store.addProduct(p);
    this.toast.ok(`${p.name} agregado`, {
      label: 'Ver lista',
      run: () => void this.router.navigate(['/compra']),
    });
  }

  async seguir(p: Product) {
    this.haptics.tap();
    const on = await this.store.toggleTracked(p);
    this.toast.info(on ? 'Siguiendo el precio' : 'Dejaste de seguir el precio');
  }

  abrir(p: Product) {
    void this.store.cacheProduct(p);
    void this.router.navigate(['/producto', p.id]);
  }

  async completar(l: { item: { productId: string; qty: number }; calc: { pending: { missing: number }[] } }) {
    const missing = l.calc.pending[0] ? l.calc.pending[0].missing : 0;
    if (missing <= 0) return;
    await this.store.setQty(l.item.productId, l.item.qty + missing);
  }
}
