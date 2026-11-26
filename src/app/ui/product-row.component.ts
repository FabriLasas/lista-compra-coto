import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { Product } from '../core/models';
import { money } from '../core/format';
import { ParsedPromo, priceOf, promosOf } from '../core/promo';
import { IconComponent } from './icon.component';
import { PromoBadgeComponent } from './promo-badge.component';
import { QtyStepperComponent } from './qty-stepper.component';

@Component({
  selector: 'app-product-row',
  standalone: true,
  imports: [IconComponent, PromoBadgeComponent, QtyStepperComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex items-start gap-3 px-3.5 py-3">
      <!-- foto -->
      <div
        class="relative grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl
               border border-line bg-white"
      >
        @if (product.image && !imgFailed) {
          <img
            [src]="product.image"
            [alt]="product.name"
            loading="lazy"
            decoding="async"
            class="h-full w-full object-contain p-1"
            (error)="imgFailed = true"
          />
        } @else {
          <app-icon name="package" [size]="22" class="text-muted/60" />
        }
      </div>

      <!-- datos -->
      <div class="min-w-0 flex-1">
        <button class="block w-full text-left" (click)="open.emit(product)">
          @if (product.brand) {
            <p class="truncate text-[10.5px] font-bold uppercase tracking-wide text-muted">
              {{ product.brand }}
            </p>
          }
          <p class="line-clamp-2 text-[13.5px] font-semibold leading-tight text-ink">
            {{ product.name }}
          </p>
        </button>

        <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          @if (hasPrice) {
            <span class="tnum text-[15px] font-extrabold text-ink">{{ unitPrice }}</span>
          } @else {
            <span class="chip bg-warn/12 text-warn">sin precio publicado</span>
          }
          @if (hasPrice && bestPromo && bestPromo.unitPrice) {
            <span class="tnum text-[11.5px] font-semibold text-muted line-through">
              {{ listPriceLabel }}
            </span>
          }
        </div>

        @if (promos.length) {
          <div class="mt-1.5 flex flex-wrap gap-1.5">
            @for (p of promos; track p.raw.id) {
              <app-promo-badge [promo]="p" />
            }
          </div>
        }

        @if (showAisle && product.aisle) {
          <p class="mt-1.5 truncate text-[10.5px] font-medium text-muted">
            {{ product.aisle }}@if (product.section) { · {{ product.section }} }
          </p>
        }
      </div>

      <!-- acciones -->
      <div class="flex shrink-0 flex-col items-end gap-2">
        @if (qty > 0) {
          <app-qty-stepper
            [qty]="qty"
            [step]="product.step"
            [min]="product.minQty"
            [weighable]="product.weighable"
            [compact]="true"
            (changed)="qtyChange.emit($event)"
          />
        } @else {
          <button
            type="button"
            class="btn-accent h-9 gap-1.5 px-3 text-[12.5px]"
            (click)="add.emit(product)"
          >
            <app-icon name="plus" [size]="15" [stroke]="2.6" />
            Agregar
          </button>
        }
        @if (showTrack) {
          <button
            type="button"
            class="grid h-8 w-8 place-items-center rounded-full border border-line transition active:scale-90"
            [class]="tracked ? 'bg-warn/15 text-warn border-warn/30' : 'bg-surface2 text-muted'"
            [attr.aria-label]="tracked ? 'Dejar de seguir el precio' : 'Seguir el precio'"
            (click)="track.emit(product)"
          >
            <app-icon name="star" [size]="15" [stroke]="tracked ? 0 : 2" />
          </button>
        }
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      app-promo-badge:has(.chip) {
        display: inline-flex;
      }
    `,
  ],
})
export class ProductRowComponent {
  @Input({ required: true }) product!: Product;
  @Input() store = '200';
  @Input() qty = 0;
  @Input() tracked = false;
  @Input() showTrack = true;
  @Input() showAisle = true;

  @Output() add = new EventEmitter<Product>();
  @Output() qtyChange = new EventEmitter<number>();
  @Output() track = new EventEmitter<Product>();
  @Output() open = new EventEmitter<Product>();

  imgFailed = false;

  get promos(): ParsedPromo[] {
    return promosOf(this.product);
  }

  get bestPromo(): ParsedPromo | null {
    const list = this.promos.filter((p) => p.unitPrice != null);
    if (!list.length) return null;
    return list.reduce((a, b) => ((a.unitPrice ?? 0) <= (b.unitPrice ?? 0) ? a : b));
  }

  get hasPrice(): boolean {
    return priceOf(this.product, this.store) > 0;
  }

  get listPriceLabel(): string {
    return money(priceOf(this.product, this.store));
  }

  get unitPrice(): string {
    const list = priceOf(this.product, this.store);
    const best = this.bestPromo;
    const value = best && best.unitPrice != null && best.unitPrice < list ? best.unitPrice : list;
    const suffix = this.product.weighable ? ' /kg' : '';
    return money(value) + suffix;
  }
}
