import { Injectable, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Keyboard, KeyboardResize } from '@capacitor/keyboard';
import { Network } from '@capacitor/network';
import { StatusBar, Style } from '@capacitor/status-bar';

/**
 * Todo lo que hace que la app se sienta parte de Android y no una web
 * adentro de un marco: boton atras, teclado, barra de estado y estado de red.
 */
@Injectable({ providedIn: 'root' })
export class PlatformService {
  readonly native = Capacitor.isNativePlatform();
  readonly online = signal(true);
  readonly keyboardOpen = signal(false);
  /** se dispara cuando la app vuelve del segundo plano */
  readonly resumedAt = signal(0);

  private backHandler: (() => void) | null = null;

  async init() {
    this.watchNetwork();
    if (!this.native) return;

    // El teclado empuja el contenido en vez de taparlo. Cada llamada va en su
    // propio try: si una no esta soportada, las demas igual se aplican y sobre
    // todo los listeners quedan registrados.
    try {
      await Keyboard.setResizeMode({ mode: KeyboardResize.Native });
    } catch {
      /* no soportado */
    }
    try {
      // en iOS llegan los "will", en Android los "did": escuchamos los cuatro
      Keyboard.addListener('keyboardWillShow', () => this.keyboardOpen.set(true));
      Keyboard.addListener('keyboardDidShow', () => this.keyboardOpen.set(true));
      Keyboard.addListener('keyboardWillHide', () => this.keyboardOpen.set(false));
      Keyboard.addListener('keyboardDidHide', () => this.keyboardOpen.set(false));
    } catch {
      /* el plugin no esta disponible en este dispositivo */
    }

    try {
      App.addListener('resume', () => this.resumedAt.set(Date.now()));
      App.addListener('backButton', () => this.backHandler?.());
    } catch {
      /* idem */
    }
  }

  private async watchNetwork() {
    try {
      const s = await Network.getStatus();
      this.online.set(s.connected);
      Network.addListener('networkStatusChange', (st) => this.online.set(st.connected));
    } catch {
      this.online.set(true);
    }
  }

  /** Quien maneja el boton atras de Android (lo define el shell). */
  onBack(fn: () => void) {
    this.backHandler = fn;
  }

  async exit() {
    if (!this.native) return;
    try {
      await App.exitApp();
    } catch {
      /* nada que hacer */
    }
  }

  /** La barra de estado acompaña al tema de la app. */
  async syncStatusBar(dark: boolean) {
    if (!this.native) return;
    try {
      await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
      await StatusBar.setBackgroundColor({ color: dark ? '#111110' : '#faf9f7' });
    } catch {
      /* iOS no deja setBackgroundColor y algunos Android tampoco */
    }
  }

  async hideKeyboard() {
    if (!this.native) return;
    try {
      await Keyboard.hide();
    } catch {
      /* nada */
    }
  }
}
