import Link from "next/link";
import { ArrowUpRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { LinkPending } from "@/components/ui/link-pending";

export function PanelActionCard({
  href,
  title,
  description,
  eyebrow,
  Icon,
  emphasis = "default",
}: {
  href: string;
  title: string;
  description: string;
  eyebrow?: string;
  Icon: LucideIcon;
  emphasis?: "primary" | "default";
}) {
  const primary = emphasis === "primary";
  return (
    <Link
      href={href}
      className={cn(
        "group relative flex min-h-48 flex-col overflow-hidden rounded-[1.5rem] border p-5 transition duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2",
        primary
          ? "border-brand/40 bg-gradient-to-br from-brand to-brand-600 text-onbrand shadow-[0_18px_38px_-22px_rgba(190,24,33,0.8)]"
          : "border-line bg-card text-ink shadow-[0_12px_28px_-24px_rgba(0,0,0,0.8)] hover:border-brand/45 hover:shadow-[0_18px_36px_-24px_rgba(0,0,0,0.8)]",
      )}
    >
      <span
        className={cn(
          "grid size-12 place-items-center rounded-2xl transition-transform group-hover:scale-105",
          primary ? "bg-white/15 text-white" : "border border-line bg-paper text-brand-300",
        )}
      >
        <Icon className="size-5" aria-hidden="true" />
      </span>
      {eyebrow ? (
        <span className={cn("mt-4 text-[0.65rem] font-bold tracking-[0.14em] uppercase", primary ? "text-white/75" : "text-fog")}>
          {eyebrow}
        </span>
      ) : null}
      <h2 className="mt-1 text-lg font-bold leading-snug">{title}</h2>
      <p className={cn("mt-1 max-w-prose text-sm leading-relaxed", primary ? "text-white/85" : "text-fog")}>
        {description}
      </p>
      <span className={cn("mt-auto flex items-center gap-1 pt-4 text-sm font-bold", primary ? "text-white" : "text-brand-300")}>
        Abrir
        <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
      </span>
      <LinkPending label={`Abriendo ${title}…`} />
    </Link>
  );
}
