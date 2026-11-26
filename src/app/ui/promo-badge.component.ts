import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { ParsedPromo } from '../core/promo';
import { IconComponent } from './icon.component';

@Component({
  selector: 'app-promo-badge',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (promo) {
      <span class="chip" [class]="cls" [attr.title]="promo.detail">
        <app-icon [name]="promo.requiresPayment ? 'tag' : 'tag'" [size]="11" [stroke]="2.6" />
        {{ promo.label }}
        @if (muted) {
          <span class="font-medium opacity-80">· falta {{ missing }}</span>
        }
      </span>
    }
  `,
})
export class PromoBadgeComponent {
  @Input() promo: ParsedPromo | null = null;
  /** true = la promo existe pero todavia no llegas al minimo */
  @Input() muted = false;
  @Input() missing: number | string = '';

  get cls(): string {
    if (this.muted) return 'bg-surface2 text-muted border border-line';
    if (!this.promo) return '';
    if (this.promo.requiresPayment) return 'bg-promo/12 text-promo ring-1 ring-promo/25';
    if (this.promo.kind === 'nxm' || this.promo.kind === 'nth')
      return 'bg-accent text-onAccent';
    return 'bg-ok/14 text-ok ring-1 ring-ok/25';
  }
}
