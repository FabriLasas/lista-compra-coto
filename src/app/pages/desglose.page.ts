import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Share } from '@capacitor/share';
import { fullDate, money } from '../core/format';
import { HapticsService } from '../core/haptics.service';
import { calcLine } from '../core/promo';
import { StoreService } from '../core/store.service';
import { IconComponent } from '../ui/icon.component';
import { TapDirective } from '../ui/tap.directive';
import { ToastService } from '../ui/toast.service';

/**
 * Desglose final de la compra: todo lo que vas a pagar, línea por línea, con
 * los subtotales por pasillo y de dónde sale cada peso de descuento.
 */
@Component({
  standalone: true,
  imports: [IconComponent, TapDirective],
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
        <div class="min-w-0 flex-1">
          <p class="truncate text-[14px] font-extrabold leading-tight">Desglose de la compra</p>
          <p class="truncate text-[10.5px] font-medium text-muted">
            {{ branchLabel() }} · {{ fecha }}
          </p>
        </div>
        <button
          type="button"
          appTap="press"
          class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface2 text-ink
                 active:scale-90"
          aria-label="Compartir el desglose"
          (click)="compartir()"
        >
          <app-icon name="download" [size]="18" [stroke]="2.2" class="rotate-180" />
        </button>
      </header>

      @if (!groups().length) {
        <div class="flex flex-col items-center px-8 pt-24 text-center">
          <app-icon name="cart" [size]="30" class="text-muted/50" />
          <p class="mt-3 text-[15px] font-bold">No hay nada que desglosar</p>
          <p class="mt-1 text-[12.5px] text-muted">Agregá productos a tu lista primero.</p>
          <button appTap="press" class="btn-ghost mt-5 h-11 px-5 text-[13px]" (click)="back()">
            Volver
          </button>
        </div>
      } @else {
        <!-- ------------------------------------------------- total arriba -->
        <section class="px-4 pt-4">
          <div class="card overflow-hidden">
            <div class="bg-accent p-4 text-onAccent">
              <p class="text-[11px] font-bold uppercase tracking-wider opacity-80">Total estimado</p>
              <p class="tnum mt-0.5 text-[34px] font-extrabold leading-none tracking-tight">
                {{ money(t().total) }}
              </p>
              <p class="mt-1.5 text-[11.5px] font-semibold opacity-85">
                {{ t().lines }} producto{{ t().lines === 1 ? '' : 's' }} ·
                {{ unidades() }}
              </p>
            </div>

            <dl class="divide-y divide-line">
              <div class="flex items-center justify-between px-4 py-2.5">
                <dt class="text-[12.5px] font-semibold text-muted">Precio de lista</dt>
                <dd class="tnum text-[13.5px] font-bold">{{ money(t().base) }}</dd>
              </div>

              @if (t().saving > 0) {
                <div class="flex items-center justify-between px-4 py-2.5">
                  <dt class="text-[12.5px] font-semibold text-ok">
                    Descuentos por promociones
                    <span class="block text-[10.5px] font-medium text-muted">
                      {{ conPromo().length }}
                      {{ conPromo().length === 1 ? 'producto' : 'productos' }} con promo
                    </span>
                  </dt>
                  <dd class="tnum text-[13.5px] font-bold text-ok">−{{ money(t().saving) }}</dd>
                </div>
              }

              @if (store.settings().applyPaymentDiscounts) {
                <div class="flex items-center justify-between px-4 py-2.5">
                  <dt class="text-[12.5px] font-semibold text-promo">
                    Incluye descuentos por medio de pago
                    <span class="block text-[10.5px] font-medium text-muted">
                      Comunidad COTO / promos bancarias
                    </span>
                  </dt>
                  <dd class="tnum text-[12px] font-bold text-promo">aplicado</dd>
                </div>
              } @else if (t().paymentExtra > 0) {
                <div class="flex items-center justify-between px-4 py-2.5">
                  <dt class="text-[12.5px] font-semibold text-muted">
                    Sin descuentos por medio de pago
                    <span class="block text-[10.5px] font-medium text-muted">
                      Activándolos bajaría {{ money(t().paymentExtra) }} más
                    </span>
                  </dt>
                  <dd class="tnum text-[12px] font-bold text-muted">—</dd>
                </div>
              }

              <div class="flex items-center justify-between bg-surface2/60 px-4 py-3">
                <dt class="text-[13px] font-extrabold">Total a pagar (estimado)</dt>
                <dd class="tnum text-[16px] font-extrabold">{{ money(t().total) }}</dd>
              </div>
            </dl>
          </div>
        </section>

        <!-- --------------------------------------------- detalle por pasillo -->
        <section class="space-y-3 px-4 pt-3">
          @for (g of groups(); track g.aisle; let gi = $index) {
            <div class="card overflow-hidden rise" [style.animation-delay]="delay(gi)">
              <div class="flex items-center gap-2 border-b border-line bg-surface2/50 px-4 py-2.5">
                <p class="min-w-0 flex-1 truncate text-[12.5px] font-extrabold">{{ g.aisle }}</p>
                <span class="tnum text-[13px] font-extrabold">{{ money(g.total) }}</span>
              </div>

              @for (s of g.sections; track s.section) {
                @for (l of s.lines; track l.item.productId) {
                  <div class="border-b border-line px-4 py-2.5 last:border-0">
                    <div class="flex items-start gap-2">
                      <p class="min-w-0 flex-1 text-[12.5px] font-semibold leading-tight">
                        {{ l.product.name }}
                      </p>
                      <span class="tnum shrink-0 text-[13px] font-extrabold">
                        {{ money(l.calc.total) }}
                      </span>
                    </div>

                    <div
                      class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium
                             text-muted"
                    >
                      <span class="tnum">
                        {{ cantidad(l) }} ×
                        {{ l.calc.unitList > 0 ? money(l.calc.unitList) : 'sin precio' }}
                      </span>
                      @if (l.calc.applied) {
                        <span class="chip bg-accent/12 text-accent">
                          {{ l.calc.applied.label }}
                        </span>
                        <span class="tnum font-bold text-ok">−{{ money(l.calc.saving) }}</span>
                        <span class="tnum line-through opacity-60">{{ money(l.calc.base) }}</span>
                      }
                    </div>
                  </div>
                }
              }
            </div>
          }
        </section>

        <section class="px-4 pt-3">
          <button appTap="press" class="btn-ghost h-12 w-full gap-2 text-[13.5px]" (click)="compartir()">
            <app-icon name="download" [size]="17" [stroke]="2.2" class="rotate-180" />
            Compartir el desglose
          </button>
          <p class="mt-3 px-1 text-center text-[10.5px] leading-relaxed text-muted">
            Estimado con los precios que publica COTO para {{ branchLabel() }}, al {{ fecha }}. El
            ticket final lo define la caja: puede cambiar por stock, balanza, promos que arrancan o
            vencen ese día y topes por cliente.
          </p>
        </section>
      }
    </div>
  `,
})
export class DesglosePage {
  store = inject(StoreService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private haptics = inject(HapticsService);

  money = money;
  fecha = fullDate(Date.now());

  groups = computed(() => this.store.groups());
  t = computed(() => this.store.totals());
  conPromo = computed(() => this.store.lines().filter((l) => !!l.calc.applied));

  branchLabel = computed(() => {
    const b = this.store.branch();
    return b ? `Suc. ${b.id} · ${b.name}` : 'lista ' + this.store.settings().store;
  });

  /** "3 unidades y 1,5 kg", separa lo que se cuenta de lo que se pesa. */
  unidades = computed(() => {
    let un = 0;
    let kg = 0;
    for (const l of this.store.lines()) {
      if (l.product.weighable) kg += l.item.qty;
      else un += l.item.qty;
    }
    const partes: string[] = [];
    if (un > 0) partes.push(`${Math.round(un)} ${un === 1 ? 'unidad' : 'unidades'}`);
    if (kg > 0) partes.push(`${kg.toLocaleString('es-AR', { maximumFractionDigits: 2 })} kg`);
    return partes.join(' y ') || 'sin cantidades';
  });

  delay(i: number) {
    return Math.min(i, 6) * 45 + 'ms';
  }

  cantidad(l: { product: { weighable: boolean }; item: { qty: number } }): string {
    if (!l.product.weighable) return String(Math.round(l.item.qty));
    const v = Math.round(l.item.qty * 1000) / 1000;
    return v < 1
      ? Math.round(v * 1000) + ' g'
      : v.toLocaleString('es-AR', { maximumFractionDigits: 2 }) + ' kg';
  }

  back() {
    if (history.length > 1) history.back();
    else void this.router.navigate(['/compra']);
  }

  /** Arma el desglose en texto plano, listo para mandar por WhatsApp. */
  private texto(): string {
    const L: string[] = [];
    L.push(`Compra COTO — ${this.branchLabel()}`);
    L.push(this.fecha);
    L.push('');
    for (const g of this.groups()) {
      L.push(`— ${g.aisle} — ${money(g.total)}`);
      for (const s of g.sections) {
        for (const l of s.lines) {
          const promo = l.calc.applied ? `  [${l.calc.applied.label} −${money(l.calc.saving)}]` : '';
          L.push(`   ${this.cantidad(l)} x ${l.product.name} — ${money(l.calc.total)}${promo}`);
        }
      }
      L.push('');
    }
    const t = this.t();
    L.push(`Precio de lista: ${money(t.base)}`);
    if (t.saving > 0) L.push(`Descuentos por promos: −${money(t.saving)}`);
    if (this.store.settings().applyPaymentDiscounts) {
      L.push('Incluye descuentos por medio de pago');
    }
    L.push(`TOTAL ESTIMADO: ${money(t.total)}`);
    L.push(`(${t.lines} productos · ${this.unidades()})`);
    return L.join('\n');
  }

  async compartir() {
    const text = this.texto();
    try {
      await Share.share({ title: 'Desglose de la compra', text, dialogTitle: 'Compartir desglose' });
      this.haptics.success();
    } catch {
      // en navegador o si el usuario cancela: al portapapeles
      try {
        await navigator.clipboard.writeText(text);
        this.toast.ok('Desglose copiado');
      } catch {
        this.toast.error('No se pudo compartir');
      }
    }
  }
}
