import Link from "next/link";
import { ArrowRight } from "lucide-react";

export interface DirectoryLink {
  id: string;
  label: string;
  href: string;
}

export function ModuleDirectory({
  eyebrow,
  title,
  description,
  locale,
  links,
}: {
  eyebrow: string;
  title: string;
  description: string;
  locale: string;
  links: DirectoryLink[];
}) {
  return (
    <>
      <section className="border-b border-brand/25 bg-cloud py-9 sm:py-12">
        <div className="container-x">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="display-lg mt-2 text-ink">{title}</h1>
          <p className="mt-2 max-w-2xl text-fog">{description}</p>
        </div>
      </section>
      <section className="py-8 sm:py-10">
        <div className="container-x grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {links.map((item) => (
            <Link
              key={item.id}
              href={`/${locale}${item.href}`}
              className="group flex min-h-24 items-center justify-between gap-4 rounded-2xl border border-line bg-card p-5 transition-colors hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <span className="font-semibold text-ink">{item.label}</span>
              <ArrowRight className="size-4 shrink-0 text-brand transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
