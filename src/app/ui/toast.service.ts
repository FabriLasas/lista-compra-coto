import { Injectable, signal } from '@angular/core';

export interface Toast {
  id: number;
  text: string;
  kind: 'ok' | 'error' | 'info';
  action?: { label: string; run: () => void };
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private seq = 0;

  show(text: string, kind: Toast['kind'] = 'info', action?: Toast['action'], ms = 3200) {
    const id = ++this.seq;
    // update() y no set([...this.toasts()]): leer la signal aca la volveria
    // dependencia de cualquier effect que muestre un toast, y eso cicla.
    this.toasts.update((list) => [...list, { id, text, kind, action }]);
    setTimeout(() => this.dismiss(id), ms);
    return id;
  }

  ok(text: string, action?: Toast['action']) {
    return this.show(text, 'ok', action);
  }
  error(text: string) {
    return this.show(text, 'error', undefined, 4500);
  }
  info(text: string, action?: Toast['action']) {
    return this.show(text, 'info', action);
  }

  dismiss(id: number) {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }
}
