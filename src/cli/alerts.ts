import { createAlerter, type Alerter } from "../alerts/alerter.js";
import { loadHealth, saveHealth, type Health } from "../alerts/health.js";
import { HEALTH_PATH } from "../config.js";
import { resolveSenderConfig } from "../delivery/senderFromEnv.js";
import { createGmailSender } from "../delivery/smtpSender.js";
import { log } from "./env.js";

/** The scheduled task gives each command about two minutes: a dead mail server must not use them up. */
const ALERT_TIMEOUT_MS = 10_000;

/** Alerts go to the Gmail account that sends the newsletter, never to the recipients. */
function alerterFromEnv(): Alerter {
  const config = resolveSenderConfig(process.env);
  if (config.provider !== "gmail") {
    return async () => {
      log("Alert not sent: alerts need Gmail (GMAIL_USER)");
      return false;
    };
  }
  return createAlerter({ sender: createGmailSender({ ...config, timeoutMs: ALERT_TIMEOUT_MS }), to: config.user, log });
}

/** Runs a check with the saved health and stores the result. Alerts are a side channel: they never break a run. */
export async function withAlerts(check: (deps: { health: Health; alert: Alerter }) => Promise<void>): Promise<void> {
  try {
    const health = await loadHealth(HEALTH_PATH);
    await check({ health, alert: alerterFromEnv() });
    await saveHealth(HEALTH_PATH, health);
  } catch (error) {
    log(`Alerts unavailable: ${error instanceof Error ? error.message : String(error)}`);
  }
}
