import { DraftError } from "../ai/draftError.js";
import type { Alerter } from "./alerter.js";
import { FAILING_DAYS_TO_ALERT, trackSources, type Health, type SourceFailure } from "./health.js";

// Alert copy is in Spanish, like the newsletter.

/** Matches the attempts the scheduled task is allowed to make with a wrong draft. */
const MAX_DRAFT_ATTEMPTS = 3;
const MAX_ERROR_CHARS = 1000;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR_CHARS);

export type Phase = "prepare" | "send";

const FAILURE_COPY: Record<Phase, { subject: string; body: string }> = {
  prepare: {
    subject: "IA Diaria: fallo al preparar la edición",
    body: "La edición de hoy no se ha enviado: ha fallado la recogida de noticias.",
  },
  send: {
    subject: "IA Diaria: fallo en el envío",
    body:
      "Ha fallado el envío de la edición de hoy. Es posible que algunos destinatarios ya la hayan recibido: " +
      "compruébalo en la carpeta Enviados antes de repetir el envío.",
  },
};

interface Deps {
  health: Health;
  alert: Alerter;
}

/** Tells the owner that a run failed, unless it is a draft error the agent can still fix. */
export async function reportRunFailure(
  { phase, error, runId, health, alert }: Deps & { phase: Phase; error: unknown; runId?: string },
): Promise<void> {
  if (error instanceof DraftError && runId) {
    const count = health.draftErrors?.run === runId ? health.draftErrors.count + 1 : 1;
    health.draftErrors = { run: runId, count };
    if (count < MAX_DRAFT_ATTEMPTS) return;
  }
  const { subject, body } = FAILURE_COPY[phase];
  const delivered = await alert({ subject, body: `${body}\n\nError:\n${errorText(error)}` });
  if (delivered && runId) health.reportedRun = runId;
}

/** An earlier day's run still waiting to be sent means that issue never went out (e.g. Claude stopped halfway). */
export async function reportUnfinishedRun({ runId, now, health, alert }: Deps & { runId: string; now: Date }): Promise<void> {
  const day = runId.slice(0, 10);
  if (day >= now.toISOString().slice(0, 10) || health.reportedRun === runId) return;
  await alert({
    subject: "IA Diaria: una edición quedó sin enviar",
    body: `La edición del ${day} se preparó, pero su envío no llegó a completarse. La de hoy sigue su curso normal.`,
  });
}

/** Tells the owner, once per outage, about the sources that have been failing for several days. */
export async function reportSources(
  { failures, now, health, alert }: Deps & { failures: SourceFailure[]; now: Date },
): Promise<void> {
  const due = trackSources(health, failures, now.toISOString().slice(0, 10));
  if (due.length === 0) return;
  const list = due.map(({ source, error }) => `- ${source}: ${errorText(error)}`).join("\n");
  const delivered = await alert({
    subject: `IA Diaria: ${due.length === 1 ? "una fuente no responde" : `${due.length} fuentes no responden`}`,
    body: `Llevan al menos ${FAILING_DAYS_TO_ALERT} días seguidos fallando. La newsletter se sigue enviando sin ellas.\n\n${list}`,
  });
  if (!delivered) return;
  for (const { source } of due) {
    const entry = health.failing[source];
    if (entry) entry.notified = true;
  }
}
