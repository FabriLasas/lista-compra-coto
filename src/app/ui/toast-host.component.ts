import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IconComponent } from './icon.component';
import { ToastService } from './toast.service';

@Component({
  selector: 'app-toast-host',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-2 px-4"
      style="bottom: calc(var(--safe-bottom) + 5.5rem)"
    >
      @for (t of toasts.toasts(); track t.id) {
        <div
          class="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl px-4 py-3
                 shadow-pop animate-fade-up border"
          [class]="
            t.kind === 'error'
              ? 'bg-accent text-onAccent border-transparent'
              : t.kind === 'ok'
                ? 'bg-ok text-white border-transparent'
                : 'bg-ink text-bg border-transparent'
          "
        >
          <app-icon
            [name]="t.kind === 'error' ? 'alert' : t.kind === 'ok' ? 'check' : 'info'"
            [size]="18"
          />
          <span class="flex-1 text-[13px] font-medium leading-snug">{{ t.text }}</span>
          @if (t.action) {
            <button
              class="shrink-0 rounded-full bg-white/20 px-3 py-1 text-[12px] font-bold active:scale-95"
              (click)="run(t)"
            >
              {{ t.action.label }}
            </button>
          }
        </div>
      }
    </div>
  `,
})
export class ToastHostComponent {
  toasts = inject(ToastService);

  run(t: { id: number; action?: { run: () => void } }) {
    t.action?.run();
    this.toasts.dismiss(t.id);
  }
}
