"use client";

import { useSyncExternalStore } from "react";

export interface StorefrontCartItem {
  sku: string;
  quantity: number;
}

const STORAGE_KEY = "pharmatide:storefront-cart:v1";
const CHANGE_EVENT = "pharmatide:cart-changed";

const MAX_QUANTITY = 99;
const MAX_LINES = 100;

const EMPTY_SNAPSHOT = "[]";

function validSku(sku: unknown): sku is string {
  return (
    typeof sku === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(sku)
  );
}

function parseCart(raw: string): StorefrontCartItem[] {
  try {
    const data: unknown = JSON.parse(raw);

    if (!Array.isArray(data)) {
      return [];
    }

    const items = new Map<string, number>();

    for (const item of data.slice(0, MAX_LINES)) {
      if (
        !item ||
        !validSku(item.sku) ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > MAX_QUANTITY
      ) {
        continue;
      }

      items.set(
        item.sku,
        Math.min(
          MAX_QUANTITY,
          (items.get(item.sku) ?? 0) + item.quantity
        )
      );
    }

    return Array.from(
      items,
      ([sku, quantity]) => ({ sku, quantity })
    );

  } catch {
    return [];
  }
}

function getSnapshot(): string {
  try {
    return (
      window.localStorage.getItem(STORAGE_KEY) ??
      EMPTY_SNAPSHOT
    );
  } catch {
    return EMPTY_SNAPSHOT;
  }
}

function getServerSnapshot(): string {
  return EMPTY_SNAPSHOT;
}

function subscribe(callback: () => void) {
  function onStorage(event: StorageEvent) {
    if (
      event.key === STORAGE_KEY ||
      event.key === null
    ) {
      callback();
    }
  }

  window.addEventListener("storage", onStorage);

  window.addEventListener(
    CHANGE_EVENT,
    callback
  );

  return () => {
    window.removeEventListener(
      "storage",
      onStorage
    );

    window.removeEventListener(
      CHANGE_EVENT,
      callback
    );
  };
}

function writeCart(
  items: StorefrontCartItem[]
): void {
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(items)
  );

  window.dispatchEvent(
    new Event(CHANGE_EVENT)
  );
}

export function addCartItem(
  sku: string,
  quantity = 1
): void {

  if (
    !validSku(sku) ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    quantity > MAX_QUANTITY
  ) {
    throw new Error(
      "Invalid product selection."
    );
  }

  const items = parseCart(getSnapshot());

  const existing = items.find(
    (item) => item.sku === sku
  );

  if (existing) {

    const nextQuantity =
      existing.quantity + quantity;

    if (nextQuantity > MAX_QUANTITY) {
      throw new Error(
        "Maximum quantity reached."
      );
    }

    existing.quantity = nextQuantity;

  } else {

    if (items.length >= MAX_LINES) {
      throw new Error(
        "Your cart has reached its item limit."
      );
    }

    items.push({ sku, quantity });
  }

  writeCart(items);
}

export function updateCartQuantity(
  sku: string,
  quantity: number
): void {

  if (
    !validSku(sku) ||
    !Number.isSafeInteger(quantity) ||
    quantity < 0 ||
    quantity > MAX_QUANTITY
  ) {
    throw new Error(
      "Invalid quantity."
    );
  }

  const items = parseCart(getSnapshot());

  if (quantity === 0) {

    writeCart(
      items.filter(
        (item) => item.sku !== sku
      )
    );

    return;
  }

  writeCart(
    items.map((item) =>
      item.sku === sku
        ? { ...item, quantity }
        : item
    )
  );
}

export function removeCartItem(
  sku: string
): void {
  updateCartQuantity(sku, 0);
}

export function clearStorefrontCart(): void {
  writeCart([]);
}

export function useStorefrontCart() {

  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  const items = parseCart(snapshot);

  const itemCount = items.reduce(
    (total, item) => total + item.quantity,
    0
  );

  return {
    items,
    itemCount,
    addItem: addCartItem,
    updateQuantity: updateCartQuantity,
    removeItem: removeCartItem,
    clearCart: clearStorefrontCart,
  };
}
