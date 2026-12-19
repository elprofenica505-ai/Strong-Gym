import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isLocale } from "@/i18n/config";
import { getCurrentUser } from "@/lib/data/queries";
import { getMyProgress } from "@/lib/data/progress-queries";
import { getMyAgeStatus } from "@/lib/data/age-queries";
import { readData } from "@/lib/data/read-result";
import { getMemberWorkoutHistory, getMyRoutine } from "@/lib/exercises/queries";
import { MemberTrainingCenter } from "@/components/exercises/member-training-center";
import { ExerciseAttribution } from "@/components/exercises/attribution";
import { groupRoutineByDay } from "@/lib/progress/routine-view";
import { BackLink } from "@/components/ui/back-link";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: "Mi entrenamiento", robots: { index: false, follow: false } };
}

export default async function MyRoutinePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) redirect("/es");

  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/ingresar`);

  const [routineResult, progressResult, historyResult, ageResult] = await Promise.all([
    readData(getMyRoutine),
    readData(getMyProgress),
    readData(() => getMemberWorkoutHistory(20)),
    user.role === "member" ? readData(getMyAgeStatus) : Promise.resolve(null),
  ]);

  const routines = [];
  if (progressResult.ok && progressResult.data) {
    const { routine, personalRoutine } = progressResult.data;
    if (routine) {
      routines.push({
        name: routine.name,
        type: "standard" as const,
        days: routine.days,
        startsOn: routine.startsOn,
        groups: groupRoutineByDay(routine.exercises),
      });
    }
    if (personalRoutine) {
      routines.push({
        name: personalRoutine.name,
        type: "personalized" as const,
        days: personalRoutine.days,
        startsOn: personalRoutine.startsOn,
        groups: groupRoutineByDay(personalRoutine.exercises),
      });
    }
  }
  if (routineResult.ok && routineResult.data.items.length) {
    const items = routineResult.data.items;
    routines.push({
      name: locale === "es" ? "Mi lista de ejercicios" : "My exercise list",
      type: "personal" as const,
      days: [],
      startsOn: null,
      groups: [{
        day: locale === "es" ? "Ejercicios guardados" : "Saved exercises",
        focus: null,
        items: items.map((item) => ({
          name: item.nameEs,
          series: item.sets,
          reps: item.reps,
          restSec: item.restSeconds,
        })),
      }],
    });
  }

  const history = historyResult.ok ? historyResult.data : null;
  const canLog = user.role === "member" && ageResult?.ok === true && ageResult.data === "adult";
  const es = locale === "es";

  return (
    <div className="container-x space-y-6 py-6 sm:space-y-8">
      <header className="space-y-2">
        <BackLink href={`/${locale}/mi-cuenta`} hint="Mi cuenta" className="mb-2" />
        <p className="text-xs font-bold tracking-[0.16em] text-brand-300 uppercase">{es ? "ENTRENAMIENTO PERSONAL" : "PERSONAL TRAINING"}</p>
        <h1 className="display-xl text-[1.75rem] sm:text-[2.5rem]">{es ? "Mi entrenamiento" : "My training"}</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-fog sm:text-base">
          {es
            ? "Consultá tu rutina por días, registrá las series, repeticiones y pesos que hiciste, y revisá tu historial. La rutina asignada por tu entrenador se muestra aparte de tu lista personal y no la podés modificar desde aquí."
            : "View your routine by day, log the sets, reps and weights you completed, and review your history. Your trainer-assigned routine is separate from your personal list and cannot be edited here."}
        </p>
      </header>

      {!progressResult.ok ? (
        <div className="rounded-2xl border border-alert/40 bg-card p-4 text-sm text-mist">
          <p className="font-semibold text-alert">{es ? "No pudimos leer tu rutina asignada" : "Could not read your assigned routine"}</p>
          <p className="mt-1">{es ? "No significa que esté vacía; intentá de nuevo en un momento." : "This does not mean it is empty; please try again shortly."}</p>
          <p className="mt-1 text-xs text-fog">{es ? "Código:" : "Code:"} {progressResult.code}</p>
        </div>
      ) : null}
      {!routineResult.ok ? (
        <div className="rounded-2xl border border-alert/40 bg-card p-4 text-sm text-mist">
          <p className="font-semibold text-alert">{es ? "No pudimos leer tu lista personal" : "Could not read your personal list"}</p>
          <p className="mt-1 text-xs text-fog">{es ? "Código:" : "Code:"} {routineResult.code}</p>
        </div>
      ) : null}

      <MemberTrainingCenter
        locale={locale}
        routines={routines}
        history={history}
        historyError={historyResult.ok ? null : historyResult.code}
        canLog={canLog}
      />

      <footer className="border-t border-line pt-4">
        <ExerciseAttribution />
      </footer>
    </div>
  );
}
