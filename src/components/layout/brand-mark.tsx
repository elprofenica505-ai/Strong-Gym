import { cn } from "@/lib/utils";

/** Emblema STRONG FITNESS GYM basado en la imagen de marca aprobada. */
export function BrandMark({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- asset de marca estático, compartido con PWA y SW.
    <img
      src="/brand/strong-gym-logo.jpg"
      alt=""
      width={512}
      height={512}
      decoding="async"
      className={cn("size-9 object-contain sm:size-10", className)}
      aria-hidden="true"
    />
  );
}
