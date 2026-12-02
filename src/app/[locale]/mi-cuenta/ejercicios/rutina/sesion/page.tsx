import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isLocale } from "@/i18n/config";
import { getCurrentUser } from "@/lib/data/queries";
import { readData } from "@/lib/data/read-result";
import { getMyRoutine } from "@/lib/exercises/queries";
import { getWorkoutSessionState } from "@/lib/exercises/session";
import { SessionRunner } from "@/components/exercises/session-runner";
import { ExerciseAttribution } from "@/components/exercises/attribution";
import { BackLink } from "@/components/ui/back-link";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: "Sesión guiada", robots: { index: false, follow: false } };
}

/**
 * Sesión guiada (EX-09): la rutina del socio convertida en entrenamiento.
 *
 * El servidor lee la rutina y el estado de la sesión (abierta + historial) y
 * le pasa todo al runner de cliente, que maneja registrar series, descansar y
 * terminar. Si la lectura falla se muestra el aviso con su código: nunca una
 * pantalla vacía que parezca «no hay sesión».
 */
export default async function GuidedSessionPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) redirect("/es");

  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/ingresar`);

  const result = await readData(() =>
    Promise.all([getMyRoutine(), getWorkoutSessionState()]),
  );

  return (
    <div className="container-x space-y-6 py-6">
      <header className="space-y-2">
        <BackLink
          href={`/${locale}/mi-cuenta/ejercicios/rutina`}
          hint="Mi rutina"
          className="mb-2"
        />
        <h1 className="display-xl text-[1.75rem] sm:text-[2.25rem]">Sesión guiada</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-fog">
          Tu rutina, pero en modo entrenamiento: registrá cada serie con sus
          repeticiones y peso, dejá que el reloj cuente el descanso y al terminar
          quedan el resumen y el historial. Es tu lista personal, sin
          intervención de entrenador.
        </p>
      </header>

      {!result.ok ? (
        <div className="rounded-2xl border border-alert/40 bg-card p-5">
          <p className="font-semibold text-alert">No pudimos leer tu sesión</p>
          <p className="mt-1 text-sm text-fog">
            No es que no haya sesión: es que la lectura falló. Volvé a intentarlo en un momento.
          </p>
          <p className="mt-2 text-xs text-fog">Código: {result.code}</p>
        </div>
      ) : (
        <SessionRunner
          items={result.data[0].items}
          locale={locale}
          initialState={result.data[1]}
          canSave={result.data[0].canSave}
        />
      )}

      <footer className="border-t border-line pt-4">
        <ExerciseAttribution />
      </footer>
    </div>
  );
}
