import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs/operators';
import { HapticsService } from './core/haptics.service';
import { PlatformService } from './core/platform.service';
import { StoreService } from './core/store.service';
import { IconComponent } from './ui/icon.component';
import { TapDirective } from './ui/tap.directive';
import { ToastHostComponent } from './ui/toast-host.component';
import { ToastService } from './ui/toast.service';

interface Tab {
  path: string;
  label: string;
  icon: string;
}

const TABS: Tab[] = [
  { path: '/compra', label: 'Compra', icon: 'cart' },
  { path: '/buscar', label: 'Buscar', icon: 'search' },
  { path: '/promos', label: 'Promos', icon: 'tag' },
  { path: '/historial', label: 'Historial', icon: 'chart' },
  { path: '/ajustes', label: 'Ajustes', icon: 'settings' },
];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    IconComponent,
    ToastHostComponent,
    TapDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- progreso de sincronizacion -->
    @if (store.sync().running) {
      <div
        class="fixed inset-x-0 z-50 h-[3px] bg-accent/20"
        style="top: var(--safe-top)"
        role="progressbar"
      >
        <div class="h-full bg-accent transition-[width] duration-200" [style.width.%]="progress()"></div>
      </div>
    }

    <main class="min-h-dvh pb-[calc(var(--safe-bottom)+4.75rem)]">
      <router-outlet />
    </main>

    <!-- sin conexion -->
    @if (!platform.online()) {
      <div
        class="fixed inset-x-0 z-40 flex items-center justify-center gap-2 bg-ink px-4 py-1.5 text-bg
               animate-slide-up"
        [style.bottom]="'calc(var(--safe-bottom) + ' + (keyboard() ? '0rem' : '4.25rem') + ')'"
      >
        <app-icon name="wifiOff" [size]="13" [stroke]="2.4" />
        <span class="text-[11.5px] font-bold">Sin conexión — ves lo último guardado</span>
      </div>
    }

    <nav
      class="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/85 backdrop-blur-xl
             transition-transform duration-200"
      style="padding-bottom: var(--safe-bottom)"
      [class.translate-y-full]="keyboard()"
      [attr.aria-hidden]="keyboard()"
    >
      <ul class="mx-auto flex max-w-lg">
        @for (t of tabs; track t.path) {
          <li class="flex-1">
            <a
              [routerLink]="t.path"
              routerLinkActive="is-active"
              #rla="routerLinkActive"
              appTap="select"
              [rippleOff]="true"
              class="group relative flex flex-col items-center gap-0.5 py-2.5 transition"
              [class.text-accent]="rla.isActive"
              [class.text-muted]="!rla.isActive"
              [attr.aria-current]="rla.isActive ? 'page' : null"
              (click)="onTab(t, rla.isActive)"
            >
              <span
                class="absolute -top-px h-[3px] w-8 rounded-full bg-accent transition-all duration-200"
                [class.opacity-0]="!rla.isActive"
                [class.scale-x-50]="!rla.isActive"
              ></span>
              <span class="relative transition-transform duration-200" [class.-translate-y-px]="rla.isActive">
                <app-icon [name]="t.icon" [size]="21" [stroke]="rla.isActive ? 2.4 : 1.9" />
                @if (t.path === '/compra' && store.cartCount() > 0) {
                  <span
                    class="tnum absolute -right-2.5 -top-1.5 grid h-[17px] min-w-[17px] place-items-center
                           rounded-full bg-accent px-1 text-[10px] font-extrabold text-onAccent animate-pop-in"
                  >
                    {{ store.cartCount() }}
                  </span>
                }
              </span>
              <span class="text-[10px] font-bold tracking-tight">{{ t.label }}</span>
            </a>
          </li>
        }
      </ul>
    </nav>

    <app-toast-host />
  `,
})
export class AppComponent {
  store = inject(StoreService);
  platform = inject(PlatformService);
  private haptics = inject(HapticsService);
  private toast = inject(ToastService);
  private router = inject(Router);

  tabs = TABS;
  keyboard = computed(() => this.platform.keyboardOpen());
  private lastBackAt = 0;
  private url = signal('/compra');

  progress = computed(() => {
    const s = this.store.sync();
    return s.total > 0 ? Math.round((s.done / s.total) * 100) : 12;
  });

  constructor() {
    void this.platform.init();
    this.platform.onBack(() => this.handleBack());

    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.url.set(e.urlAfterRedirects));

    // la vibracion sigue al ajuste del usuario
    effect(() => this.haptics.enabled.set(this.store.settings().haptics !== false), {
      allowSignalWrites: true,
    });

    // la barra de estado acompaña al tema
    effect(() => {
      const theme = this.store.settings().theme;
      const dark =
        theme === 'dark' ||
        (theme === 'auto' &&
          typeof matchMedia === 'function' &&
          matchMedia('(prefers-color-scheme: dark)').matches);
      void this.platform.syncStatusBar(dark);
    });


    // Festejo cuando una promo se activa al sumar una unidad.
    // Lo que hace el effect va en untracked(): si no, mostrar el toast lo
    // volveria a disparar a si mismo.
    effect(
      () => {
        const ev = this.store.promoUnlocked();
        if (!ev) return;
        untracked(() => {
          this.haptics.success();
          this.toast.ok(`¡Promo ${ev.promo.label} activada! ${ev.promo.detail}`);
        });
      },
      { allowSignalWrites: true },
    );

    // avisar cuando se cae la red
    let wasOnline = true;
    effect(
      () => {
        const on = this.platform.online();
        untracked(() => {
          if (wasOnline && !on) this.haptics.warning();
          wasOnline = on;
        });
      },
      { allowSignalWrites: true },
    );
  }

  /** Tocar la pestaña en la que ya estás lleva el scroll arriba de todo. */
  onTab(t: Tab, isActive: boolean) {
    if (!isActive) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }

  /**
   * Boton atras de Android:
   *   pantalla interna -> vuelve
   *   otra pestaña     -> va a Compra
   *   ya en Compra     -> pide confirmacion antes de salir
   */
  private handleBack() {
    const url = this.url();
    if (!TABS.some((t) => url.startsWith(t.path))) {
      history.back();
      return;
    }
    if (!url.startsWith('/compra')) {
      void this.router.navigate(['/compra']);
      return;
    }
    const now = Date.now();
    if (now - this.lastBackAt < 2200) {
      void this.platform.exit();
      return;
    }
    this.lastBackAt = now;
    this.haptics.tap();
    this.toast.info('Tocá atrás de nuevo para salir');
  }
}
