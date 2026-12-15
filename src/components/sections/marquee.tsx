import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import type { PublicDisciplineVisibility } from "@/lib/public-disciplines";

/** Un segmento (dos copias para el bucle infinito) de una fila. */
function Track({
  items,
  outlined,
}: {
  items: string[];
  outlined?: boolean;
}) {
  const Item = ({ label }: { label: string }) => (
    <span className="flex items-center">
      <span
        className={
          outlined
            ? "px-6 text-transparent [-webkit-text-stroke:1.3px_#fff] sm:px-8 sm:text-[1.75rem]"
            : "display-xl px-6 text-onbrand sm:px-8 sm:text-[1.75rem]"
        }
        style={{ fontSize: "1.25rem" }}
      >
        {label}
      </span>
      <span
        className={`size-1.5 shrink-0 rotate-45 ${
          outlined ? "bg-brand-300" : "bg-onbrand/60"
        }`}
        aria-hidden="true"
      />
    </span>
  );

  return (
    <>
      <div className="flex shrink-0 items-center">
        {items.map((item) => (
          <Item key={item} label={item} />
        ))}
      </div>
      <div className="flex shrink-0 items-center" aria-hidden="true">
        {items.map((item) => (
          <Item key={`d-${item}`} label={item} />
        ))}
      </div>
    </>
  );
}

/**
 * Cinta de disciplinas — diseño cinematográfico (referencia Claude).
 * Dos filas en sentido contrario: la superior rellena sobre rojo y la
 * inferior en contorno sobre negro, todo girado -2.2° para dar ritmo.
 * Decorativa: se oculta a lectores de pantalla porque el listado real
 * está en la sección de clases.
 */
export function Marquee({
  locale,
  showBoxing = true,
  showZumba = true,
}: { locale: Locale } & Partial<PublicDisciplineVisibility>) {
  const dict = getDictionary(locale);
  // Orden fijo del diccionario: Boxeo va tercero; Zumba y bailoterapia después.
  const items = dict.marquee.filter((_, index) => {
    if (index === 2) return showBoxing;
    if (index === 3 || index === 4) return showZumba;
    return true;
  });

  return (
    <div
      className="relative overflow-hidden bg-night"
      aria-hidden="true"
      style={{ transform: "rotate(-2.2deg)" }}
    >
      {/* Fila 1: rellena sobre rojo */}
      <div className="bg-brand py-5">
        <div className="flex w-max animate-marquee">
          <Track items={items} />
        </div>
      </div>

      {/* Fila 2: contorno sobre negro, sentido contrario */}
      <div className="border-y border-white/12 bg-night py-5">
        <div className="flex w-max animate-marquee-slow [animation-direction:reverse]">
          <Track items={items} outlined />
        </div>
      </div>
    </div>
  );
}
