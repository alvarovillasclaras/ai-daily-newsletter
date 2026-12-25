import { describe, expect, it } from "vitest";
import { emptyHealth } from "../../src/alerts/health.js";
import { createAlerter } from "../../src/alerts/alerter.js";
import { reportRunFailure, reportSources, reportUnfinishedRun } from "../../src/alerts/monitor.js";
import { DraftError } from "../../src/ai/draftError.js";
import type { OutgoingEmail } from "../../src/delivery/sender.js";

const RUN = "2026-12-25T06:00:00.000Z";

function setup(options: { broken?: boolean } = {}) {
  const sent: OutgoingEmail[] = [];
  const logs: string[] = [];
  const alert = createAlerter({
    sender: { send: async (email) => { if (options.broken) throw new Error("smtp down"); sent.push(email); } },
    to: "owner@x.com",
    log: (message) => logs.push(message),
  });
  return { sent, logs, alert, health: emptyHealth() };
}

describe("createAlerter", () => {
  it("emails only the owner and escapes the error text", async () => {
    const { alert, sent } = setup();
    expect(await alert({ subject: "S", body: "a <b> & c" })).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toEqual(["owner@x.com"]);
    expect(sent[0]?.text).toBe("a <b> & c");
    expect(sent[0]?.html).toContain("a &lt;b&gt; &amp; c");
  });

  it("never throws when the alert itself cannot be sent", async () => {
    const { alert, logs } = setup({ broken: true });
    expect(await alert({ subject: "S", body: "b" })).toBe(false);
    expect(logs.join()).toContain("smtp down");
  });
});

describe("reportRunFailure", () => {
  it("alerts with the exact error", async () => {
    const { alert, sent, health } = setup();
    await reportRunFailure({ phase: "send", error: new Error("Invalid login"), runId: RUN, health, alert });
    expect(sent[0]?.subject).toMatch(/fallo/i);
    expect(sent[0]?.text).toContain("Invalid login");
    expect(health.reportedRun).toBe(RUN);
  });

  it("waits for the third attempt on draft errors, because Claude fixes the draft and retries", async () => {
    const { alert, sent, health } = setup();
    const fail = () => reportRunFailure({ phase: "send", error: new DraftError("bad id"), runId: RUN, health, alert });
    await fail();
    await fail();
    expect(sent).toHaveLength(0);
    await fail();
    expect(sent).toHaveLength(1);
  });

  it("counts draft errors per run", async () => {
    const { alert, sent, health } = setup();
    for (const runId of ["a", "a", "b", "b"]) {
      await reportRunFailure({ phase: "send", error: new DraftError("bad"), runId, health, alert });
    }
    expect(sent).toHaveLength(0);
  });
});

describe("reportUnfinishedRun", () => {
  const now = new Date("2026-12-26T06:00:00Z");

  it("alerts when the issue of an earlier day was prepared but never sent", async () => {
    const { alert, sent, health } = setup();
    await reportUnfinishedRun({ runId: RUN, now, health, alert });
    expect(sent[0]?.text).toContain("2026-12-25");
  });

  it("stays quiet when that failure was already reported or the run is from today", async () => {
    const { alert, sent, health } = setup();
    await reportUnfinishedRun({ runId: "2026-12-26T05:00:00.000Z", now, health, alert });
    health.reportedRun = RUN;
    await reportUnfinishedRun({ runId: RUN, now, health, alert });
    expect(sent).toHaveLength(0);
  });

  it("still alerts the next day when the first alert could not be delivered", async () => {
    const broken = setup({ broken: true });
    await reportRunFailure({ phase: "send", error: new Error("x"), runId: RUN, health: broken.health, alert: broken.alert });
    const { alert, sent } = setup();
    await reportUnfinishedRun({ runId: RUN, now, health: broken.health, alert });
    expect(sent).toHaveLength(1);
  });
});

describe("reportSources", () => {
  const failures = [{ source: "Wired", error: "HTTP 500" }, { source: "Xataka", error: "timeout" }];
  const day = (n: number) => new Date(`2026-12-0${n}T06:00:00Z`);

  it("sends one email naming every source that reached three days, once", async () => {
    const { alert, sent, health } = setup();
    for (const n of [1, 2, 3, 4]) await reportSources({ failures, now: day(n), health, alert });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).toContain("Wired: HTTP 500");
    expect(sent[0]?.text).toContain("Xataka: timeout");
  });
});
