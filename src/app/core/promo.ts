import { Discount, Product } from './models';

/**
 * Motor de promociones.
 *
 * COTO publica en cada producto un `discountPrice` que ya es el PRECIO UNITARIO
 * PROMEDIO con la promo aplicada. Verificado contra datos reales:
 *   2x1      $5955 -> $2977.50   (= lista / 2)
 *   3x2      $2390 -> $1593.41   (= lista * 2/3)
 *   50% 2da  $1020.99 -> $765.74 (= lista * 0.75)
 *   20%Dto   $13999 -> $11199.20 (= lista * 0.80)
 * Entonces alcanza con saber cuántas unidades forman el "combo" (takingText)
 * para calcular exacto cualquier cantidad.
 */

export type PromoKind = 'nxm' | 'nth' | 'pct' | 'payment' | 'unknown';

export interface ParsedPromo {
  kind: PromoKind;
  label: string;
  detail: string;
  /** unidades necesarias para que la promo se active */
  groupSize: number;
  /** precio unitario promedio con la promo */
  unitPrice: number | null;
  /** true = depende del medio de pago / Comunidad COTO */
  requiresPayment: boolean;
  /** NxM: unidades que se pagan (el M de "3x2") */
  payUnits: number | null;
  /** "2da al X%": descuento sobre la ultima unidad del combo */
  nthPct: number | null;
  raw: Discount;
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

function parseTaking(t: string | null): number | null {
  if (!t) return null;
  const m = /(\d+)/.exec(t);
  return m ? parseInt(m[1], 10) : null;
}

export function parsePromo(d: Discount): ParsedPromo | null {
  const text = (d.text || '').trim();
  if (!text) return null;
  const taking = parseTaking(d.takingText);
  const up = d.discountPrice;
  let m: RegExpExecArray | null;

  // 2x1, 3x2
  if ((m = /^(\d+)\s*x\s*(\d+)$/i.exec(text))) {
    const n = +m[1], pay = +m[2];
    return {
      kind: 'nxm', label: `${n}x${pay}`, detail: `Llevando ${n} pagás ${pay}`,
      groupSize: taking ?? n, unitPrice: up, requiresPayment: false,
      payUnits: pay, nthPct: null, raw: d,
    };
  }
  // "50% 2da", "70% 2da"
  if ((m = /^(\d+)\s*%\s*(2da|2do|segunda|segundo)/i.exec(text))) {
    const pct = +m[1];
    return {
      kind: 'nth', label: `2da al ${pct}%`, detail: `La 2ª unidad con ${pct}% de descuento`,
      groupSize: taking ?? 2, unitPrice: up, requiresPayment: false,
      payUnits: null, nthPct: pct, raw: d,
    };
  }
  // "20%Dto"
  if ((m = /^(\d+)\s*%\s*dto/i.exec(text))) {
    const pct = +m[1];
    const g = taking ?? 1;
    return {
      kind: 'pct', label: `${pct}% OFF`,
      detail: g > 1 ? `${pct}% de descuento llevando ${g}` : `${pct}% de descuento`,
      groupSize: g, unitPrice: up, requiresPayment: false,
      payUnits: null, nthPct: null, raw: d,
    };
  }
  // "+5%" (Comunidad) o "1 Pago 20%" (medio de pago)
  if ((m = /^\+\s*(\d+)\s*%$/.exec(text)) || (m = /^\d+\s*pago\s*(\d+)\s*%$/i.exec(text))) {
    const pct = +m[1];
    return {
      kind: 'payment', label: `${pct}% pagando`, detail: 'Según medio de pago / Comunidad COTO',
      groupSize: taking ?? 1, unitPrice: up, requiresPayment: true,
      payUnits: null, nthPct: null, raw: d,
    };
  }
  // Desconocida pero con precio: la tratamos como descuento directo.
  if (up != null) {
    return {
      kind: 'unknown', label: text, detail: d.comments || text,
      groupSize: taking ?? 1, unitPrice: up,
      requiresPayment: /comunidad/i.test(d.image || ''),
      payUnits: null, nthPct: null, raw: d,
    };
  }
  return null;
}

export function promosOf(p: Product): ParsedPromo[] {
  return (p.discounts || []).map(parsePromo).filter((x): x is ParsedPromo => !!x);
}

/** Precio de lista para la sucursal elegida (con fallback a la moda). */
export function priceOf(p: Product, store: string): number {
  const v = p.prices?.[store];
  if (typeof v === 'number' && v > 0) return v;
  const vals = Object.values(p.prices || {}).filter((x) => typeof x === 'number' && x > 0);
  if (!vals.length) return 0;
  const freq = new Map<number, number>();
  for (const x of vals) freq.set(x, (freq.get(x) || 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
}

/** Total de una línea con una promo puntual, respetando el mínimo por combo. */
export function promoTotal(promo: ParsedPromo, qty: number, unitList: number): number {
  const N = Math.max(1, promo.groupSize || 1);

  // Descuento sin minimo (N = 1): se aplica a toda la cantidad, tambien si es
  // fraccionaria. Sin este caso aparte, 0,5 kg de merluza al 20% caia en
  // floor(0,5 / 1) = 0 combos y se perdia el descuento.
  if (N === 1) {
    const u = promo.unitPrice;
    if (u == null || u >= unitList) return round2(qty * unitList);
    return round2(qty * u);
  }

  const groups = Math.floor(qty / N);
  if (groups < 1) return round2(qty * unitList);

  // Costo de un combo completo. Para 2x1/3x2 y "2da al X%" se calcula exacto
  // desde el precio de lista; para el resto se usa el precio que publica COTO.
  let comboCost: number;
  if (promo.kind === 'nxm' && promo.payUnits && promo.payUnits > 0) {
    comboCost = promo.payUnits * unitList;
  } else if (promo.kind === 'nth' && promo.nthPct != null) {
    comboCost = (N - 1) * unitList + unitList * (1 - promo.nthPct / 100);
  } else if (promo.unitPrice != null && promo.unitPrice < unitList) {
    comboCost = N * promo.unitPrice;
  } else {
    return round2(qty * unitList);
  }
  if (comboCost >= N * unitList) return round2(qty * unitList);
  return round2(groups * comboCost + (qty - groups * N) * unitList);
}

export interface PendingPromo { promo: ParsedPromo; missing: number }

export interface LineCalc {
  qty: number;
  unitList: number;
  base: number;
  total: number;
  saving: number;
  applied: ParsedPromo | null;
  /** promos que existen pero todavía no llegás al mínimo */
  pending: PendingPromo[];
  /** mejor promo por medio de pago, aunque no esté activada */
  payment: ParsedPromo | null;
}

export function calcLine(p: Product, qty: number, store: string, applyPayment: boolean): LineCalc {
  const unitList = priceOf(p, store);
  const base = round2(unitList * qty);
  const promos = promosOf(p);
  const usable = promos.filter((x) => {
    if (x.requiresPayment && !applyPayment) return false;
    // "Llevando 2" son 2 unidades, no 2 kilos: en un pesable la cantidad esta
    // en kg y el combo no tiene sentido. (Hoy COTO no publica ninguna, pero
    // si aparece no se puede aplicar mal.)
    if (p.weighable && x.groupSize > 1) return false;
    return true;
  });

  let applied: ParsedPromo | null = null;
  let total = base;
  for (const pr of usable) {
    const t = promoTotal(pr, qty, unitList);
    if (t < total - 0.001) { total = t; applied = pr; }
  }

  const pending = usable
    .filter((x) => x.groupSize > 1 && qty < x.groupSize && x !== applied)
    .map((x) => ({ promo: x, missing: round2(x.groupSize - qty) }));

  return {
    qty, unitList, base, total,
    saving: round2(base - total),
    applied, pending,
    payment: promos.find((x) => x.requiresPayment) ?? null,
  };
}

export interface CartTotals {
  base: number;
  total: number;
  saving: number;
  /** cuánto MÁS ahorrarías activando los descuentos por medio de pago */
  paymentExtra: number;
  lines: number;
  units: number;
  checkedTotal: number;
}
