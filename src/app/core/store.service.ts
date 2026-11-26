import { computed, effect, Injectable, inject, signal } from '@angular/core';
import { CotoService } from './coto.service';
import { DbService } from './db.service';
import {
  CartItem,
  DEFAULT_AISLE_ORDER,
  DEFAULT_SETTINGS,
  GENERAL_PRICE_LIST,
  PRICE_LISTS,
  Product,
  Settings,
} from './models';
import { Sucursal, SUCURSALES, sucursalById } from './sucursales';
import { calcLine, CartTotals, LineCalc, ParsedPromo, priceOf, promosOf, round2 } from './promo';

export interface CartLine {
  item: CartItem;
  product: Product;
  calc: LineCalc;
}

export interface SectionGroup {
  section: string;
  lines: CartLine[];
}

export interface AisleGroup {
  aisle: string;
  sections: SectionGroup[];
  total: number;
  units: number;
  lines: number;
  checked: number;
}

export interface SyncState {
  running: boolean;
  done: number;
  total: number;
  label: string;
}

/** Estado global de la app: lista, catalogo cacheado, ajustes y sincronizacion. */
@Injectable({ providedIn: 'root' })
export class StoreService {
  private db = inject(DbService);
  private coto = inject(CotoService);

  readonly ready = signal(false);
  readonly settings = signal<Settings>({ ...DEFAULT_SETTINGS });
  readonly cartItems = signal<CartItem[]>([]);
  readonly products = signal<Map<string, Product>>(new Map());
  readonly trackedIds = signal<Set<string>>(new Set());
  readonly sync = signal<SyncState>({ running: false, done: 0, total: 0, label: '' });
  /** se llena cuando al sumar una unidad se activa una promo (para festejarlo) */
  readonly promoUnlocked = signal<{ product: Product; promo: ParsedPromo; at: number } | null>(null);
  readonly lastError = signal<string | null>(null);
  /** Listado de sucursales en uso: el bajado de la web, o el que viene embebido. */
  readonly sucursales = signal<Sucursal[]>(SUCURSALES);
  /** cuando se bajo el listado; null = se esta usando el embebido */
  readonly sucursalesAt = signal<number | null>(null);

  private abort: AbortController | null = null;

  constructor() {
    void this.init();
    // Tema: se aplica apenas cambia el ajuste.
    effect(() => this.applyTheme(this.settings().theme));

    // ...y tambien si el sistema pasa a oscuro mientras la app esta abierta.
    if (typeof matchMedia === 'function') {
      const mq = matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => {
        if (this.settings().theme === 'auto') this.applyTheme('auto');
      };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else mq.addListener(onChange);
    }
  }

  private async init() {
    try {
      const [s, cart, tracked, all] = await Promise.all([
        this.db.settings(),
        this.db.cart(),
        this.db.tracked(),
        this.db.allProducts(),
      ]);
      this.settings.set(s);
      this.cartItems.set(cart);
      this.trackedIds.set(new Set(tracked));
      this.products.set(new Map(all.map((p) => [p.id, p])));
    } catch (e: any) {
      this.lastError.set(e?.message || 'No se pudo abrir la base local');
    } finally {
      this.ready.set(true);
    }
    void this.recoverMissingCartProducts();
    void this.loadSucursales();
  }

  private async loadSucursales() {
    try {
      const saved = await this.db.sucursales();
      if (saved) {
        this.sucursales.set(saved.list);
        this.sucursalesAt.set(saved.at);
      }
    } catch {
      /* queda el listado embebido */
    }
  }

  /** Vuelve a bajar el listado de sucursales de la web de COTO. */
  async refreshSucursales(): Promise<number> {
    const list = await this.coto.fetchSucursales();
    await this.db.saveSucursales(list);
    this.sucursales.set(list);
    this.sucursalesAt.set(Date.now());
    return list.length;
  }

  /**
   * Si quedo un producto en la lista sin su ficha en cache (por un borrado de
   * datos a medias, o una escritura que fallo), la linea no se puede mostrar.
   * Se intenta recuperarlo de COTO en segundo plano; sin conexion, no pasa nada.
   */
  private async recoverMissingCartProducts() {
    const have = this.products();
    const missing = this.cartItems()
      .map((i) => i.productId)
      .filter((id) => !have.has(id));
    if (!missing.length) return;
    try {
      const got = await this.coto.refreshMany(missing);
      if (got.length) await this.cacheProducts(got);
    } catch {
      /* sin conexion: se recupera la proxima vez */
    }
  }

  private applyTheme(theme: Settings['theme']) {
    if (typeof document === 'undefined') return;
    const dark =
      theme === 'dark' ||
      (theme === 'auto' &&
        typeof matchMedia === 'function' &&
        matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  }

  // ------------------------------------------------------------- derivados ---

  readonly store = computed(() => this.settings().store);

  readonly lines = computed<CartLine[]>(() => {
    const map = this.products();
    const st = this.settings();
    const out: CartLine[] = [];
    for (const item of this.cartItems()) {
      const product = map.get(item.productId);
      if (!product) continue;
      out.push({
        item,
        product,
        calc: calcLine(product, item.qty, st.store, st.applyPaymentDiscounts),
      });
    }
    return out;
  });

  /** Lista agrupada por pasillo y gondola, en el orden de recorrida elegido. */
  readonly groups = computed<AisleGroup[]>(() => {
    const order = this.settings().aisleOrder?.length
      ? this.settings().aisleOrder
      : DEFAULT_AISLE_ORDER;
    const rank = new Map(order.map((a, i) => [a, i]));
    const byAisle = new Map<string, CartLine[]>();
    for (const l of this.lines()) {
      const a = l.product.aisle || 'Otros';
      const arr = byAisle.get(a);
      if (arr) arr.push(l);
      else byAisle.set(a, [l]);
    }
    const groups: AisleGroup[] = [];
    for (const [aisle, lines] of byAisle) {
      const bySection = new Map<string, CartLine[]>();
      for (const l of lines) {
        const s = l.product.section || aisle;
        const arr = bySection.get(s);
        if (arr) arr.push(l);
        else bySection.set(s, [l]);
      }
      const sections: SectionGroup[] = [...bySection.entries()]
        .map(([section, ls]) => ({
          section,
          lines: ls.sort((a, b) => a.product.name.localeCompare(b.product.name, 'es')),
        }))
        .sort((a, b) => a.section.localeCompare(b.section, 'es'));
      groups.push({
        aisle,
        sections,
        total: round2(lines.reduce((n, l) => n + l.calc.total, 0)),
        units: lines.reduce((n, l) => n + l.item.qty, 0),
        lines: lines.length,
        checked: lines.filter((l) => l.item.checked).length,
      });
    }
    return groups.sort((a, b) => {
      const ra = rank.has(a.aisle) ? (rank.get(a.aisle) as number) : 999;
      const rb = rank.has(b.aisle) ? (rank.get(b.aisle) as number) : 999;
      return ra - rb || a.aisle.localeCompare(b.aisle, 'es');
    });
  });

  readonly totals = computed<CartTotals>(() => {
    const st = this.settings();
    const map = this.products();
    let base = 0;
    let total = 0;
    let withPayment = 0;
    let units = 0;
    let lines = 0;
    let checkedTotal = 0;
    for (const item of this.cartItems()) {
      const p = map.get(item.productId);
      if (!p) continue;
      const c = calcLine(p, item.qty, st.store, st.applyPaymentDiscounts);
      const cp = calcLine(p, item.qty, st.store, true);
      base += c.base;
      total += c.total;
      withPayment += cp.total;
      units += item.qty;
      lines++;
      if (item.checked) checkedTotal += c.total;
    }
    return {
      base: round2(base),
      total: round2(total),
      saving: round2(base - total),
      paymentExtra: round2(Math.max(0, total - withPayment)),
      lines,
      units: round2(units),
      checkedTotal: round2(checkedTotal),
    };
  });

  // cuenta lo que realmente se ve en la lista: si de un item no tenemos el
  // producto cacheado no se puede mostrar, y el badge no debe mentir
  readonly cartCount = computed(() => this.lines().length);

  readonly promoLines = computed(() => this.lines().filter((l) => !!l.calc.applied));

  readonly pendingPromoLines = computed(() =>
    this.lines().filter((l) => l.calc.pending.length > 0),
  );

  // ----------------------------------------------------------------- carro ---

  /** Promo que estaria aplicando a esa cantidad, o null. */
  private appliedPromo(p: Product, qty: number): ParsedPromo | null {
    if (qty <= 0) return null;
    const s = this.settings();
    return calcLine(p, qty, s.store, s.applyPaymentDiscounts).applied;
  }

  private checkPromoUnlocked(p: Product, before: number, after: number) {
    if (after <= before) return;
    if (this.appliedPromo(p, before)) return;
    const now = this.appliedPromo(p, after);
    if (now) this.promoUnlocked.set({ product: p, promo: now, at: Date.now() });
  }

  qtyOf(productId: string): number {
    const it = this.cartItems().find((i) => i.productId === productId);
    return it ? it.qty : 0;
  }

  /**
   * Cantidad minima vendible. Si COTO no declara una, el paso hace de minimo.
   */
  minOf(p: Product): number {
    if (p.minQty > 0) return p.minQty;
    return p.step > 0 ? p.step : 1;
  }

  /**
   * Cuanto se agrega al tocar "+" por primera vez.
   * Si COTO declara un minimo de venta, ese es el arranque natural (500 g de
   * picada, 3 kg de pollo congelado). Si no declara nada, un pesable arranca
   * en 1 kg y se ajusta de a 100 g.
   */
  private firstAdd(p: Product): number {
    if (p.minQty > 0) return p.minQty;
    return p.weighable ? 1 : p.step > 0 ? p.step : 1;
  }

  async addProduct(p: Product, qty?: number) {
    await this.cacheProduct(p);
    const add = qty != null ? qty : this.firstAdd(p);
    const items = this.cartItems();
    const existing = items.find((i) => i.productId === p.id);
    const before = existing ? existing.qty : 0;
    const next: CartItem = existing
      ? { ...existing, qty: round2(existing.qty + add) }
      : { productId: p.id, qty: round2(add), checked: false, addedAt: Date.now() };
    this.cartItems.set(
      existing ? items.map((i) => (i.productId === p.id ? next : i)) : [...items, next],
    );
    await this.db.putCartItem(next);
    this.checkPromoUnlocked(p, before, next.qty);
  }

  async setQty(productId: string, qty: number) {
    const p0 = this.products().get(productId);
    const q = round2(Math.max(0, qty));
    // por debajo del minimo de venta no se puede comprar: sale de la lista
    if (q <= 0 || (p0 && q < this.minOf(p0) - 0.0001)) return this.remove(productId);
    const items = this.cartItems();
    const existing = items.find((i) => i.productId === productId);
    if (!existing) return;
    const next = { ...existing, qty: q };
    this.cartItems.set(items.map((i) => (i.productId === productId ? next : i)));
    await this.db.putCartItem(next);
    const p = this.products().get(productId);
    if (p) this.checkPromoUnlocked(p, existing.qty, q);
  }

  async inc(productId: string) {
    const p = this.products().get(productId);
    const step = p && p.step > 0 ? p.step : 1;
    await this.setQty(productId, this.qtyOf(productId) + step);
  }


  async dec(productId: string) {
    const p = this.products().get(productId);
    const step = p && p.step > 0 ? p.step : 1;
    await this.setQty(productId, this.qtyOf(productId) - step);
  }

  async remove(productId: string) {
    this.cartItems.set(this.cartItems().filter((i) => i.productId !== productId));
    await this.db.removeCartItem(productId);
  }

  async toggleChecked(productId: string) {
    const items = this.cartItems();
    const it = items.find((i) => i.productId === productId);
    if (!it) return;
    const next = { ...it, checked: !it.checked };
    this.cartItems.set(items.map((i) => (i.productId === productId ? next : i)));
    await this.db.putCartItem(next);
  }

  async uncheckAll() {
    const items = this.cartItems().map((i) => ({ ...i, checked: false }));
    this.cartItems.set(items);
    for (const i of items) await this.db.putCartItem(i);
  }

  /** Vuelve a poner un producto que se quito (para el "deshacer"). */
  async restoreItem(item: CartItem) {
    const rest = this.cartItems().filter((i) => i.productId !== item.productId);
    this.cartItems.set([...rest, item]);
    await this.db.putCartItem(item);
  }

  /** Restaura una lista completa (para el "deshacer" al vaciar). */
  async restoreCart(items: CartItem[]) {
    this.cartItems.set(items);
    for (const i of items) await this.db.putCartItem(i);
  }

  async clearCart() {
    this.cartItems.set([]);
    await this.db.clearCart();
  }

  /** Saca de la lista lo ya marcado (al terminar la compra). */
  async removeChecked() {
    const checked = this.cartItems().filter((i) => i.checked);
    this.cartItems.set(this.cartItems().filter((i) => !i.checked));
    for (const i of checked) await this.db.removeCartItem(i.productId);
    return checked.length;
  }

  // ------------------------------------------------------------- productos ---

  /** Guarda el producto en cache y registra el precio en el historial. */
  async cacheProduct(p: Product) {
    const map = new Map(this.products());
    map.set(p.id, p);
    this.products.set(map);
    await this.db.putProducts([p]);
    const price = priceOf(p, this.settings().store);
    const promo = promosOf(p)[0];
    await this.db.recordPrice(p.id, price, this.settings().store, promo ? promo.label : null);
  }

  async cacheProducts(list: Product[]) {
    if (!list.length) return;
    const map = new Map(this.products());
    for (const p of list) map.set(p.id, p);
    this.products.set(map);
    await this.db.putProducts(list);
    await this.recordAll(list);
  }

  /** Registra en el historial el precio actual de una tanda de productos. */
  private async recordAll(list: Product[]): Promise<number> {
    const store = this.settings().store;
    return this.db.recordPrices(
      list.map((p) => {
        const promo = promosOf(p)[0];
        return {
          productId: p.id,
          price: priceOf(p, store),
          store,
          promo: promo ? promo.label : null,
        };
      }),
    );
  }

  isTracked(id: string) {
    return this.trackedIds().has(id);
  }

  async toggleTracked(p: Product) {
    const set = new Set(this.trackedIds());
    const on = !set.has(p.id);
    if (on) {
      set.add(p.id);
      await this.cacheProduct(p);
    } else {
      set.delete(p.id);
    }
    this.trackedIds.set(set);
    await this.db.setTracked(p.id, on);
    return on;
  }

  // --------------------------------------------------------- actualizacion ---

  /** Tope de productos del cache que se refrescan de yapa (ver idsToRefresh). */
  private static readonly EXTRA_REFRESH_CAP = 400;

  /**
   * Que refrescar, por orden de importancia:
   *   1. lo que esta en la lista y lo que seguis  -> siempre, sin tope
   *   2. el resto del cache, empezando por lo mas viejo, hasta un tope
   * Sin el tope, tener un pasillo descargado (25.000 productos) convertia el
   * boton en una espera de minutos y en cientos de llamadas a COTO.
   */
  private idsToRefresh(scope: 'list' | 'all'): string[] {
    const must = new Set<string>();
    for (const i of this.cartItems()) must.add(i.productId);
    for (const t of this.trackedIds()) must.add(t);
    if (scope === 'list') return [...must];

    const rest = [...this.products().values()]
      .filter((p) => !must.has(p.id))
      .sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0))
      .slice(0, StoreService.EXTRA_REFRESH_CAP)
      .map((p) => p.id);
    return [...must, ...rest];
  }

  cancelSync() {
    if (this.abort) this.abort.abort();
  }

  /**
   * Boton "Actualizar precios": vuelve a pedirle a COTO los productos que te
   * importan y guarda un punto de historial por cada cambio de precio.
   */
  async updatePrices(scope: 'list' | 'all' = 'all'): Promise<{ updated: number; changed: number }> {
    if (this.sync().running) return { updated: 0, changed: 0 };
    const ids = this.idsToRefresh(scope);
    if (!ids.length) {
      this.sync.set({ running: false, done: 0, total: 0, label: '' });
      return { updated: 0, changed: 0 };
    }
    this.abort = new AbortController();
    this.lastError.set(null);
    this.sync.set({ running: true, done: 0, total: ids.length, label: 'Consultando COTO...' });
    let changed = 0;
    try {
      const fresh = await this.coto.refreshMany(
        ids,
        (done, total) =>
          this.sync.set({ running: true, done, total, label: 'Actualizando precios...' }),
        this.abort.signal,
      );
      const map = new Map(this.products());
      for (const p of fresh) map.set(p.id, p);
      this.products.set(map);
      await this.db.putProducts(fresh);
      changed = await this.recordAll(fresh);
      const s = { ...this.settings(), lastSync: Date.now() };
      this.settings.set(s);
      await this.db.saveSettings(s);
      return { updated: fresh.length, changed };
    } catch (e: any) {
      this.lastError.set(e?.message || 'No se pudo actualizar');
      throw e;
    } finally {
      this.abort = null;
      this.sync.set({ running: false, done: 0, total: 0, label: '' });
    }
  }

  /** Descarga un pasillo entero para tenerlo offline. */
  async downloadAisle(groupId: string, name: string): Promise<number> {
    if (this.sync().running) return 0;
    this.abort = new AbortController();
    this.sync.set({ running: true, done: 0, total: 0, label: 'Descargando ' + name + '...' });
    try {
      const list = await this.coto.downloadCategory(
        groupId,
        (done, total) =>
          this.sync.set({ running: true, done, total, label: 'Descargando ' + name + '...' }),
        this.abort.signal,
      );
      const map = new Map(this.products());
      for (const p of list) map.set(p.id, p);
      this.products.set(map);
      await this.db.putProducts(list);
      const s = { ...this.settings(), lastSync: Date.now() };
      this.settings.set(s);
      await this.db.saveSettings(s);
      return list.length;
    } catch (e: any) {
      this.lastError.set(e?.message || 'No se pudo descargar');
      throw e;
    } finally {
      this.abort = null;
      this.sync.set({ running: false, done: 0, total: 0, label: '' });
    }
  }

  // ------------------------------------------------------------- ajustes ---

  async patchSettings(patch: Partial<Settings>) {
    const s = { ...this.settings(), ...patch };
    this.settings.set(s);
    await this.db.saveSettings(s);
  }

  async moveAisle(aisle: string, dir: -1 | 1) {
    const order = [...(this.settings().aisleOrder || DEFAULT_AISLE_ORDER)];
    const i = order.indexOf(aisle);
    if (i < 0) return;
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    await this.patchSettings({ aisleOrder: order });
  }

  /** La sucursal elegida, con nombre y direccion. */
  readonly branch = computed<Sucursal | undefined>(() =>
    sucursalById(this.settings().branch, this.sucursales()),
  );

  /**
   * Que lista de precios le toca a una sucursal.
   * Si publica la suya, esa; si no, la general (que comparten 30 de las 35).
   */
  priceListFor(branchId: string): string {
    const code = String(Number(branchId)).padStart(3, '0');
    if (PRICE_LISTS.includes(code)) return code;
    const avail = this.availableStores();
    if (avail.includes(GENERAL_PRICE_LIST) || !avail.length) return GENERAL_PRICE_LIST;
    return avail[0];
  }

  /** true = COTO no publica precios propios de esa sucursal */
  usesGeneralList(branchId: string): boolean {
    return !PRICE_LISTS.includes(String(Number(branchId)).padStart(3, '0'));
  }

  async setBranch(branchId: string) {
    await this.patchSettings({ branch: branchId, store: this.priceListFor(branchId) });
  }

  /** Sucursales presentes en los datos ya descargados. */
  readonly availableStores = computed<string[]>(() => {
    const freq = new Map<string, number>();
    for (const p of this.products().values()) {
      for (const s of Object.keys(p.prices || {})) freq.set(s, (freq.get(s) || 0) + 1);
    }
    return [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map((e) => e[0]);
  });

  async resetAll() {
    await this.db.wipe();
    this.cartItems.set([]);
    this.products.set(new Map());
    this.trackedIds.set(new Set());
    this.settings.set({ ...DEFAULT_SETTINGS });
  }
}
