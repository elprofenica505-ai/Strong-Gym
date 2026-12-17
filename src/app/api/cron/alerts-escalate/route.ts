import { runAlertsEscalation } from "@/lib/alerts/escalate";

export const dynamic = "force-dynamic";

/** Compatible con Supabase `pg_cron` + `pg_net` y con `cron-job.org`. */
export async function POST(request: Request) {
  return runAlertsEscalation(request);
}

export async function GET(request: Request) {
  return runAlertsEscalation(request);
}
