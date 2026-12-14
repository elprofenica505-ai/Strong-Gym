export const ONLINE_STORE_CATEGORIES = [
  "suplementos",
  "bebidas",
  "equipamiento",
  "ropa-deportiva",
] as const;

export type OnlineStoreCategory = (typeof ONLINE_STORE_CATEGORIES)[number];

export const ONLINE_STORE_CATEGORY_LABELS: Record<OnlineStoreCategory, string> = {
  suplementos: "Suplementos",
  bebidas: "Bebidas",
  equipamiento: "Equipamiento",
  "ropa-deportiva": "Ropa deportiva",
};

/** Map legacy inventory categories to one of the public storefront sections. */
export function inferOnlineStoreCategory(category: string): OnlineStoreCategory | "" {
  const normalized = category
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (/suplement|proteina|creatina|nutricion/.test(normalized)) return "suplementos";
  if (/bebida|agua|isoton/.test(normalized)) return "bebidas";
  if (/ropa|vestimenta|camiseta|short/.test(normalized)) return "ropa-deportiva";
  if (/equipo|accesorio|guante|liga|muñequera|munequera|faja|cinturon/.test(normalized)) return "equipamiento";
  return "";
}
