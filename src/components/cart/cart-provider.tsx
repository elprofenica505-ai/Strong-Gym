"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  addToCart as addToCartStore,
  cartCount,
  cartSubtotal,
  clearCart as clearCartStore,
  decQty,
  incQty,
  readCart,
  removeFromCart,
  setQty,
  writeCart,
  type Cart,
  type CartItem,
} from "@/lib/cart";

interface CartContextValue {
  cart: Cart;
  /** Cantidad total de artículos (contador del encabezado). */
  count: number;
  /** Subtotal referencial (el servidor valida el real). */
  subtotal: number;
  add: (product: Omit<CartItem, "qty">, qty?: number) => void;
  setQuantity: (productId: string, qty: number) => void;
  increment: (productId: string) => void;
  decrement: (productId: string) => void;
  remove: (productId: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

/**
 * Proveedor del carrito público. Persiste en localStorage sin login.
 * El carrito se carga una sola vez en el initializer de `useState` para
 * evitar un flash de "vacio" al recargar.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<Cart>(() => readCart());

  // Persistencia: cada cambio se guarda en localStorage.
  const persist = useCallback((next: Cart) => {
    writeCart(next);
    setCart(next);
  }, []);

  const add = useCallback(
    (product: Omit<CartItem, "qty">, qty = 1) => {
      persist(addToCartStore(cart, product, qty));
    },
    [cart, persist],
  );

  const setQuantity = useCallback(
    (productId: string, qty: number) => {
      persist(setQty(cart, productId, qty));
    },
    [cart, persist],
  );

  const increment = useCallback(
    (productId: string) => {
      persist(incQty(cart, productId));
    },
    [cart, persist],
  );

  const decrement = useCallback(
    (productId: string) => {
      persist(decQty(cart, productId));
    },
    [cart, persist],
  );

  const remove = useCallback(
    (productId: string) => {
      persist(removeFromCart(cart, productId));
    },
    [cart, persist],
  );

  const clear = useCallback(() => {
    persist(clearCartStore());
  }, [persist]);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      count: cartCount(cart),
      subtotal: cartSubtotal(cart),
      add,
      setQuantity,
      increment,
      decrement,
      remove,
      clear,
    }),
    [cart, add, setQuantity, increment, decrement, remove, clear],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

/** Accede al contexto del carrito. */
export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart debe usarse dentro de <CartProvider>");
  }
  return ctx;
}
