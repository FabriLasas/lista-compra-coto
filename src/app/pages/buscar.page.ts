import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CotoService, SortBy, SortOrder } from '../core/coto.service';
import { HapticsService } from '../core/haptics.service';
import { PlatformService } from '../core/platform.service';
import { DbService } from '../core/db.service';
import { Category, Product } from '../core/models';
import { StoreService } from '../core/store.service';
import { IconComponent } from '../ui/icon.component';
import { ProductRowComponent } from '../ui/product-row.component';
import { TapDirective } from '../ui/tap.directive';
import { ToastService } from '../ui/toast.service';

interface SortOpt {
  id: string;
  label: string;
  by: SortBy;
  order: SortOrder;
}

const SORTS: SortOpt[] = [
  { id: 'rel', label: 'Relevantes', by: 'relevance', order: 'descending' },
  { id: 'asc', label: 'Menor precio', by: 'price', order: 'ascending' },
  { id: 'desc', label: 'Mayor precio', by: 'price', order: 'descending' },
  { id: 'az', label: 'A-Z', by: 'name', order: 'ascending' },
];

@Component({
  standalone: true,
  imports: [DecimalPipe, FormsModule, IconComponent, ProductRowComponent, TapDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-lg page-in">
      <header
        class="sticky top-0 z-30 border-b border-line bg-bg/90 px-4 pb-2.5 backdrop-blur-xl"
        style="padding-top: calc(var(--safe-top) + 0.85rem)"
      >
        <h1 class="text-[26px] font-extrabold leading-none tracking-tight">Buscar</h1>

        <div class="relative mt-3">
          <span class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted">
            <app-icon name="search" [size]="18" />
          </span>
          <input
            #box
            type="search"
            inputmode="search"
            enterkeyhint="search"
            autocomplete="off"
            placeholder="Leche, fideos, lavandina…"
            class="h-12 w-full rounded-2xl border border-line bg-surface pl-11 pr-11 text-[15px]
                   font-medium outline-none transition placeholder:text-muted/70
                   focus:border-accent/50 focus:ring-4 focus:ring-accent/10"
            [ngModel]="query()"
            (ngModelChange)="onType($event)"
            (search)="onType(box.value)"
            (keydown.enter)="submit(); box.blur()"
          />
          @if (query()) {
            <button
              type="button"
              class="absolute right-3 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center
                     rounded-full bg-surface2 text-muted active:scale-90"
              appTap
              aria-label="Limpiar"
              (click)="clear()"
            >
              <app-icon name="x" [size]="15" [stroke]="2.4" />
            </button>
          }
        </div>

        <!-- sugerencias: sirven para afinar la busqueda, no solo antes de que
             lleguen los resultados -->
        @if (suggestions().length) {
          <div class="mt-2 flex flex-wrap gap-1.5">
            @for (s of suggestions(); track s) {
              <button
                type="button"
                appTap="select"
                class="chip bg-surface2 text-ink ring-1 ring-line active:scale-95"
                (click)="pick(s)"
              >
                {{ s }}
              </button>
            }
          </div>
        }

        <!-- filtros -->
        @if (results().length || activeCategory()) {
          <div class="-mx-4 mt-2.5 flex gap-1.5 overflow-x-auto px-4 pb-0.5">
            @for (s of sorts; track s.id) {
              <button
                type="button"
                appTap="select"
                class="chip shrink-0 whitespace-nowrap ring-1 transition active:scale-95"
                [class]="
                  sort().id === s.id
                    ? 'bg-ink text-bg ring-transparent'
                    : 'bg-surface2 text-muted ring-line'
                "
                (click)="setSort(s)"
              >
                {{ s.label }}
              </button>
            }
            @if (activeCategory(); as c) {
              <button
                type="button"
                appTap="select"
                class="chip shrink-0 whitespace-nowrap bg-accent text-onAccent ring-1 ring-transparent"
                (click)="clearCategory()"
              >
                {{ c.name }}
                <app-icon name="x" [size]="11" [stroke]="3" />
              </button>
            }
          </div>
        }
      </header>

      <!-- ------------------------------------------------ pasillos (inicio) -->
      @if (!query() && !activeCategory()) {
        @if (recent().length) {
          <section class="px-4 pt-4 rise">
            <div class="mb-2.5 flex items-center justify-between">
              <h2 class="text-[12px] font-bold uppercase tracking-wider text-muted">
                Buscaste hace poco
              </h2>
              <button
                type="button"
                appTap
                class="text-[11px] font-bold text-muted underline"
                (click)="clearRecent()"
              >
                Borrar
              </button>
            </div>
            <div class="flex flex-wrap gap-1.5">
              @for (r of recent(); track r) {
                <button
                  type="button"
                  appTap="select"
                  class="chip gap-1.5 bg-surface2 text-ink ring-1 ring-line active:scale-95"
                  (click)="pick(r)"
                >
                  <app-icon name="search" [size]="11" [stroke]="2.4" class="text-muted" />
                  {{ r }}
                </button>
              }
            </div>
          </section>
        }
        <section class="px-4 pt-4">
          <h2 class="mb-2.5 text-[12px] font-bold uppercase tracking-wider text-muted">
            Recorré por pasillo
          </h2>
          @if (loadingCats()) {
            <div class="grid grid-cols-2 gap-2.5">
              @for (i of [1, 2, 3, 4, 5, 6]; track i) {
                <div class="skeleton h-[70px]"></div>
              }
            </div>
          } @else if (categories().length) {
            <div class="grid grid-cols-2 gap-2.5">
              @for (c of categories(); track c.id) {
                <button
                  type="button"
                  appTap="press"
                  class="card flex flex-col justify-between p-3 text-left transition active:scale-[.97]"
                  (click)="openCategory(c)"
                >
                  <span
                    class="grid h-8 w-8 place-items-center rounded-xl bg-accent/10 text-accent"
                  >
                    <app-icon name="package" [size]="17" [stroke]="2.1" />
                  </span>
                  <span class="mt-2 block truncate text-[13.5px] font-extrabold">{{ c.name }}</span>
                  <span class="tnum text-[10.5px] font-semibold text-muted">
                    {{ c.count | number }} productos
                  </span>
                </button>
              }
            </div>
          } @else {
            <div class="card flex items-center gap-3 p-4">
              <app-icon name="wifiOff" [size]="20" class="shrink-0 text-muted" />
              <div class="min-w-0 flex-1">
                <p class="text-[13px] font-bold">No se pudieron cargar los pasillos</p>
                <p class="text-[11.5px] text-muted">Revisá tu conexión y probá de nuevo.</p>
              </div>
              <button class="btn-ghost h-9 px-3 text-[12px]" (click)="loadCategories()">
                Reintentar
              </button>
            </div>
          }

          @if (cachedCount() > 0) {
            <p class="mt-4 flex items-center gap-1.5 text-[11px] font-medium text-muted">
              <app-icon name="package" [size]="13" />
              {{ cachedCount() | number }} productos guardados en el teléfono
            </p>
          }
        </section>
      }

      <!-- ------------------------------------------------------- resultados -->
      <section class="px-4 pb-4 pt-3">
        @if (error()) {
          <div class="card mb-3 flex items-start gap-3 p-4">
            <app-icon name="wifiOff" [size]="20" class="mt-0.5 shrink-0 text-accent" />
            <div class="min-w-0 flex-1">
              <p class="text-[13px] font-bold">Sin conexión con COTO</p>
              <p class="mt-0.5 text-[11.5px] leading-relaxed text-muted">
                {{ error() }}
                @if (offlineResults()) {
                  Te muestro lo que ya tenías guardado.
                }
              </p>
            </div>
          </div>
        }

        @if (loading() && !results().length) {
          <div class="space-y-2">
            @for (i of [1, 2, 3, 4, 5]; track i) {
              <div class="skeleton h-[92px] w-full"></div>
            }
          </div>
        } @else if (results().length) {
          <p class="mb-2 text-[11px] font-semibold text-muted">
            {{ total() | number }} resultado{{ total() === 1 ? '' : 's' }}
            @if (offlineResults()) {
              <span class="text-warn">· guardados en el teléfono</span>
            }
          </p>
          <div class="card divide-y divide-line overflow-hidden">
            @for (p of results(); track p.id) {
              <app-product-row
                [product]="p"
                [store]="store.settings().store"
                [qty]="store.qtyOf(p.id)"
                [tracked]="store.isTracked(p.id)"
                (add)="add($event)"
                (qtyChange)="store.setQty(p.id, $event)"
                (track)="track($event)"
                (open)="open($event)"
              />
            }
          </div>

          @if (canLoadMore()) {
            <button
              type="button"
              appTap="press"
              class="btn-ghost mt-3 h-11 w-full text-[13px]"
              [disabled]="loading()"
              (click)="loadMore()"
            >
              {{ loading() ? 'Cargando…' : 'Ver más productos' }}
            </button>
          }
        } @else if (query() && !loading()) {
          <div class="flex flex-col items-center px-8 pt-16 text-center">
            <app-icon name="search" [size]="30" class="text-muted/50" />
            <p class="mt-3 text-[14px] font-bold">Sin resultados para “{{ query() }}”</p>
            <p class="mt-1 text-[12px] text-muted">Probá con menos palabras o revisá la ortografía.</p>
          </div>
        }
      </section>
    </div>
  `,
})
export class BuscarPage {
  private coto = inject(CotoService);
  private haptics = inject(HapticsService);
  private platform = inject(PlatformService);
  private db = inject(DbService);
  private toast = inject(ToastService);
  private router = inject(Router);
  store = inject(StoreService);

  sorts = SORTS;
  query = signal('');
  results = signal<Product[]>([]);
  suggestions = signal<string[]>([]);
  categories = signal<Category[]>([]);
  activeCategory = signal<Category | null>(null);
  sort = signal<SortOpt>(SORTS[0]);
  loading = signal(false);
  loadingCats = signal(true);
  error = signal<string | null>(null);
  offlineResults = signal(false);
  total = signal(0);
  page = signal(1);
  cachedCount = signal(0);
  recent = signal<string[]>(this.loadRecent());

  private typeTimer: any = null;
  private ctrl: AbortController | null = null;

  canLoadMore = computed(() => this.results().length < this.total() && !this.offlineResults());

  constructor() {
    void this.loadCategories();
    void this.db.countProducts().then((n) => this.cachedCount.set(n));
  }

  private loadRecent(): string[] {
    try {
      return JSON.parse(localStorage.getItem('coto.recent') || '[]').slice(0, 8);
    } catch {
      return [];
    }
  }

  /** Guarda la busqueda, sin repetidos y con la ultima primero. */
  private pushRecent(q: string) {
    const t = q.trim();
    if (t.length < 2) return;
    const next = [t, ...this.recent().filter((r) => r.toLowerCase() !== t.toLowerCase())].slice(0, 8);
    this.recent.set(next);
    try {
      localStorage.setItem('coto.recent', JSON.stringify(next));
    } catch {
      /* sin espacio: no es grave */
    }
  }

  clearRecent() {
    this.recent.set([]);
    try {
      localStorage.removeItem('coto.recent');
    } catch {
      /* nada */
    }
  }

  async loadCategories() {
    this.loadingCats.set(true);
    try {
      this.categories.set(await this.coto.categories());
    } catch {
      this.categories.set([]);
    } finally {
      this.loadingCats.set(false);
    }
  }

  onType(v: string) {
    this.query.set(v);
    clearTimeout(this.typeTimer);
    if (!v.trim()) {
      this.results.set([]);
      this.suggestions.set([]);
      this.total.set(0);
      return;
    }
    this.typeTimer = setTimeout(() => {
      void this.runSearch(true);
      void this.coto.suggestions(v).then((s) => this.suggestions.set(s));
    }, 320);
  }

  submit() {
    this.pushRecent(this.query());
    void this.platform.hideKeyboard();
    void this.runSearch(true);
  }

  pick(s: string) {
    this.query.set(s);
    this.suggestions.set([]);
    this.pushRecent(s);
    void this.platform.hideKeyboard();
    void this.runSearch(true);
  }

  clear() {
    this.query.set('');
    this.results.set([]);
    this.suggestions.set([]);
    this.total.set(0);
    this.error.set(null);
  }

  setSort(s: SortOpt) {
    this.sort.set(s);
    void this.runSearch(true);
  }

  openCategory(c: Category) {
    this.activeCategory.set(c);
    this.query.set('');
    void this.runSearch(true);
  }

  clearCategory() {
    this.activeCategory.set(null);
    this.results.set([]);
    this.total.set(0);
  }

  loadMore() {
    this.page.set(this.page() + 1);
    void this.runSearch(false);
  }

  async runSearch(reset: boolean) {
    const q = this.query().trim();
    const cat = this.activeCategory();
    if (!q && !cat) return;
    if (reset) this.page.set(1);

    this.ctrl?.abort();
    this.ctrl = new AbortController();
    const signal = this.ctrl.signal;

    this.loading.set(true);
    this.error.set(null);
    this.offlineResults.set(false);
    const s = this.sort();

    try {
      const opts = { page: this.page(), perPage: 30, sortBy: s.by, sortOrder: s.order };
      const r = q
        ? await this.coto.search(q, { ...opts, groupId: cat ? cat.id : null }, signal)
        : await this.coto.browse(cat!.id, opts, signal);
      if (signal.aborted) return;
      this.results.set(reset ? r.products : [...this.results(), ...r.products]);
      this.total.set(r.total);
    } catch (e: any) {
      if (signal.aborted) return;
      // sin red: caemos a lo que haya guardado localmente
      const local = q ? await this.db.searchLocal(q) : [];
      this.results.set(local);
      this.total.set(local.length);
      this.offlineResults.set(local.length > 0);
      this.error.set(e?.message || 'No se pudo conectar');
    } finally {
      if (!signal.aborted) this.loading.set(false);
    }
  }

  async add(p: Product) {
    this.haptics.press();
    await this.store.addProduct(p);
    this.toast.ok(`${p.name} agregado`, {
      label: 'Ver lista',
      run: () => void this.router.navigate(['/compra']),
    });
    void this.db.countProducts().then((n) => this.cachedCount.set(n));
  }

  async track(p: Product) {
    this.haptics.tap();
    const on = await this.store.toggleTracked(p);
    this.toast.info(on ? 'Siguiendo el precio' : 'Dejaste de seguir el precio');
  }

  open(p: Product) {
    void this.store.cacheProduct(p);
    void this.router.navigate(['/producto', p.id]);
  }
}
