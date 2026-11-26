import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { money, relTime } from '../core/format';
import { HapticsService } from '../core/haptics.service';
import { CartItem } from '../core/models';
import { AisleGroup, CartLine, StoreService } from '../core/store.service';
import { IconComponent } from '../ui/icon.component';
import { MoneyComponent } from '../ui/money.component';
import { PromoBadgeComponent } from '../ui/promo-badge.component';
import { PullRefreshComponent } from '../ui/pull-refresh.component';
import { QtyStepperComponent } from '../ui/qty-stepper.component';
import { SwipeRowComponent } from '../ui/swipe-row.component';
import { TapDirective } from '../ui/tap.directive';
import { ToastService } from '../ui/toast.service';

@Component({
  standalone: true,
  imports: [
    RouterLink,
    IconComponent,
    QtyStepperComponent,
    PromoBadgeComponent,
    PullRefreshComponent,
    SwipeRowComponent,
    MoneyComponent,
    TapDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-pull-refresh [busy]="store.sync().running" (refresh)="update()">
      <div class="mx-auto max-w-lg page-in">
        <!-- ----------------------------------------------------- encabezado -->
        <header
          class="sticky top-0 z-30 border-b border-line bg-bg/90 px-4 pb-3 backdrop-blur-xl"
          style="padding-top: calc(var(--safe-top) + 0.85rem)"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <h1
                class="font-extrabold leading-none tracking-tight transition-all duration-200"
                [class]="isCompact() ? 'text-[19px]' : 'text-[26px]'"
              >
                Mi compra
              </h1>
              <p class="mt-1.5 flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
                <app-icon name="store" [size]="13" />
                {{ branchLabel() }}
                <span class="opacity-40">·</span>
                {{ syncLabel() }}
              </p>
            </div>

            <div class="flex shrink-0 items-center gap-2">
              <!-- al bajar, el total sube al encabezado -->
              @if (isCompact()) {
                <span class="tnum text-[17px] font-extrabold animate-pop-in">
                  {{ money(totals().total) }}
                </span>
              }
              <button
                type="button"
                appTap="press"
                class="btn-accent shrink-0 gap-1.5 transition-all"
                [class]="isCompact() ? 'h-10 w-10 px-0' : 'h-10 px-3.5 text-[12.5px]'"
                [disabled]="store.sync().running"
                aria-label="Actualizar precios"
                (click)="update()"
              >
                <app-icon
                  name="refresh"
                  [size]="16"
                  [stroke]="2.4"
                  [class.animate-spin]="store.sync().running"
                />
                @if (!isCompact()) {
                  {{ store.sync().running ? 'Actualizando…' : 'Actualizar precios' }}
                }
              </button>
            </div>
          </div>

          @if (store.sync().running && store.sync().total) {
            <p class="mt-2 text-[11px] font-semibold text-accent">
              {{ store.sync().label }} {{ store.sync().done }}/{{ store.sync().total }}
            </p>
          }
        </header>

        @if (!store.ready()) {
          <div class="space-y-3 p-4">
            @for (i of [1, 2, 3]; track i) {
              <div class="skeleton h-24 w-full"></div>
            }
          </div>
        } @else if (!lines().length) {
          <!-- ---------------------------------------------------- vacío -->
          <div class="flex flex-col items-center px-8 pt-24 text-center rise">
            <div class="grid h-20 w-20 place-items-center rounded-3xl bg-surface2 text-muted">
              <app-icon name="cart" [size]="34" [stroke]="1.6" />
            </div>
            <h2 class="mt-5 text-[19px] font-extrabold">Tu lista está vacía</h2>
            <p class="mt-1.5 max-w-[17rem] text-[13px] leading-relaxed text-muted">
              Buscá productos del catálogo de COTO y agregalos. Se ordenan solos por pasillo para
              que no vuelvas sobre tus pasos.
            </p>
            <a
              routerLink="/buscar"
              appTap="press"
              class="btn-accent mt-6 h-11 gap-2 px-5 text-[14px]"
            >
              <app-icon name="search" [size]="17" [stroke]="2.4" />
              Buscar productos
            </a>
          </div>
        } @else {
          <!-- ------------------------------------------------- estimado -->
          <section class="px-4 pt-4">
            <div class="card overflow-hidden" #estimate>
              <div class="p-4">
                <div class="flex items-end justify-between gap-3">
                  <div class="min-w-0">
                    <p class="text-[11px] font-bold uppercase tracking-wider text-muted">
                      Estimado de la compra
                    </p>
                    <p class="mt-0.5 text-[32px] font-extrabold leading-none tracking-tight">
                      <app-money [value]="totals().total" />
                    </p>
                  </div>
                  <div class="shrink-0 text-right">
                    <p class="tnum text-[13px] font-bold text-ink">{{ totals().lines }}</p>
                    <p class="text-[10.5px] font-semibold text-muted">
                      {{ totals().lines === 1 ? 'producto' : 'productos' }}
                    </p>
                  </div>
                </div>

                @if (totals().saving > 0) {
                  <div
                    class="mt-3 flex items-center gap-2 rounded-xl bg-ok/10 px-3 py-2 text-ok
                           ring-1 ring-inset ring-ok/20 rise"
                  >
                    <app-icon name="tag" [size]="15" [stroke]="2.4" />
                    <p class="text-[12px] font-bold">
                      Ahorrás {{ money(totals().saving) }} con las promos
                    </p>
                    <span class="tnum ml-auto text-[11.5px] font-semibold line-through opacity-70">
                      {{ money(totals().base) }}
                    </span>
                  </div>
                }

                @if (totals().paymentExtra > 0 && !store.settings().applyPaymentDiscounts) {
                  <button
                    type="button"
                    appTap="press"
                    class="mt-2 flex w-full items-center gap-2 rounded-xl bg-promo/10 px-3 py-2 text-left
                           text-promo ring-1 ring-inset ring-promo/20 active:scale-[.99]"
                    (click)="togglePayment(true)"
                  >
                    <app-icon name="tag" [size]="15" [stroke]="2.4" />
                    <p class="text-[12px] font-bold leading-tight">
                      Con Comunidad COTO / medio de pago ahorrarías
                      {{ money(totals().paymentExtra) }} más
                    </p>
                    <span class="ml-auto shrink-0 text-[11px] font-extrabold underline">Aplicar</span>
                  </button>
                } @else if (store.settings().applyPaymentDiscounts) {
                  <button
                    type="button"
                    appTap
                    class="mt-2 flex w-full items-center gap-2 rounded-xl bg-surface2 px-3 py-2 text-left
                           active:scale-[.99]"
                    (click)="togglePayment(false)"
                  >
                    <app-icon name="tag" [size]="15" [stroke]="2.4" class="text-promo" />
                    <p class="text-[12px] font-semibold leading-tight text-muted">
                      Incluye descuentos por medio de pago
                    </p>
                    <span class="ml-auto shrink-0 text-[11px] font-bold text-muted underline">
                      Quitar
                    </span>
                  </button>
                }

                @if (pending().length) {
                  <div class="mt-2 rounded-xl bg-warn/10 px-3 py-2 ring-1 ring-inset ring-warn/20">
                    <p class="flex items-center gap-1.5 text-[11.5px] font-bold text-warn">
                      <app-icon name="info" [size]="14" [stroke]="2.4" />
                      Estás cerca de {{ pending().length }}
                      {{ pending().length === 1 ? 'promo' : 'promos' }}
                    </p>
                    <ul class="mt-1 space-y-1">
                      @for (l of pending().slice(0, 3); track l.item.productId) {
                        <li>
                          <button
                            type="button"
                            appTap="press"
                            class="flex w-full items-center gap-1.5 text-left text-[11px] font-medium
                                   text-warn/90 active:scale-[.99]"
                            (click)="completePromo(l)"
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
                  </div>
                }
              </div>

              <!-- progreso de la recorrida -->
              <div class="border-t border-line bg-surface2/60 px-4 py-2.5">
                <div class="flex items-center justify-between text-[11px] font-bold text-muted">
                  <span>{{ checkedCount() }} de {{ totals().lines }} en el carrito</span>
                  <span class="tnum">{{ money(totals().checkedTotal) }}</span>
                </div>
                <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                  <div
                    class="h-full rounded-full bg-ok transition-[width] duration-500 ease-out"
                    [style.width.%]="checkedPct()"
                  ></div>
                </div>
              </div>
            </div>
          </section>

          <!-- ------------------------------------------------- pasillos -->
          <section class="space-y-3 px-4 pb-4 pt-4">
            @for (g of groups(); track g.aisle; let gi = $index) {
              <div class="card overflow-hidden rise" [style.animation-delay]="delay(gi)">
                <button
                  type="button"
                  appTap="select"
                  class="flex w-full items-center gap-2.5 px-4 py-3 text-left active:bg-surface2"
                  [attr.aria-expanded]="!collapsed().has(g.aisle)"
                  (click)="toggleAisle(g.aisle)"
                >
                  <span
                    class="grid h-7 w-7 shrink-0 place-items-center rounded-lg transition-colors"
                    [class]="g.checked === g.lines ? 'bg-ok/15 text-ok' : 'bg-accent/10 text-accent'"
                  >
                    <app-icon
                      [name]="g.checked === g.lines ? 'check' : 'list'"
                      [size]="15"
                      [stroke]="2.4"
                    />
                  </span>
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-[14px] font-extrabold leading-tight">{{ g.aisle }}</p>
                    <p class="text-[10.5px] font-semibold text-muted">
                      {{ g.lines }} {{ g.lines === 1 ? 'producto' : 'productos' }}
                      @if (g.checked > 0) {
                        <span class="text-ok">
                          · {{ g.checked }} listo{{ g.checked === 1 ? '' : 's' }}
                        </span>
                      }
                    </p>
                  </div>
                  <span class="tnum shrink-0 text-[13.5px] font-extrabold">{{ money(g.total) }}</span>
                  <app-icon
                    name="chevronDown"
                    [size]="17"
                    class="shrink-0 text-muted transition-transform duration-200"
                    [class.rotate-180]="!collapsed().has(g.aisle)"
                  />
                </button>

                @if (!collapsed().has(g.aisle)) {
                  @for (s of g.sections; track s.section) {
                    @if (g.sections.length > 1) {
                      <p
                        class="border-t border-line bg-surface2/50 px-4 py-1.5 text-[10px] font-bold
                               uppercase tracking-wider text-muted"
                      >
                        {{ s.section }}
                      </p>
                    }
                    @for (l of s.lines; track l.item.productId) {
                      <app-swipe-row class="block border-t border-line" (deleted)="swipeOut(l)">
                        <div
                          class="flex items-center gap-3 px-3.5 py-2.5 transition-opacity"
                          [class.opacity-45]="l.item.checked"
                        >
                          <!-- marcar como puesto en el carro -->
                          <button
                            type="button"
                            appTap="none"
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2
                                   transition-all active:scale-90"
                            [class]="
                              l.item.checked
                                ? 'border-ok bg-ok text-white scale-105'
                                : 'border-line bg-surface text-transparent'
                            "
                            [attr.aria-pressed]="l.item.checked"
                            [attr.aria-label]="l.item.checked ? 'Desmarcar' : 'Marcar como agarrado'"
                            (click)="toggleChecked(l)"
                          >
                            <app-icon name="check" [size]="14" [stroke]="3" />
                          </button>

                          <button
                            type="button"
                            class="min-w-0 flex-1 text-left"
                            (click)="openProduct(l)"
                          >
                            <p
                              class="line-clamp-2 text-[13px] font-semibold leading-tight"
                              [class.line-through]="l.item.checked"
                            >
                              {{ l.product.name }}
                            </p>
                            <div class="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                              @if (l.calc.unitList > 0) {
                                <span class="tnum text-[11.5px] font-bold text-muted">
                                  {{ money(l.calc.unitList)
                                  }}{{ l.product.weighable ? '/kg' : ' c/u' }}
                                </span>
                              } @else {
                                <span class="chip bg-warn/12 text-warn">sin precio publicado</span>
                              }
                              @if (l.calc.applied) {
                                <app-promo-badge [promo]="l.calc.applied" />
                              } @else if (l.calc.pending.length) {
                                <app-promo-badge
                                  [promo]="l.calc.pending[0].promo"
                                  [muted]="true"
                                  [missing]="l.calc.pending[0].missing"
                                />
                              }
                            </div>
                          </button>

                          <div class="flex shrink-0 flex-col items-end gap-1">
                            <app-qty-stepper
                              [qty]="l.item.qty"
                              [step]="l.product.step"
                              [min]="l.product.minQty"
                              [weighable]="l.product.weighable"
                              [compact]="true"
                              (changed)="setQty(l, $event)"
                            />
                            <span class="tnum text-[12.5px] font-extrabold leading-none">
                              {{ money(l.calc.total) }}
                            </span>
                            @if (l.calc.saving > 0) {
                              <span class="tnum text-[10px] font-bold leading-none text-ok">
                                −{{ money(l.calc.saving) }}
                              </span>
                            }
                          </div>
                        </div>
                      </app-swipe-row>
                    }
                  }
                }
              </div>
            }

            <p class="pt-1 text-center text-[10.5px] font-medium text-muted">
              Deslizá un producto hacia la izquierda para quitarlo
            </p>

            <a
              routerLink="/desglose"
              appTap="press"
              class="btn-ghost mt-1 h-12 w-full gap-2 text-[13.5px] font-extrabold"
            >
              <app-icon name="list" [size]="17" [stroke]="2.2" />
              Ver desglose de la compra
            </a>

            <!-- acciones -->
            <div class="flex gap-2 pt-1">
              @if (checkedCount() > 0) {
                <button
                  type="button"
                  appTap="press"
                  class="btn-ghost h-11 flex-1 gap-2 text-[13px]"
                  (click)="finish()"
                >
                  <app-icon name="check" [size]="16" [stroke]="2.4" />
                  Quitar {{ checkedCount() }} marcado{{ checkedCount() === 1 ? '' : 's' }}
                </button>
              }
              <button
                type="button"
                appTap="press"
                class="btn-ghost h-11 gap-2 px-4 text-[13px] text-accent"
                [class.flex-1]="checkedCount() === 0"
                (click)="clear()"
              >
                <app-icon name="eraser" [size]="16" [stroke]="2.2" />
                Vaciar lista
              </button>
            </div>

            <p class="px-1 pt-1 text-center text-[10.5px] leading-relaxed text-muted">
              Estimado en base a los precios que publica COTO para {{ branchLabel() }}. El ticket
              final puede variar según stock, balanza y promociones vigentes al pagar.
            </p>
          </section>
        }
      </div>
    </app-pull-refresh>
  `,
})
export class CompraPage implements OnDestroy {
  store = inject(StoreService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private haptics = inject(HapticsService);

  money = money;
  collapsed = signal<Set<string>>(new Set());
  private compact = signal(false);
  /** encabezado chico: solo cuando hay lista y el total quedo arriba */
  isCompact = computed(() => this.compact() && this.lines().length > 0);

  private io?: IntersectionObserver;

  @ViewChild('estimate') set estimateRef(el: ElementRef<HTMLElement> | undefined) {
    this.io?.disconnect();
    if (!el || typeof IntersectionObserver === 'undefined') {
      this.compact.set(false);
      return;
    }
    this.io = new IntersectionObserver(([entry]) => this.compact.set(!entry.isIntersecting), {
      rootMargin: '-72px 0px 0px 0px',
      threshold: 0,
    });
    this.io.observe(el.nativeElement);
  }

  lines = computed(() => this.store.lines());
  groups = computed<AisleGroup[]>(() => this.store.groups());
  totals = computed(() => this.store.totals());
  pending = computed(() => this.store.pendingPromoLines());
  checkedCount = computed(() => this.store.cartItems().filter((i) => i.checked).length);
  checkedPct = computed(() => {
    const t = this.totals().lines;
    return t ? Math.round((this.checkedCount() / t) * 100) : 0;
  });
  branchLabel = computed(() => {
    const b = this.store.branch();
    return b ? `Suc. ${b.id} · ${b.name}` : 'Sucursal ' + this.store.settings().store;
  });

  syncLabel = computed(() => {
    const t = this.store.settings().lastSync;
    return t ? 'precios de ' + relTime(t) : 'precios sin actualizar';
  });

  /** Escalona la entrada de los pasillos, con tope para que no se haga lento. */
  delay(i: number) {
    return Math.min(i, 6) * 45 + 'ms';
  }

  ngOnDestroy() {
    this.io?.disconnect();
  }

  toggleAisle(a: string) {
    const s = new Set(this.collapsed());
    if (s.has(a)) s.delete(a);
    else s.add(a);
    this.collapsed.set(s);
  }

  openProduct(l: CartLine) {
    void this.router.navigate(['/producto', l.product.id]);
  }

  async setQty(l: CartLine, qty: number) {
    await this.store.setQty(l.item.productId, qty);
  }

  async toggleChecked(l: CartLine) {
    // tildar "pesa" mas que destildar: es meterlo al carro
    if (l.item.checked) this.haptics.tap();
    else this.haptics.press();
    await this.store.toggleChecked(l.item.productId);
  }

  /** Suma lo que falta para que se active la promo pendiente. */
  async completePromo(l: CartLine) {
    const missing = l.calc.pending[0] ? l.calc.pending[0].missing : 0;
    if (missing <= 0) return;
    await this.store.setQty(l.item.productId, l.item.qty + missing);
  }

  async swipeOut(l: CartLine) {
    const snapshot: CartItem = { ...l.item };
    const name = l.product.name;
    await this.store.remove(l.item.productId);
    this.toast.info(`${name} fuera de la lista`, {
      label: 'Deshacer',
      run: () => void this.store.restoreItem(snapshot),
    });
  }

  async togglePayment(on: boolean) {
    await this.store.patchSettings({ applyPaymentDiscounts: on });
  }

  async update() {
    try {
      const r = await this.store.updatePrices('all');
      if (!r.updated) {
        this.toast.info('No hay productos para actualizar todavía');
        return;
      }
      this.haptics.success();
      if (r.changed) this.toast.ok(`${r.changed} precio${r.changed === 1 ? '' : 's'} cambió`);
      else this.toast.ok('Precios al día');
    } catch {
      this.haptics.error();
      this.toast.error('No se pudo conectar con COTO. Revisá tu conexión.');
    }
  }

  async finish() {
    const n = await this.store.removeChecked();
    this.haptics.success();
    this.toast.ok(`${n} producto${n === 1 ? '' : 's'} fuera de la lista`);
  }

  async clear() {
    const snapshot = this.store.cartItems();
    if (!snapshot.length) return;
    this.haptics.warning();
    await this.store.clearCart();
    this.toast.info('Lista vaciada', {
      label: 'Deshacer',
      run: () => void this.store.restoreCart(snapshot),
    });
  }
}
