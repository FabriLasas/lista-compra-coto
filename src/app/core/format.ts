const ARS = new Intl.NumberFormat('es-AR', {
  style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const ARS0 = new Intl.NumberFormat('es-AR', {
  style: 'currency', currency: 'ARS', minimumFractionDigits: 0, maximumFractionDigits: 0,
});

export const money = (n: number | null | undefined) => (n == null || isNaN(n) ? '—' : ARS.format(n));
export const moneyShort = (n: number | null | undefined) => (n == null || isNaN(n) ? '—' : ARS0.format(n));

export function qtyLabel(qty: number, weighable: boolean, unit: string | null): string {
  if (weighable) return `${qty.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')} kg`;
  return `${qty} ${qty === 1 ? 'un.' : 'un.'}`;
}

export function relTime(t: number | null): string {
  if (!t) return 'nunca';
  const s = Math.floor((Date.now() - t) / 1000);
  if (s < 60) return 'recién';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  if (d === 1) return 'ayer';
  if (d < 30) return `hace ${d} días`;
  return new Date(t).toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: '2-digit' });
}

export const shortDate = (t: number) =>
  new Date(t).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });

export const fullDate = (t: number) =>
  new Date(t).toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' });
