import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'compra' },
  {
    path: 'compra',
    title: 'Compra',
    loadComponent: () => import('./pages/compra.page').then((m) => m.CompraPage),
  },
  {
    path: 'buscar',
    title: 'Buscar',
    loadComponent: () => import('./pages/buscar.page').then((m) => m.BuscarPage),
  },
  {
    path: 'promos',
    title: 'Promos',
    loadComponent: () => import('./pages/promos.page').then((m) => m.PromosPage),
  },
  {
    path: 'desglose',
    title: 'Desglose de la compra',
    loadComponent: () => import('./pages/desglose.page').then((m) => m.DesglosePage),
  },
  {
    path: 'historial',
    title: 'Historial de precios',
    loadComponent: () => import('./pages/historial.page').then((m) => m.HistorialPage),
  },
  {
    path: 'ajustes',
    title: 'Ajustes',
    loadComponent: () => import('./pages/ajustes.page').then((m) => m.AjustesPage),
  },
  {
    path: 'producto/:id',
    title: 'Producto',
    loadComponent: () => import('./pages/producto.page').then((m) => m.ProductoPage),
  },
  { path: '**', redirectTo: 'compra' },
];
