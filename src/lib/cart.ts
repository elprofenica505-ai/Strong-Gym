/**
 * Lógica del carrito de compra pública. El carrito vive EN EL NAVEGADOR
 * (localStorage): no hay tabla de carrito y no hace falta login.
 *
 * Principios de seguridad (ver tarea carrito/panel):
 * - El navegador NO decide precio ni stock. Los precios se guardan sólo
 *   para mostrar un subtotal referencial; el servidor (RPC
 *   `embudo_crear_orden`) reconosulta precio/disponibilidad/stock antes
 *   de crear la orden.
 * - El total que se cobra siempre lo fija la base, no el localStorage.
 * - Se rechazan cantidades inválidas (<1 o >10) y productos inexistentes.
 * - El carrito no descuenta stock: el stock se descuenta al confirmar.
 */

export const CART_STORAGE_KEY = "strong-gym-cart-v1";

/** Cantidad máxima permitida por ítem (la RPC `embudo_crear_orden` valida 1..10). */
export const CART_MAX_QTY = 10;
export const CART_MIN_QTY = 1;

/** Un producto que puede ir en el carrito. */
export interface CartItem {
  /** id UUID del producto (string para el navegador). */
  product_id: string;
  name: string;
  /** Precio unitario en NIO (referencial; el servidor valida el real). */
  price: number;
  /** Categoría, para mostrar. */
  category?: string;
  /** Datos de imagen (data URL o ruta), si hay. */
  image?: string;
  /** Cantidad pedida. */
  qty: number;
}

/** Tipo del carrito completo. */
export type Cart = CartItem[];

const isBrowser = typeof window !== "undefined";

/** Lee el carrito de localStorage. Siempre devuelve un array (posiblemente vacío). */
export function readCart(): Cart {
  if (!isBrowser) return [];
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        if (!item || typeof item.product_id !== "string") return null;
        const qty = Math.floor(Number(item.qty) || 0);
        if (qty < CART_MIN_QTY || qty > CART_MAX_QTY) return null;
        const price = Number(item.price);
        if (!Number.isFinite(price) || price < 0) return null;
        return {
          product_id: item.product_id,
          name: String(item.name ?? ""),
          price,
          category: typeof item.category === "string" ? item.category : undefined,
          image: typeof item.image === "string" ? item.image : undefined,
          qty,
        } as CartItem;
      })
      .filter((item): item is CartItem => item !== null);
  } catch {
    // localStorage dañado/no disponible: no romper, vaciar.
    return [];
  }
}

/** Escribe el carrito en localStorage. */
export function writeCart(cart: Cart): void {
  if (!isBrowser) return;
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch {
    // Capacidad agotada o bloqueado: no lanzar.
  }
}

/** Agrega un producto al carrito (sin duplicar; acumula cantidad). */
export function addToCart(cart: Cart, product: Omit<CartItem, "qty">, qty = 1): Cart {
  const next = [...cart];
  const idx = next.findIndex((item) => item.product_id === product.product_id);
  if (idx >= 0) {
    const newQty = Math.min(CART_MAX_QTY, next[idx].qty + qty);
    next[idx] = { ...next[idx], qty: newQty };
  } else {
    next.push({ ...product, qty: Math.min(CART_MAX_QTY, Math.max(CART_MIN_QTY, qty)) });
  }
  return next;
}

/** Ajusta la cantidad de un ítem (validada). Elimina si queda fuera de rango. */
export function setQty(cart: Cart, productId: string, qty: number): Cart {
  const next = [...cart];
  const idx = next.findIndex((item) => item.product_id === productId);
  if (idx < 0) return next;
  if (qty < CART_MIN_QTY || qty > CART_MAX_QTY) {
    next.splice(idx, 1);
    return next;
  }
  next[idx] = { ...next[idx], qty };
  return next;
}

/** Aumenta en 1 (sin exceder el máximo). */
export function incQty(cart: Cart, productId: string): Cart {
  return setQty(cart, productId, (cart.find((i) => i.product_id === productId)?.qty ?? 0) + 1);
}

/** Disminuye en 1 (elimina si llega a 0). */
export function decQty(cart: Cart, productId: string): Cart {
  const current = cart.find((i) => i.product_id === productId)?.qty ?? 0;
  return setQty(cart, productId, current - 1);
}

/** Elimina un ítem. */
export function removeFromCart(cart: Cart, productId: string): Cart {
  return cart.filter((item) => item.product_id !== productId);
}

/** Vacía el carrito. */
export function clearCart(): Cart {
  return [];
}

/** Cantidad total de artículos en el carrito (para el contador del encabezado). */
export function cartCount(cart: Cart): number {
  return cart.reduce((sum, item) => sum + item.qty, 0);
}

/** Subtotal referencial (sólo para mostrar; el servidor recalcula). */
export function cartSubtotal(cart: Cart): number {
  return cart.reduce((sum, item) => sum + item.price * item.qty, 0);
}

/** ¿El carrito está vacío? */
export function isEmptyCart(cart: Cart): boolean {
  return cart.length === 0;
}
