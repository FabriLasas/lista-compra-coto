import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CotoService } from '../core/coto.service';
import { DbService } from '../core/db.service';
import { HapticsService } from '../core/haptics.service';
import { relTime } from '../core/format';
import { Category, DEFAULT_AISLE_ORDER } from '../core/models';
import { Sucursal } from '../core/sucursales';
import { StoreService } from '../core/store.service';
import { IconComponent } from '../ui/icon.component';
import { TapDirective } from '../ui/tap.directive';
import { ToastService } from '../ui/toast.service';

@Component({
  standalone: true,
  imports: [DecimalPipe, FormsModule, IconComponent, TapDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-lg page-in">
      <header
        class="sticky top-0 z-30 border-b border-line bg-bg/90 px-4 pb-3 backdrop-blur-xl"
        style="padding-top: calc(var(--safe-top) + 0.85rem)"
      >
        <h1 class="text-[26px] font-extrabold leading-none tracking-tight">Ajustes</h1>
        <p class="mt-1.5 text-[11.5px] font-medium text-muted">
          {{ syncLabel() }}
        </p>
      </header>

      <div class="space-y-3 px-4 pb-6 pt-4">
        <!-- ------------------------------------------------- actualizar -->
        <section class="card p-4">
          <h2 class="text-[12px] font-bold uppercase tracking-wider text-muted">Precios</h2>
          <p class="mt-1.5 text-[12.5px] leading-relaxed text-muted">
            Vuelve a consultar el catálogo de COTO para los productos de tu lista, los que seguís y
            los que tengas guardados. Cada cambio se registra en el historial.
          </p>
          <button
            appTap="press"
            class="btn-accent mt-3 h-12 w-full gap-2 text-[14px]"
            [disabled]="store.sync().running"
            (click)="update()"
          >
            <app-icon
              name="refresh"
              [size]="18"
              [stroke]="2.3"
              [class.animate-spin]="store.sync().running"
            />
            {{ store.sync().running ? 'Actualizando…' : 'Actualizar precios' }}
          </button>
          @if (store.sync().running) {
            <div class="mt-2">
              <div class="h-1.5 overflow-hidden rounded-full bg-line">
                <div
                  class="h-full rounded-full bg-accent transition-[width]"
                  [style.width.%]="pct()"
                ></div>
              </div>
              <div class="mt-1.5 flex items-center justify-between">
                <p class="text-[11px] font-semibold text-muted">
                  {{ store.sync().label }} {{ store.sync().done }}/{{ store.sync().total }}
                </p>
                <button class="text-[11px] font-bold text-accent" (click)="store.cancelSync()">
                  Cancelar
                </button>
              </div>
            </div>
          }
        </section>

        <!-- --------------------------------------------------- sucursal -->
        <section class="card p-4">
          <h2 class="text-[12px] font-bold uppercase tracking-wider text-muted">Tu sucursal</h2>

          @if (store.branch(); as b) {
            <div class="mt-2.5 flex items-start gap-3 rounded-xl bg-accent/8 p-3 ring-1 ring-inset ring-accent/20">
              <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent text-onAccent">
                <app-icon name="store" [size]="17" />
              </span>
              <div class="min-w-0 flex-1">
                <p class="text-[13.5px] font-extrabold leading-tight">
                  {{ b.id }} · {{ b.name }}
                </p>
                <p class="mt-0.5 text-[11.5px] font-medium text-muted">
                  {{ b.address }} — {{ b.zone }}
                </p>
                @if (b.type) {
                  <span class="chip mt-1 bg-surface2 text-muted ring-1 ring-line">{{ b.type }}</span>
                }
              </div>
            </div>
          }

          <p class="mt-2.5 text-[11.5px] leading-relaxed text-muted">
            @if (store.usesGeneralList(store.settings().branch)) {
              COTO no publica una lista de precios propia de esta sucursal, así que se usa la
              <span class="font-bold text-ink">lista general</span> ({{ store.settings().store }}):
              es la misma en 30 de las 35 listas que sí publica.
            } @else {
              Esta sucursal publica su propia lista de precios ({{ store.settings().store }}).
            }
          </p>

          <div class="relative mt-3">
            <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">
              <app-icon name="search" [size]="16" />
            </span>
            <input
              type="search"
              autocomplete="off"
              placeholder="Buscá por nombre, barrio o número…"
              class="h-11 w-full rounded-xl border border-line bg-surface2 pl-10 pr-3 text-[13.5px]
                     font-medium outline-none transition placeholder:text-muted/70
                     focus:border-accent/50 focus:ring-4 focus:ring-accent/10"
              #sucBox
              [ngModel]="sucQuery()"
              (ngModelChange)="sucQuery.set($event)"
              (search)="sucQuery.set(sucBox.value)"
            />
          </div>

          <ul class="mt-2 max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">
            @for (su of sucursalesFiltradas(); track su.id) {
              <li>
                <button
                  type="button"
                  appTap="select"
                  class="flex w-full items-center gap-2.5 px-3 py-2.5 text-left active:bg-surface2"
                  [class.bg-accent]="su.id === store.settings().branch"
                  [class.text-onAccent]="su.id === store.settings().branch"
                  (click)="setBranch(su)"
                >
                  <span
                    class="tnum w-9 shrink-0 text-center text-[11px] font-extrabold"
                    [class.text-muted]="su.id !== store.settings().branch"
                  >
                    {{ su.id }}
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-[13px] font-bold">{{ su.name }}</span>
                    <span
                      class="block truncate text-[10.5px] font-medium"
                      [class]="su.id === store.settings().branch ? 'opacity-80' : 'text-muted'"
                    >
                      {{ su.address }} — {{ su.zone }}@if (su.type) { · {{ su.type }} }
                    </span>
                  </span>
                  @if (!store.usesGeneralList(su.id)) {
                    <span
                      class="chip shrink-0"
                      [class]="
                        su.id === store.settings().branch
                          ? 'bg-white/20 text-onAccent'
                          : 'bg-ok/14 text-ok'
                      "
                    >
                      lista propia
                    </span>
                  }
                </button>
              </li>
            } @empty {
              <li class="px-3 py-4 text-center text-[12px] font-medium text-muted">
                No encontramos ninguna sucursal con eso.
              </li>
            }
          </ul>

          <div class="mt-2.5 flex items-center gap-2">
            <p class="min-w-0 flex-1 text-[10.5px] leading-relaxed text-muted">
              {{ store.sucursales().length }} sucursales, en el mismo orden que
              coto.com.ar/sucursales.
              @if (store.sucursalesAt(); as at) {
                Listado bajado {{ rel(at) }}.
              } @else {
                Listado incluido con la app.
              }
            </p>
            <button
              type="button"
              appTap="press"
              class="btn-ghost h-9 shrink-0 gap-1.5 px-3 text-[11.5px]"
              [disabled]="bajando()"
              (click)="bajarSucursales()"
            >
              <app-icon name="refresh" [size]="13" [stroke]="2.4" [class.animate-spin]="bajando()" />
              {{ bajando() ? 'Bajando…' : 'Actualizar' }}
            </button>
          </div>
        </section>

        <!-- ------------------------------------------------ descuentos -->
        <section class="card p-4">
          <button
            type="button"
            appTap="none"
            class="flex w-full items-start gap-3 text-left"
            (click)="togglePayment()"
          >
            <div class="min-w-0 flex-1">
              <h2 class="text-[13.5px] font-extrabold">Descuentos por medio de pago</h2>
              <p class="mt-1 text-[12px] leading-relaxed text-muted">
                Incluye en el estimado los descuentos de Comunidad COTO y promos bancarias. Ojo: no
                son acumulables con las promos del producto.
              </p>
            </div>
            <span
              class="mt-0.5 flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition"
              [class]="store.settings().applyPaymentDiscounts ? 'bg-ok' : 'bg-line'"
            >
              <span
                class="h-6 w-6 rounded-full bg-white shadow transition-transform"
                [class.translate-x-5]="store.settings().applyPaymentDiscounts"
              ></span>
            </span>
          </button>
        </section>

        <!-- ------------------------------------------------- vibracion -->
        <section class="card p-4">
          <button
            type="button"
            appTap="none"
            class="flex w-full items-start gap-3 text-left"
            (click)="toggleHaptics()"
          >
            <div class="min-w-0 flex-1">
              <h2 class="text-[13.5px] font-extrabold">Vibración al tocar</h2>
              <p class="mt-1 text-[12px] leading-relaxed text-muted">
                Un golpecito corto al sumar, tildar o cuando se activa una promo. Sirve para
                confirmar sin mirar la pantalla mientras empujás el changuito.
              </p>
            </div>
            <span
              class="mt-0.5 flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors"
              [class]="store.settings().haptics ? 'bg-ok' : 'bg-line'"
              role="switch"
              [attr.aria-checked]="store.settings().haptics"
            >
              <span
                class="h-6 w-6 rounded-full bg-white shadow transition-transform"
                [class.translate-x-5]="store.settings().haptics"
              ></span>
            </span>
          </button>
        </section>

        <!-- ------------------------------------------- orden de pasillos -->
        <section class="card overflow-hidden">
          <div class="p-4 pb-2">
            <h2 class="text-[12px] font-bold uppercase tracking-wider text-muted">
              Orden de recorrida
            </h2>
            <p class="mt-1.5 text-[12.5px] leading-relaxed text-muted">
              Acomodá los pasillos como los recorrés en tu sucursal. Tu lista se agrupa en este
              orden.
            </p>
          </div>
          <ul class="divide-y divide-line border-t border-line">
            @for (a of aisles(); track a; let i = $index) {
              <li class="flex items-center gap-2 px-4 py-2">
                <span class="tnum w-5 text-[11px] font-bold text-muted">{{ i + 1 }}</span>
                <span class="min-w-0 flex-1 truncate text-[13px] font-semibold">{{ a }}</span>
                <button
                  type="button"
                  appTap="select"
                  class="grid h-8 w-8 place-items-center rounded-lg bg-surface2 text-muted
                         transition active:scale-90 disabled:opacity-30"
                  [disabled]="i === 0"
                  aria-label="Subir"
                  (click)="store.moveAisle(a, -1)"
                >
                  <app-icon name="chevronUp" [size]="15" [stroke]="2.6" />
                </button>
                <button
                  type="button"
                  appTap="select"
                  class="grid h-8 w-8 place-items-center rounded-lg bg-surface2 text-muted
                         transition active:scale-90 disabled:opacity-30"
                  [disabled]="i === aisles().length - 1"
                  aria-label="Bajar"
                  (click)="store.moveAisle(a, 1)"
                >
                  <app-icon name="chevronDown" [size]="15" [stroke]="2.6" />
                </button>
              </li>
            }
          </ul>
          <button appTap class="w-full border-t border-line py-2.5 text-[12px] font-bold text-muted" (click)="resetOrder()">
            Restablecer orden
          </button>
        </section>

        <!-- ------------------------------------------------ offline -->
        <section class="card p-4">
          <h2 class="text-[12px] font-bold uppercase tracking-wider text-muted">
            Guardar pasillos en el teléfono
          </h2>
          <p class="mt-1.5 text-[12.5px] leading-relaxed text-muted">
            Descargá un pasillo entero para poder buscar sin conexión. Son varios MB, mejor con
            Wi-Fi.
          </p>
          @if (cats().length) {
            <div class="mt-3 space-y-1.5">
              @for (c of cats(); track c.id) {
                <div class="flex items-center gap-2 rounded-xl bg-surface2/60 px-3 py-2">
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-[13px] font-bold">{{ c.name }}</p>
                    <p class="tnum text-[10.5px] font-semibold text-muted">
                      {{ c.count | number }} productos
                    </p>
                  </div>
                  <button
                    appTap="press"
                    class="btn-ghost h-9 gap-1.5 px-3 text-[12px]"
                    [disabled]="store.sync().running"
                    (click)="download(c)"
                  >
                    <app-icon name="download" [size]="14" [stroke]="2.3" />
                    Descargar
                  </button>
                </div>
              }
            </div>
          } @else {
            <p class="mt-3 text-[12px] text-muted">Cargando pasillos…</p>
          }
        </section>

        <!-- ------------------------------------------------- apariencia -->
        <section class="card p-4">
          <h2 class="text-[12px] font-bold uppercase tracking-wider text-muted">Apariencia</h2>
          <div class="mt-3 grid grid-cols-3 gap-2">
            @for (t of themes; track t.id) {
              <button
                type="button"
                appTap="select"
                class="flex flex-col items-center gap-1.5 rounded-xl border py-3 transition active:scale-95"
                [class]="
                  store.settings().theme === t.id
                    ? 'border-accent bg-accent/8 text-accent'
                    : 'border-line bg-surface2/50 text-muted'
                "
                (click)="store.patchSettings({ theme: t.id })"
              >
                <app-icon [name]="t.icon" [size]="18" [stroke]="2.1" />
                <span class="text-[11.5px] font-bold">{{ t.label }}</span>
              </button>
            }
          </div>
        </section>

        <!-- ------------------------------------------------------ datos -->
        <section class="card p-4">
          <h2 class="text-[12px] font-bold uppercase tracking-wider text-muted">Datos guardados</h2>
          <div class="mt-3 grid grid-cols-4 gap-2 text-center">
            <div class="rounded-xl bg-surface2/60 py-2.5">
              <p class="tnum text-[15px] font-extrabold">{{ stats().products | number }}</p>
              <p class="text-[9.5px] font-bold uppercase tracking-wide text-muted">productos</p>
            </div>
            <div class="rounded-xl bg-surface2/60 py-2.5">
              <p class="tnum text-[15px] font-extrabold">{{ stats().history | number }}</p>
              <p class="text-[9.5px] font-bold uppercase tracking-wide text-muted">precios</p>
            </div>
            <div class="rounded-xl bg-surface2/60 py-2.5">
              <p class="tnum text-[15px] font-extrabold">{{ stats().cart | number }}</p>
              <p class="text-[9.5px] font-bold uppercase tracking-wide text-muted">en lista</p>
            </div>
            <div class="rounded-xl bg-surface2/60 py-2.5">
              <p class="tnum text-[15px] font-extrabold">{{ stats().tracked | number }}</p>
              <p class="text-[9.5px] font-bold uppercase tracking-wide text-muted">seguidos</p>
            </div>
          </div>

          <button appTap="press" class="btn-ghost mt-3 h-11 w-full gap-2 text-[12.5px]" (click)="prune()">
            <app-icon name="eraser" [size]="15" [stroke]="2.2" />
            Liberar espacio (borra productos sueltos)
          </button>
          <button
            appTap="press"
            class="btn-ghost mt-2 h-11 w-full gap-2 border-accent/30 text-[12.5px] text-accent"
            (click)="reset()"
          >
            <app-icon name="trash" [size]="15" [stroke]="2.2" />
            {{ confirmReset() ? '¿Seguro? Tocá de nuevo' : 'Borrar todo y empezar de cero' }}
          </button>
        </section>

        <p class="px-2 text-center text-[10.5px] leading-relaxed text-muted">
          Los precios y promociones se toman del catálogo público de coto.com.ar. Son de referencia:
          el ticket final lo define COTO en la caja. App de uso personal, sin relación con COTO
          CICSA.
        </p>
      </div>
    </div>
  `,
})
export class AjustesPage {
  private db = inject(DbService);
  private haptics = inject(HapticsService);
  private coto = inject(CotoService);
  private toast = inject(ToastService);
  store = inject(StoreService);

  rel = relTime;

  syncLabel = computed(() => {
    const t = this.store.settings().lastSync;
    return t ? 'Precios actualizados ' + relTime(t) : 'Todavía no actualizaste los precios';
  });
  themes: { id: 'light' | 'dark' | 'auto'; label: string; icon: string }[] = [
    { id: 'light', label: 'Claro', icon: 'sun' },
    { id: 'dark', label: 'Oscuro', icon: 'moon' },
    { id: 'auto', label: 'Sistema', icon: 'settings' },
  ];

  cats = signal<Category[]>([]);
  sucQuery = signal('');
  bajando = signal(false);
  stats = signal({ products: 0, history: 0, cart: 0, tracked: 0 });
  confirmReset = signal(false);

  /** Sucursales que matchean la busqueda; sin busqueda, las primeras 40. */
  sucursalesFiltradas = computed<Sucursal[]>(() => {
    const lista = this.store.sucursales();
    const q = this.sucQuery().trim().toLowerCase();
    if (!q) return lista.slice(0, 40);
    const terms = q.split(/s+/).filter(Boolean);
    return lista
      .filter((s) => {
        const hay = (s.id + ' ' + s.name + ' ' + s.address + ' ' + s.zone).toLowerCase();
        return terms.every((t) => hay.includes(t));
      })
      .slice(0, 60);
  });

  aisles = computed(() => {
    const order = this.store.settings().aisleOrder;
    return order && order.length ? order : DEFAULT_AISLE_ORDER;
  });

  pct = computed(() => {
    const s = this.store.sync();
    return s.total ? Math.round((s.done / s.total) * 100) : 5;
  });

  constructor() {
    void this.coto.categories().then((c) => this.cats.set(c)).catch(() => {});
    void this.refreshStats();
  }

  private async refreshStats() {
    this.stats.set(await this.db.stats());
  }

  /** Vuelve a bajar el listado de sucursales del sitio de COTO. */
  async bajarSucursales() {
    this.bajando.set(true);
    try {
      const n = await this.store.refreshSucursales();
      this.haptics.success();
      this.toast.ok(`${n} sucursales actualizadas`);
    } catch {
      this.haptics.error();
      this.toast.error('No se pudo bajar el listado de sucursales');
    } finally {
      this.bajando.set(false);
    }
  }

  async setBranch(su: Sucursal) {
    await this.store.setBranch(su.id);
    this.toast.ok(`Sucursal ${su.id} · ${su.name}`);
  }

  async toggleHaptics() {
    const on = !this.store.settings().haptics;
    await this.store.patchSettings({ haptics: on });
    // se prueba sola: al prenderla, vibra
    if (on) this.haptics.success();
  }

  async togglePayment() {
    await this.store.patchSettings({
      applyPaymentDiscounts: !this.store.settings().applyPaymentDiscounts,
    });
  }

  async resetOrder() {
    await this.store.patchSettings({ aisleOrder: [...DEFAULT_AISLE_ORDER] });
    this.toast.info('Orden restablecido');
  }

  async update() {
    try {
      const r = await this.store.updatePrices('all');
      await this.refreshStats();
      if (!r.updated) {
        this.toast.info('No hay productos guardados todavía');
        return;
      }
      this.haptics.success();
      this.toast.ok(`${r.updated} productos consultados, ${r.changed} con cambio`);
    } catch {
      this.haptics.error();
      this.toast.error('No se pudo conectar con COTO');
    }
  }

  async download(c: Category) {
    try {
      const n = await this.store.downloadAisle(c.id, c.name);
      await this.refreshStats();
      this.toast.ok(`${n} productos de ${c.name} guardados`);
    } catch {
      this.toast.error('No se pudo descargar ' + c.name);
    }
  }

  async prune() {
    const keep = new Set<string>([
      ...this.store.cartItems().map((i) => i.productId),
      ...this.store.trackedIds(),
    ]);
    const n = await this.db.pruneCache(keep);
    const all = await this.db.allProducts();
    this.store.products.set(new Map(all.map((p) => [p.id, p])));
    await this.refreshStats();
    this.toast.ok(`${n} productos borrados del cache`);
  }

  async reset() {
    if (!this.confirmReset()) {
      this.haptics.warning();
      this.confirmReset.set(true);
      setTimeout(() => this.confirmReset.set(false), 4000);
      return;
    }
    await this.store.resetAll();
    await this.refreshStats();
    this.confirmReset.set(false);
    this.toast.ok('Listo, quedó todo en cero');
  }
}
