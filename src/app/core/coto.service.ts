import { Injectable } from '@angular/core';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Category, Discount, Product } from './models';
import { Sucursal } from './sucursales';

/**
 * Cliente del catalogo de COTO.
 *
 * coto.com.ar es un SPA Angular cuyo catalogo lo sirve Constructor.io.
 * La clave publica sale del bundle del sitio (main.*.js -> key_...), y los
 * endpoints son los mismos que usa la web:
 *   /search/{q}                buscar
 *   /browse/group_id/{cat}     recorrer una categoria (pasillo)
 *   /browse/items?ids=...      traer productos puntuales (refrescar precios)
 */

const API = 'https://ac.cnstrc.com';
const KEY = 'key_r6xzz4IAoTWcipni';
const CLIENT_VERSION = 'ciojs-client-2.60.0';
const UA =
  'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

/** Tope de la API: con mas de ~100 ids la URL se pasa de largo y devuelve 400. */
export const MAX_IDS_PER_BATCH = 90;
export const MAX_PER_PAGE = 200;

export type SortBy = 'relevance' | 'name' | 'price';
export type SortOrder = 'ascending' | 'descending';

export interface SearchOpts {
  page?: number;
  perPage?: number;
  groupId?: string | null;
  sortBy?: SortBy;
  sortOrder?: SortOrder;
}

export interface SearchResult {
  products: Product[];
  total: number;
  categories: Category[];
}

/** Una campaña de ofertas de COTO ("2X1", "Hasta 50% DTO!!", "Exclusivas"...). */
export interface Campaign {
  name: string;
  count: number;
}

function parseMoney(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  let t = v.replace(/[^\d.,-]/g, '').trim();
  if (!t) return null;
  const dot = t.lastIndexOf('.');
  const comma = t.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) {
    t = comma > dot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (comma >= 0) {
    t = t.length - comma - 1 <= 2 ? t.replace(',', '.') : t.replace(/,/g, '');
  }
  const n = parseFloat(t);
  return isFinite(n) ? n : null;
}

function uuid(): string {
  const g = globalThis.crypto as Crypto | undefined;
  if (g && typeof g.randomUUID === 'function') return g.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export class CotoError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

@Injectable({ providedIn: 'root' })
export class CotoService {
  private clientId = this.readClientId();
  private sessionId = 1;
  /** las categorias cambian poco: cache en memoria por sesion */
  private treeCache: Category[] | null = null;

  private readClientId(): string {
    try {
      const k = 'coto.cio.clientId';
      let v = localStorage.getItem(k);
      if (!v) {
        v = uuid();
        localStorage.setItem(k, v);
      }
      return v;
    } catch {
      return uuid();
    }
  }

  private url(path: string, params: Record<string, string> = {}, ids: string[] = []): string {
    const sp = new URLSearchParams({
      key: KEY,
      i: this.clientId,
      s: String(this.sessionId),
      c: CLIENT_VERSION,
      ...params,
    });
    for (const id of ids) sp.append('ids', id);
    return API + path + '?' + sp.toString();
  }

  /**
   * En nativo mandamos UA/Referer como el sitio real. En el navegador NO: son
   * headers prohibidos y ademas dispararian un preflight innecesario (la API
   * ya responde con CORS abierto).
   */
  private async getJson(url: string, signal?: AbortSignal): Promise<any> {
    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.get({
        url,
        headers: {
          Accept: 'application/json',
          'User-Agent': UA,
          Referer: 'https://www.coto.com.ar/',
        },
        connectTimeout: 20000,
        readTimeout: 30000,
      });
      if (res.status < 200 || res.status >= 300) {
        throw new CotoError('COTO respondio ' + res.status, res.status);
      }
      return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    }
    const r = await fetch(url, { signal });
    if (!r.ok) throw new CotoError('COTO respondio ' + r.status, r.status);
    return r.json();
  }

  /** Igual que getJson pero para paginas HTML (el listado de sucursales). */
  private async getText(url: string, signal?: AbortSignal): Promise<string> {
    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.get({
        url,
        headers: { Accept: 'text/html', 'User-Agent': UA },
        connectTimeout: 20000,
        readTimeout: 30000,
        responseType: 'text',
      });
      if (res.status < 200 || res.status >= 300) {
        throw new CotoError('COTO respondio ' + res.status, res.status);
      }
      return typeof res.data === 'string' ? res.data : String(res.data);
    }
    const r = await fetch(url, { signal });
    if (!r.ok) throw new CotoError('COTO respondio ' + r.status, r.status);
    return r.text();
  }

  /**
   * Vuelve a bajar el listado de sucursales de la pagina publica de COTO.
   *
   * Las celdas se leen por su atributo data-label y no por posicion, asi que
   * si COTO agrega o mueve una columna no se desalinea el numero con el barrio.
   * En el navegador falla por CORS: es una funcion pensada para el telefono.
   */
  async fetchSucursales(signal?: AbortSignal): Promise<Sucursal[]> {
    const html = await this.getText('https://www.coto.com.ar/sucursales/index.asp', signal);
    const out: Sucursal[] = [];
    const rows = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
    for (const row of rows) {
      const cells = [...row.matchAll(/<td[^>]*data-label="([^"]*)"[^>]*>([\s\S]*?)<\/td>/gi)];
      if (cells.length < 3) continue;
      const get = (label: string): string => {
        const c = cells.find((x) => x[1].toLowerCase().startsWith(label));
        if (!c) return '';
        return c[2]
          .replace(/<[^>]*>/g, ' ')
          .replace(/&nbsp;/g, ' ')
          .replace(/&amp;/g, '&')
          .replace(/\s+/g, ' ')
          .trim();
      };
      const id = get('suc');
      if (!/^\d+$/.test(id)) continue;
      const dir = get('direccion');
      const i = dir.lastIndexOf(' - ');
      const tipoCell = cells.find((x) => x[1].toLowerCase().startsWith('tipo'));
      const t = tipoCell ? /btnTipo\s+([a-z]+)/i.exec(tipoCell[2]) : null;
      out.push({
        id,
        name: get('barrio') || get('sucursal'),
        address: i > 0 ? dir.slice(0, i).trim() : dir,
        zone: i > 0 ? dir.slice(i + 3).trim() : '',
        type: t ? t[1].toLowerCase() : '',
      });
    }
    if (out.length < 50) throw new CotoError('El listado de sucursales vino incompleto');
    out.sort((a, b) => a.name.localeCompare(b.name, 'es') || Number(a.id) - Number(b.id));
    return out;
  }

  // ---------------------------------------------------------------- mapeo ---

  private mapDiscounts(raw: any[]): Discount[] {
    return (raw || [])
      .map((d) => ({
        id: String((d && d.id) || ''),
        text: String((d && d.discountText) || '').trim(),
        takingText: d && d.takingText ? String(d.takingText) : null,
        discountPrice: parseMoney(d && d.discountPrice),
        comments: d && d.comments ? String(d.comments) : null,
        image: d && d.discountImage ? String(d.discountImage) : null,
      }))
      .filter((d) => d.text || d.discountPrice != null);
  }

  /** El pasillo sale del grupo mas profundo: path_list = [Categorias, Pasillo, ...]. */
  private mapAisle(groups: any[]): { aisleId: string; aisle: string; section: string | null } {
    let deepest: any = null;
    for (const g of groups || []) {
      const len = (g && g.path_list && g.path_list.length) || 0;
      const best = (deepest && deepest.path_list && deepest.path_list.length) || 0;
      if (!deepest || len > best) deepest = g;
    }
    if (!deepest) return { aisleId: 'otros', aisle: 'Otros', section: null };
    const top = deepest.path_list && deepest.path_list[1];
    if (top && top.display_name) {
      return {
        aisleId: String(top.id || 'otros'),
        aisle: String(top.display_name),
        section: deepest.display_name ? String(deepest.display_name) : null,
      };
    }
    return {
      aisleId: String(deepest.group_id || 'otros'),
      aisle: String(deepest.display_name || 'Otros'),
      section: null,
    };
  }

  private mapProduct(r: any): Product | null {
    const d = r && r.data;
    if (!d || !d.id) return null;
    const prices: Record<string, number> = {};
    for (const p of d.price || []) {
      const store = String((p && p.store) || '').trim();
      const val = typeof (p && p.listPrice) === 'number' ? p.listPrice : parseMoney(p && p.listPrice);
      if (store && val != null && val > 0) prices[store] = val;
    }
    const aisleInfo = this.mapAisle(d.groups);
    const weighable =
      d.product_weighable === 1 || d.product_weighable === '1' || d.product_weighable === true;
    // OJO: para los pesables COTO informa gramos (500, 1200, 3000...). Adentro
    // de la app todo se maneja en kilos, asi que se divide. Para los productos
    // por unidad estos campos siempre vienen en 0.
    const rawStep = Number(d.product_quantity_step) || 0;
    const rawMin = Number(d.product_minimum_quantity) || 0;
    const step = weighable
      ? rawStep > 0
        ? rawStep / 1000
        : 0.1
      : rawStep > 0
        ? rawStep
        : 1;
    const minQty = weighable ? (rawMin > 0 ? rawMin / 1000 : 0) : rawMin > 0 ? rawMin : 0;
    return {
      id: String(d.id),
      name: String(r.value || d.sku_display_name || d.sku_description || 'Producto'),
      brand: d.product_brand ? String(d.product_brand) : null,
      ean: d.product_main_ean ? String(d.product_main_ean) : null,
      image: d.product_medium_image_url || d.image_url || d.product_large_image_url || null,
      url: d.url ? String(d.url) : null,
      format: d.product_format ? String(d.product_format) : null,
      unit: d.product_unit_of_measure ? String(d.product_unit_of_measure) : null,
      weighable,
      step,
      minQty,
      prices,
      discounts: this.mapDiscounts(d.discounts),
      aisleId: aisleInfo.aisleId,
      aisle: aisleInfo.aisle,
      section: aisleInfo.section,
      updatedAt: Date.now(),
    };
  }

  private mapCategories(groups: any[]): Category[] {
    const walk = (ns: any[]): Category[] =>
      (ns || []).map((n) => ({
        id: String(n.group_id),
        name: String(n.display_name || ''),
        count: Number(n.count || 0),
        children: walk(n.children),
      }));
    const root = (groups || [])[0];
    return root && root.children ? walk(root.children) : walk(groups);
  }

  private mapResponse(j: any): SearchResult {
    const res = (j && j.response) || {};
    const products = (res.results || [])
      .map((r: any) => this.mapProduct(r))
      .filter((p: Product | null): p is Product => !!p);
    return {
      products,
      total: Number(res.total_num_results != null ? res.total_num_results : products.length),
      categories: this.mapCategories(res.groups),
    };
  }

  // -------------------------------------------------------------- consulta ---

  async search(query: string, opts: SearchOpts = {}, signal?: AbortSignal): Promise<SearchResult> {
    const q = (query || '').trim();
    if (!q) return { products: [], total: 0, categories: [] };
    const params: Record<string, string> = {
      num_results_per_page: String(Math.min(opts.perPage || 30, MAX_PER_PAGE)),
      page: String(opts.page || 1),
    };
    if (opts.sortBy && opts.sortBy !== 'relevance') {
      params['sort_by'] = opts.sortBy;
      params['sort_order'] = opts.sortOrder || 'ascending';
    }
    if (opts.groupId) params['filters[group_id]'] = opts.groupId;
    const j = await this.getJson(this.url('/search/' + encodeURIComponent(q), params), signal);
    return this.mapResponse(j);
  }

  async browse(groupId: string, opts: SearchOpts = {}, signal?: AbortSignal): Promise<SearchResult> {
    const params: Record<string, string> = {
      num_results_per_page: String(Math.min(opts.perPage || 30, MAX_PER_PAGE)),
      page: String(opts.page || 1),
    };
    if (opts.sortBy && opts.sortBy !== 'relevance') {
      params['sort_by'] = opts.sortBy;
      params['sort_order'] = opts.sortOrder || 'ascending';
    }
    const j = await this.getJson(
      this.url('/browse/group_id/' + encodeURIComponent(groupId), params),
      signal,
    );
    return this.mapResponse(j);
  }

  /** Trae productos puntuales por id. Max MAX_IDS_PER_BATCH por llamada. */
  async itemsByIds(ids: string[], signal?: AbortSignal): Promise<Product[]> {
    const list = ids.filter(Boolean).slice(0, MAX_IDS_PER_BATCH);
    if (!list.length) return [];
    const url = this.url(
      '/browse/items',
      { num_results_per_page: String(list.length), page: '1' },
      list,
    );
    const j = await this.getJson(url, signal);
    return this.mapResponse(j).products;
  }

  /** Arbol de pasillos (categorias raiz de COTO). */
  async categories(force = false, signal?: AbortSignal): Promise<Category[]> {
    if (this.treeCache && !force) return this.treeCache;
    const url = this.url('/browse/group_id/categoria', { num_results_per_page: '1', page: '1' });
    const cats = this.mapResponse(await this.getJson(url, signal)).categories;
    if (cats.length) this.treeCache = cats;
    return cats;
  }

  /** Subcategorias (gondolas) de un pasillo. */
  async subcategories(groupId: string, signal?: AbortSignal): Promise<Category[]> {
    const url = this.url('/browse/group_id/' + encodeURIComponent(groupId), {
      num_results_per_page: '1',
      page: '1',
    });
    const j = await this.getJson(url, signal);
    const find = (ns: any[]): any => {
      for (const n of ns || []) {
        if (n.group_id === groupId) return n;
        const f = find(n.children);
        if (f) return f;
      }
      return null;
    };
    const node = find((j && j.response && j.response.groups) || []);
    return node ? this.mapCategories([{ children: node.children }]) : [];
  }

  /**
   * Campañas de oferta vigentes hoy, con cuantos productos tiene cada una.
   * Salen de la faceta "Ofertas" (sale_type) del catalogo.
   */
  async campaigns(signal?: AbortSignal): Promise<Campaign[]> {
    const url = this.url('/browse/group_id/categoria', { num_results_per_page: '1', page: '1' });
    const j = await this.getJson(url, signal);
    const facets = (j && j.response && j.response.facets) || [];
    const f = facets.find((x: any) => x && x.name === 'sale_type');
    return ((f && f.options) || [])
      .map((o: any) => ({
        name: String(o.display_name || o.value || '').trim(),
        count: Number(o.count || 0),
      }))
      .filter((c: Campaign) => c.name && c.count > 0)
      .sort((a: Campaign, b: Campaign) => b.count - a.count);
  }

  /** Productos de una campaña de ofertas. */
  async browseCampaign(name: string, opts: SearchOpts = {}, signal?: AbortSignal): Promise<SearchResult> {
    const params: Record<string, string> = {
      num_results_per_page: String(Math.min(opts.perPage || 30, MAX_PER_PAGE)),
      page: String(opts.page || 1),
    };
    if (opts.sortBy && opts.sortBy !== 'relevance') {
      params['sort_by'] = opts.sortBy;
      params['sort_order'] = opts.sortOrder || 'ascending';
    }
    if (opts.groupId) params['filters[group_id]'] = opts.groupId;
    const j = await this.getJson(
      this.url('/browse/sale_type/' + encodeURIComponent(name), params),
      signal,
    );
    return this.mapResponse(j);
  }

  async suggestions(query: string, signal?: AbortSignal): Promise<string[]> {
    const q = (query || '').trim();
    if (q.length < 2) return [];
    try {
      const url = this.url('/autocomplete/' + encodeURIComponent(q));
      const j = await this.getJson(url, signal);
      const sec = (j && j.sections && j.sections['Search Suggestions']) || [];
      return sec
        .map((s: any) => String((s && s.value) || ''))
        .filter(Boolean)
        .slice(0, 6);
    } catch {
      return [];
    }
  }

  /**
   * Refresca precios de muchos productos en lotes.
   * Devuelve solo los que COTO sigue publicando.
   */
  async refreshMany(
    ids: string[],
    onProgress?: (done: number, total: number) => void,
    signal?: AbortSignal,
  ): Promise<Product[]> {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    const out: Product[] = [];
    for (let i = 0; i < unique.length; i += MAX_IDS_PER_BATCH) {
      if (signal && signal.aborted) throw new CotoError('Actualizacion cancelada');
      const chunk = unique.slice(i, i + MAX_IDS_PER_BATCH);
      const got = await this.itemsByIds(chunk, signal);
      out.push(...got);
      if (onProgress) onProgress(Math.min(i + chunk.length, unique.length), unique.length);
      if (i + MAX_IDS_PER_BATCH < unique.length) {
        await new Promise((r) => setTimeout(r, 120));
      }
    }
    return out;
  }

  /** Descarga una categoria entera, paginando. Para uso offline. */
  async downloadCategory(
    groupId: string,
    onProgress?: (done: number, total: number) => void,
    signal?: AbortSignal,
    maxPages = 50,
  ): Promise<Product[]> {
    const out: Product[] = [];
    let page = 1;
    let total = 0;
    while (page <= maxPages) {
      if (signal && signal.aborted) throw new CotoError('Descarga cancelada');
      const r = await this.browse(groupId, { page, perPage: MAX_PER_PAGE }, signal);
      if (page === 1) total = r.total;
      out.push(...r.products);
      if (onProgress) onProgress(out.length, Math.min(total, maxPages * MAX_PER_PAGE));
      if (r.products.length < MAX_PER_PAGE || out.length >= total) break;
      page++;
      await new Promise((res) => setTimeout(res, 150));
    }
    return out;
  }
}
