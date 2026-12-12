import { describe, expect, it } from "vitest";
import { describeRecipients, parseRecipientsFile, resolveRecipients } from "../../src/delivery/recipients.js";

describe("describeRecipients", () => {
  it("says how many recipients there are and where they came from, without listing addresses", () => {
    expect(describeRecipients({ recipients: ["a@x.com", "b@x.com", "c@x.com"], source: "file" })).toBe(
      "Recipients: 3 from recipients.txt",
    );
    expect(describeRecipients({ recipients: ["a@x.com"], source: "env" })).toBe(
      "Recipients: 1 from NEWSLETTER_RECIPIENTS (no recipients.txt found)",
    );
  });
});

describe("parseRecipientsFile", () => {
  it("reads one address per line, ignoring blank lines, comments and surrounding spaces", () => {
    const text = "# IA Diaria recipients\nana@example.com\n\n  luis@example.com  \n# paused: old@example.com\n";
    expect(parseRecipientsFile(text)).toEqual(["ana@example.com", "luis@example.com"]);
  });

  it("drops duplicates regardless of case", () => {
    expect(parseRecipientsFile("Ana@Example.com\nana@example.com\n")).toEqual(["Ana@Example.com"]);
  });

  it("rejects an invalid line and says which one", () => {
    expect(() => parseRecipientsFile("ana@example.com\nnot-an-email\n")).toThrow(/line 2.*not-an-email/);
  });

  it("rejects a file without any address", () => {
    expect(() => parseRecipientsFile("# nobody yet\n\n")).toThrow(/no addresses/i);
  });
});

describe("resolveRecipients", () => {
  it("uses the recipients file when it exists, even if the env variable is set", () => {
    expect(resolveRecipients({ fileText: "file@example.com\n", env: { NEWSLETTER_RECIPIENTS: "env@example.com" } })).toEqual({
      recipients: ["file@example.com"],
      source: "file",
    });
  });

  it("falls back to NEWSLETTER_RECIPIENTS so deploying before creating the file keeps working", () => {
    expect(resolveRecipients({ fileText: undefined, env: { NEWSLETTER_RECIPIENTS: "a@example.com, b@example.com" } })).toEqual({
      recipients: ["a@example.com", "b@example.com"],
      source: "env",
    });
  });

  it("validates the env variable the same way", () => {
    expect(() => resolveRecipients({ fileText: undefined, env: { NEWSLETTER_RECIPIENTS: "a@example.com,oops" } })).toThrow(/oops/);
  });

  it("explains how to configure recipients when there are none", () => {
    expect(() => resolveRecipients({ fileText: undefined, env: {} })).toThrow(/recipients\.txt.*NEWSLETTER_RECIPIENTS/);
  });
});
