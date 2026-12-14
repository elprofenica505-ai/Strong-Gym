"use client";

import { useMemo, useState } from "react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { cn } from "@/lib/utils";
import type { ShowcaseProduct } from "./product-showcase";
import { Vitrine3D } from "./store-vitrine-3d";

export type StorefrontCategory = "suplementos" | "bebidas" | "equipamiento" | "ropa-deportiva";

export interface StorefrontProduct extends ShowcaseProduct {
  onlineCategory: StorefrontCategory;
}

const CATEGORY_KEYS: StorefrontCategory[] = [
  "suplementos",
  "bebidas",
  "equipamiento",
  "ropa-deportiva",
];

export function StorefrontCarousel({ products }: { products: StorefrontProduct[] }) {
  const { dict } = useDictionary();
  const [selected, setSelected] = useState<StorefrontCategory>("suplementos");
  const labels = dict.tienda.categorias as Record<StorefrontCategory, string>;
  const visibleProducts = useMemo(
    () => products.filter((product) => product.onlineCategory === selected),
    [products, selected],
  );
  const countByCategory = useMemo(
    () => Object.fromEntries(
      CATEGORY_KEYS.map((category) => [
        category,
        products.filter((product) => product.onlineCategory === category).length,
      ]),
    ) as Record<StorefrontCategory, number>,
    [products],
  );

  return (
    <div className="space-y-7">
      <div
        className="flex flex-wrap justify-center gap-2"
        role="tablist"
        aria-label={dict.tienda.categoria}
      >
        {CATEGORY_KEYS.map((category) => {
          const active = selected === category;
          return (
            <button
              key={category}
              id={`store-tab-${category}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls="store-category-panel"
              onClick={() => setSelected(category)}
              className={cn(
                "rounded-full border px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                active
                  ? "border-brand bg-brand text-onbrand"
                  : "border-line bg-card text-ink hover:border-brand",
              )}
            >
              {labels[category]}
              <span className="ml-2 text-xs opacity-75">{countByCategory[category]}</span>
            </button>
          );
        })}
      </div>

      <div id="store-category-panel" role="tabpanel" aria-labelledby={`store-tab-${selected}`}>
        {visibleProducts.length > 0 ? (
          <Vitrine3D key={selected} products={visibleProducts} mode="cart" />
        ) : (
          <div className="mx-auto max-w-xl rounded-2xl border border-line bg-card/70 px-6 py-10 text-center">
            <p className="font-semibold text-ink">{labels[selected]}</p>
            <p className="mt-2 text-sm text-fog">{dict.tienda.sinProductosCategoria}</p>
          </div>
        )}
      </div>
    </div>
  );
}
