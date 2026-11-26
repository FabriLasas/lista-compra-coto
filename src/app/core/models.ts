/** Modelo de datos de la app. Todo lo que persiste en IndexedDB pasa por acá. */

export interface Discount {
  id: string;
  /** Texto crudo de COTO: "2x1", "3x2", "50% 2da", "20%Dto", "+5%", "1 Pago 20%" */
  text: string;
  /** "Llevando 2" | "Llevando 3" | null */
  takingText: string | null;
  /** Precio unitario promedio ya con la promo aplicada (lo calcula COTO). */
  discountPrice: number | null;
  comments: string | null;
  image: string | null;
}

export interface Product {
  id: string;                       // prod00508911
  name: string;
  brand: string | null;
  ean: string | null;
  image: string | null;
  url: string | null;
  /** "Litro UNI", "500 Gr", etc. */
  format: string | null;
  unit: string | null;              // KG / UNI / LT
  weighable: boolean;
  /**
   * Incremento de cantidad, EN LA UNIDAD DE LA APP:
   * kg para pesables, unidades para el resto.
   * (COTO lo publica en gramos para los pesables; se convierte al mapear.)
   */
  step: number;
  /** Cantidad minima que vende COTO. 0 = no declara ninguna. */
  minQty: number;
  /** precio de lista por sucursal: { "200": 2999, "061": 2865 } */
  prices: Record<string, number>;
  discounts: Discount[];
  aisleId: string;                  // catv00001255
  aisle: string;                    // "Frescos"  -> pasillo
  section: string | null;           // "Leches Larga Vida" -> góndola
  updatedAt: number;
}

/** Un punto en el historial de precios de un producto. */
export interface PricePoint {
  key: string;                      // `${productId}|${t}`
  productId: string;
  t: number;                        // epoch ms
  price: number;
  store: string;
  /** promo vigente en ese momento, para contexto */
  promo: string | null;
}

export interface CartItem {
  productId: string;
  qty: number;
  checked: boolean;
  addedAt: number;
}

/**
 * Listas de precios que publica COTO (verificado recorriendo el catalogo).
 * Son 35; las otras ~87 sucursales comparten alguna de estas.
 */
export const PRICE_LISTS = [
  '056', '060', '061', '063', '064', '065', '075', '078', '085', '090',
  '091', '092', '107', '109', '129', '131', '133', '160', '165', '178',
  '181', '182', '184', '185', '188', '189', '197', '200', '204', '209',
  '215', '219', '220', '238', '710',
];

/**
 * Lista general: 30 de las 35 tienen precios IDENTICOS entre si (se comparo
 * producto por producto). Las unicas que se apartan son 060, 061, 078, 133 y
 * 710. Asi que para una sucursal que no publica lista propia, esta es la
 * apuesta correcta.
 */
export const GENERAL_PRICE_LIST = '200';

export interface Settings {
  /** numero de sucursal de COTO elegido por el usuario (ej. "66" = Belgrano) */
  branch: string;
  /** código de lista de precios que le corresponde a esa sucursal */
  store: string;
  /** considerar descuentos por medio de pago / Comunidad COTO en el estimado */
  applyPaymentDiscounts: boolean;
  /** orden de recorrida de los pasillos */
  aisleOrder: string[];
  theme: 'light' | 'dark' | 'auto';
  /** vibracion al tocar */
  haptics: boolean;
  lastSync: number | null;
}

export const DEFAULT_AISLE_ORDER = [
  'Frescos',
  'Almacén',
  'Bebidas',
  'Congelados',
  'Limpieza',
  'Perfumería',
  'Hogar',
  'Textil',
  'Electro',
  'Aire Libre',
  'Otros',
];

export const DEFAULT_SETTINGS: Settings = {
  branch: '66', // COTO Belgrano, Maure 1725
  store: GENERAL_PRICE_LIST,
  applyPaymentDiscounts: false,
  aisleOrder: [...DEFAULT_AISLE_ORDER],
  theme: 'auto',
  haptics: true,
  lastSync: null,
};

export interface Category {
  id: string;
  name: string;
  count: number;
  children: Category[];
}
