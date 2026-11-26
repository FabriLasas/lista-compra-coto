# Lista de compra COTO

App para Android para armar la lista del supermercado con los productos y precios reales de COTO. Calcula cuánto vas a gastar con las promociones vigentes, ordena la lista por pasillo y guarda el historial de precios de cada producto.

La hice para uso personal, porque el precio final con las promos nunca coincidía con lo que calculaba de cabeza.

<p>
  <img src="capturas/01-compra.jpg" width="220" alt="Lista de compra">
  <img src="capturas/02-buscar.jpg" width="220" alt="Búsqueda de productos">
  <img src="capturas/03-promos.jpg" width="220" alt="Promociones">
</p>

## Pantallas

- **Compra:** la lista agrupada por pasillo, con el total estimado, lo que ahorrás con las promos y aviso cuando te falta una unidad para que se active una.
- **Buscar:** búsqueda en el catálogo de COTO o recorrido por categoría.
- **Promos:** las campañas vigentes del día y cuáles aplican a lo que tenés en la lista.
- **Historial:** cómo cambió el precio de cada producto (mínimo, máximo y variación).
- **Ajustes:** sucursal, orden de recorrida del súper y tema claro u oscuro.

## Cómo calcula las promociones

COTO publica en cada producto el tipo de descuento y cuántas unidades forman el combo. Con eso la app calcula el precio de cualquier cantidad:

```
combos = floor(cantidad / N)          N = unidades del combo
total  = combos * costoCombo + (cantidad - combos * N) * precioLista
```

Los casos `2x1`, `3x2` y `2da al 50%` se calculan exactos; los descuentos porcentuales usan el precio con descuento que publica COTO. Los descuentos por medio de pago no se suman a las promos del producto: la app toma el mejor de los dos. Los productos por peso respetan el mínimo y el paso de venta (por ejemplo, de a 500 g).

El cálculo está en [`src/app/core/promo.ts`](src/app/core/promo.ts).

## De dónde salen los datos

El catálogo del sitio de COTO lo sirve Constructor.io. La app consulta los mismos endpoints públicos de búsqueda que usa el sitio, desde [`src/app/core/coto.service.ts`](src/app/core/coto.service.ts). En Android las llamadas van por `CapacitorHttp`; en el navegador, con `fetch`.

No hay backend ni cuenta: la lista, el historial de precios y los ajustes se guardan en IndexedDB en el teléfono.

Es un proyecto personal y no tiene relación con COTO.

## Tecnologías

- Angular 18 y TypeScript, con signals para el estado
- Tailwind CSS
- Capacitor para Android (HTTP nativo, vibración, botón atrás, barra de estado)
- IndexedDB

## Estructura

```
src/app/core/
  coto.service.ts      Cliente del catálogo de COTO
  promo.ts             Lectura y cálculo de promociones
  store.service.ts     Estado de la app (lista, totales, agrupado por pasillo)
  db.service.ts        Persistencia en IndexedDB
  sucursales.ts        Listado de sucursales
src/app/pages/         Pantallas
src/app/ui/            Componentes compartidos
scripts/build-apk.mjs  Compila el APK
```

## Cómo correrlo

```bash
npm install
npm start
```

Para generar el APK hacen falta Android Studio y su SDK:

```bash
npm run apk
```

## Autor

Fabrizio Lasas, estudiante de la Tecnicatura en Programación de Sistemas (UCES). [LinkedIn](https://www.linkedin.com/in/fabriziolasas)
