// Prueba de la lógica del carrito público (localStorage, sin login).
// Verifica agregar/quitar/cantidad, persistencia, límites y subtotal.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// Stub de localStorage antes de importar el módulo (es cliente).
const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
};

// Cada test empieza con un carrito vacío (no comparten estado).
beforeEach(() => store.clear());

const {
  CART_STORAGE_KEY,
  readCart,
  writeCart,
  addToCart,
  setQty,
  incQty,
  decQty,
  removeFromCart,
  clearCart,
  cartCount,
  cartSubtotal,
  isEmptyCart,
} = await import("../src/lib/cart.ts");

const product = {
  product_id: "prod-1",
  name: "Proteína 1 kg",
  price: 1000,
  category: "Suplementos",
};

test("carrito vacío al inicio", () => {
  store.clear();
  assert.deepEqual(readCart(), []);
  assert.equal(isEmptyCart(readCart()), true);
  assert.equal(cartCount(readCart()), 0);
});

test("agregar producto al carrito", () => {
  let cart = readCart();
  cart = addToCart(cart, product, 1);
  writeCart(cart);
  assert.equal(readCart().length, 1);
  assert.equal(readCart()[0].product_id, "prod-1");
  assert.equal(cartCount(readCart()), 1);
});

test("persistencia en localStorage tras recarga", () => {
  let cart = readCart();
  cart = addToCart(cart, product, 2);
  writeCart(cart);
  // Simular recarga: nueva lectura desde localStorage.
  assert.equal(readCart()[0].qty, 2);
  assert.equal(cartCount(readCart()), 2);
});

test("no duplica producto, acumula cantidad", () => {
  let cart = readCart();
  cart = addToCart(cart, product, 1);
  cart = addToCart(cart, product, 2);
  assert.equal(cart.length, 1);
  assert.equal(cart[0].qty, 3);
});

test("acumular hasta el máximo (10) y no pasarlo", () => {
  let cart = readCart();
  cart = addToCart(cart, product, 50);
  assert.equal(cart[0].qty, 10);
});

test("incrementar y disminuir cantidad", () => {
  let cart = [{ ...product, qty: 5 }];
  cart = incQty(cart, "prod-1");
  assert.equal(cart[0].qty, 6);
  cart = decQty(cart, "prod-1");
  assert.equal(cart[0].qty, 5);
});

test("disminuir a 0 elimina el ítem", () => {
  let cart = [{ ...product, qty: 1 }];
  cart = decQty(cart, "prod-1");
  assert.equal(cart.length, 0);
});

test("setQty fuera de rango elimina el ítem", () => {
  let cart = [{ ...product, qty: 3 }];
  cart = setQty(cart, "prod-1", 0);
  assert.equal(cart.length, 0);
  cart = [{ ...product, qty: 3 }];
  cart = setQty(cart, "prod-1", 11);
  assert.equal(cart.length, 0);
});

test("remover un producto", () => {
  let cart = [{ ...product, qty: 2 }];
  cart = removeFromCart(cart, "prod-1");
  assert.equal(cart.length, 0);
});

test("subtotal se calcula correctamente", () => {
  let cart = [
    { ...product, qty: 2 },
    { product_id: "prod-2", name: "Creatina", price: 500, qty: 3 },
  ];
  assert.equal(cartSubtotal(cart), 1000 * 2 + 500 * 3);
});

test("clear vacía el carrito y se persiste", () => {
  let cart = readCart();
  writeCart(cart);
  cart = clearCart();
  writeCart(cart);
  assert.equal(readCart().length, 0);
});

test("carrito dañado en localStorage no rompe", () => {
  store.set(CART_STORAGE_KEY, "{no es json");
  assert.deepEqual(readCart(), []);
});

test("carrito con qty inválida se filtra", () => {
  store.set(CART_STORAGE_KEY, JSON.stringify([{ product_id: "x", name: "n", price: 1, qty: 0 }]));
  assert.equal(readCart().length, 0);
});
