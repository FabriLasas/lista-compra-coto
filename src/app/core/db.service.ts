import { Injectable } from '@angular/core';
import { CartItem, DEFAULT_SETTINGS, PricePoint, Product, Settings } from './models';
import { Sucursal, SUCURSALES } from './sucursales';

/**
 * Persistencia local sobre IndexedDB.
 *
 * Se usa IndexedDB y no Preferences/localStorage porque el catalogo cacheado
 * puede llegar a miles de productos y no entra en un almacen key/value chico.
 */

const DB_NAME = 'coto-lista';
const DB_VERSION = 2;

const S_PRODUCTS = 'products';
const S_HISTORY = 'history';
const S_CART = 'cart';
const S_TRACKED = 'tracked';
const S_KV = 'kv';

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

@Injectable({ providedIn: 'root' })
export class DbService {
  private dbp: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    if (this.dbp) return this.dbp;
    this.dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = (ev) => {
        const db = r.result;
        if (!db.objectStoreNames.contains(S_PRODUCTS)) {
          const s = db.createObjectStore(S_PRODUCTS, { keyPath: 'id' });
          s.createIndex('aisle', 'aisle', { unique: false });
          s.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(S_HISTORY)) {
          const s = db.createObjectStore(S_HISTORY, { keyPath: 'key' });
          s.createIndex('productId', 'productId', { unique: false });
        }
        if (!db.objectStoreNames.contains(S_CART)) {
          db.createObjectStore(S_CART, { keyPath: 'productId' });
        }
        if (!db.objectStoreNames.contains(S_TRACKED)) {
          db.createObjectStore(S_TRACKED, { keyPath: 'productId' });
        }
        if (!db.objectStoreNames.contains(S_KV)) {
          db.createObjectStore(S_KV, { keyPath: 'k' });
        }

        // v1 -> v2: las cantidades de productos por peso se habian guardado en
        // gramos (500 g de picada quedaba como "500 kg" y disparaba el total).
        // Se pasan a kilos. Nadie compra 20 kg de nada en una lista, asi que
        // ese es un corte seguro para distinguir un valor roto de uno real.
        if (ev.oldVersion >= 1 && ev.oldVersion < 2 && r.transaction) {
          const tx = r.transaction;
          const prods = tx.objectStore(S_PRODUCTS);
          const cart = tx.objectStore(S_CART);
          const gp = prods.getAll();
          gp.onsuccess = () => {
            const byWeight = new Set(
              (gp.result as Product[]).filter((p) => p && p.weighable).map((p) => p.id),
            );
            const gc = cart.getAll();
            gc.onsuccess = () => {
              for (const item of gc.result as CartItem[]) {
                if (byWeight.has(item.productId) && item.qty >= 20) {
                  cart.put({ ...item, qty: Math.round(item.qty) / 1000 });
                }
              }
            };
          };
        }
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    return this.dbp;
  }

  private async tx(stores: string | string[], mode: IDBTransactionMode) {
    const db = await this.open();
    return db.transaction(stores, mode);
  }

  // ------------------------------------------------------------- productos ---

  async putProducts(products: Product[]): Promise<void> {
    if (!products.length) return;
    const tx = await this.tx(S_PRODUCTS, 'readwrite');
    const st = tx.objectStore(S_PRODUCTS);
    for (const p of products) st.put(p);
    await done(tx);
  }

  async getProduct(id: string): Promise<Product | undefined> {
    const tx = await this.tx(S_PRODUCTS, 'readonly');
    return req(tx.objectStore(S_PRODUCTS).get(id));
  }

  async getProducts(ids: string[]): Promise<Product[]> {
    if (!ids.length) return [];
    const tx = await this.tx(S_PRODUCTS, 'readonly');
    const st = tx.objectStore(S_PRODUCTS);
    const out = await Promise.all(ids.map((id) => req<Product | undefined>(st.get(id))));
    return out.filter((p): p is Product => !!p);
  }

  async allProducts(): Promise<Product[]> {
    const tx = await this.tx(S_PRODUCTS, 'readonly');
    return req(tx.objectStore(S_PRODUCTS).getAll());
  }

  async countProducts(): Promise<number> {
    const tx = await this.tx(S_PRODUCTS, 'readonly');
    return req(tx.objectStore(S_PRODUCTS).count());
  }

  /** Busqueda local (solo sobre lo cacheado): nombre, marca y EAN. */
  async searchLocal(query: string, limit = 60): Promise<Product[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const terms = q.split(/\s+/).filter(Boolean);
    const all = await this.allProducts();
    const out: Product[] = [];
    for (const p of all) {
      const hay = (p.name + ' ' + (p.brand || '') + ' ' + (p.ean || '')).toLowerCase();
      if (terms.every((t) => hay.includes(t))) {
        out.push(p);
        if (out.length >= limit) break;
      }
    }
    return out;
  }

  // -------------------------------------------------------------- historial ---

  /** Guarda un punto solo si el precio cambio respecto del ultimo registrado. */
  async recordPrice(productId: string, price: number, store: string, promo: string | null): Promise<boolean> {
    if (!(price > 0)) return false;
    const points = await this.historyOf(productId);
    const last = points[points.length - 1];
    if (last && last.price === price && last.store === store) return false;
    const t = Date.now();
    const tx = await this.tx(S_HISTORY, 'readwrite');
    tx.objectStore(S_HISTORY).put({
      key: productId + '|' + t,
      productId,
      t,
      price,
      store,
      promo,
    } as PricePoint);
    await done(tx);
    return true;
  }

  /**
   * Registra muchos precios de una. Lee el historial una sola vez y escribe
   * todo en una transaccion, en vez de una consulta por producto.
   */
  async recordPrices(
    entries: { productId: string; price: number; store: string; promo: string | null }[],
  ): Promise<number> {
    const valid = entries.filter((e) => e.price > 0);
    if (!valid.length) return 0;

    const last = new Map<string, PricePoint>();
    for (const p of await this.allHistory()) {
      const cur = last.get(p.productId);
      if (!cur || p.t > cur.t) last.set(p.productId, p);
    }

    const toWrite = valid.filter((e) => {
      const prev = last.get(e.productId);
      return !prev || prev.price !== e.price || prev.store !== e.store;
    });
    if (!toWrite.length) return 0;

    const t = Date.now();
    const tx = await this.tx(S_HISTORY, 'readwrite');
    const st = tx.objectStore(S_HISTORY);
    for (const e of toWrite) {
      st.put({
        key: e.productId + '|' + t,
        productId: e.productId,
        t,
        price: e.price,
        store: e.store,
        promo: e.promo,
      } as PricePoint);
    }
    await done(tx);
    return toWrite.length;
  }

  async historyOf(productId: string): Promise<PricePoint[]> {
    const tx = await this.tx(S_HISTORY, 'readonly');
    const idx = tx.objectStore(S_HISTORY).index('productId');
    const rows = await req<PricePoint[]>(idx.getAll(IDBKeyRange.only(productId)));
    return rows.sort((a, b) => a.t - b.t);
  }

  async allHistory(): Promise<PricePoint[]> {
    const tx = await this.tx(S_HISTORY, 'readonly');
    return req(tx.objectStore(S_HISTORY).getAll());
  }

  async clearHistoryOf(productId: string): Promise<void> {
    const points = await this.historyOf(productId);
    const tx = await this.tx(S_HISTORY, 'readwrite');
    const st = tx.objectStore(S_HISTORY);
    for (const p of points) st.delete(p.key);
    await done(tx);
  }

  // ------------------------------------------------------------------ carro ---

  async cart(): Promise<CartItem[]> {
    const tx = await this.tx(S_CART, 'readonly');
    return req(tx.objectStore(S_CART).getAll());
  }

  async putCartItem(item: CartItem): Promise<void> {
    const tx = await this.tx(S_CART, 'readwrite');
    tx.objectStore(S_CART).put(item);
    await done(tx);
  }

  async removeCartItem(productId: string): Promise<void> {
    const tx = await this.tx(S_CART, 'readwrite');
    tx.objectStore(S_CART).delete(productId);
    await done(tx);
  }

  async clearCart(): Promise<void> {
    const tx = await this.tx(S_CART, 'readwrite');
    tx.objectStore(S_CART).clear();
    await done(tx);
  }

  // -------------------------------------------------------------- seguidos ---

  async tracked(): Promise<string[]> {
    const tx = await this.tx(S_TRACKED, 'readonly');
    const rows = await req<{ productId: string }[]>(tx.objectStore(S_TRACKED).getAll());
    return rows.map((r) => r.productId);
  }

  async setTracked(productId: string, on: boolean): Promise<void> {
    const tx = await this.tx(S_TRACKED, 'readwrite');
    const st = tx.objectStore(S_TRACKED);
    if (on) st.put({ productId });
    else st.delete(productId);
    await done(tx);
  }

  // -------------------------------------------------------------- ajustes ---

  async settings(): Promise<Settings> {
    const tx = await this.tx(S_KV, 'readonly');
    const row = await req<{ k: string; v: Settings } | undefined>(tx.objectStore(S_KV).get('settings'));
    const saved = (row && row.v) || ({} as Partial<Settings>);
    const s: Settings = { ...DEFAULT_SETTINGS, ...saved };

    // Antes solo se guardaba el codigo de lista de precios. Si esa lista es
    // ademas el numero de una sucursal real, se toma esa; si no, queda la de
    // por defecto.
    if (!saved.branch && saved.store) {
      const n = String(Number(saved.store));
      s.branch = SUCURSALES.some((x) => x.id === n) ? n : DEFAULT_SETTINGS.branch;
    }
    return s;
  }

  async saveSettings(s: Settings): Promise<void> {
    const tx = await this.tx(S_KV, 'readwrite');
    tx.objectStore(S_KV).put({ k: 'settings', v: s });
    await done(tx);
  }

  // ------------------------------------------------------------- sucursales ---

  /** Listado bajado de la web de COTO, si es que se bajo alguna vez. */
  async sucursales(): Promise<{ list: Sucursal[]; at: number } | null> {
    const tx = await this.tx(S_KV, 'readonly');
    const row = await req<{ k: string; v: { list: Sucursal[]; at: number } } | undefined>(
      tx.objectStore(S_KV).get('sucursales'),
    );
    const v = row && row.v;
    return v && Array.isArray(v.list) && v.list.length ? v : null;
  }

  async saveSucursales(list: Sucursal[]): Promise<void> {
    const tx = await this.tx(S_KV, 'readwrite');
    tx.objectStore(S_KV).put({ k: 'sucursales', v: { list, at: Date.now() } });
    await done(tx);
  }

  // ----------------------------------------------------------------- varios ---

  /** Borra productos cacheados que no esten en la lista ni seguidos. */
  async pruneCache(keep: Set<string>): Promise<number> {
    const all = await this.allProducts();
    const drop = all.filter((p) => !keep.has(p.id));
    if (!drop.length) return 0;
    const tx = await this.tx(S_PRODUCTS, 'readwrite');
    const st = tx.objectStore(S_PRODUCTS);
    for (const p of drop) st.delete(p.id);
    await done(tx);
    return drop.length;
  }

  async wipe(): Promise<void> {
    const tx = await this.tx([S_PRODUCTS, S_HISTORY, S_CART, S_TRACKED, S_KV], 'readwrite');
    for (const s of [S_PRODUCTS, S_HISTORY, S_CART, S_TRACKED, S_KV]) tx.objectStore(s).clear();
    await done(tx);
  }

  async stats(): Promise<{ products: number; history: number; cart: number; tracked: number }> {
    const tx = await this.tx([S_PRODUCTS, S_HISTORY, S_CART, S_TRACKED], 'readonly');
    const [products, history, cart, tracked] = await Promise.all([
      req(tx.objectStore(S_PRODUCTS).count()),
      req(tx.objectStore(S_HISTORY).count()),
      req(tx.objectStore(S_CART).count()),
      req(tx.objectStore(S_TRACKED).count()),
    ]);
    return { products, history, cart, tracked };
  }
}
