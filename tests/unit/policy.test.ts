import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { LANGUAGES } from "../../shared/languages.ts";
import { guestPolicy, ownerPolicy } from "../../worker/policy.ts";

const CONVEX = "https://happy-otter-1.eu-west-1.convex.cloud";
const key = (host: string) => `pk_test_${btoa(`${host}$`)}`;
const allowed = (policy: string, directive: string) =>
  policy
    .split("; ")
    .find((line) => line.startsWith(`${directive} `))
    ?.split(" ")
    .slice(1);

// Browsers treat every kind of line ending as the same one.
const read = (file: string) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const hashOf = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
const start = read("web/start.js");
const startHash = hashOf(start);

test("pages may only contain the scripts that they start with", () => {
  const own = allowed(ownerPolicy(CONVEX, undefined), "script-src");
  expect(own).toEqual(["'self'", startHash]);
  expect(allowed(guestPolicy, "script-src")).toEqual([
    "'self'",
    startHash,
    hashOf(read("web/guest/early.js")),
  ]);
});

test("it says the same as the app does when something can't be loaded", () => {
  for (const language of LANGUAGES) {
    const texts = JSON.parse(readFileSync(`messages/${language}.json`, "utf8"));
    expect(start).toContain(texts.failed_body);
    expect(start).toContain(texts.try_again);
  }
});

test("guests load nothing from anyone else", () => {
  expect(guestPolicy).not.toMatch(/https?:|wss?:|unsafe/);
});

test("the organiser app reaches Convex, and nobody else without Clerk", () => {
  const policy = ownerPolicy(CONVEX, undefined);
  expect(allowed(policy, "connect-src")).toEqual([
    "'self'",
    CONVEX,
    CONVEX.replace("https", "wss"),
  ]);
  expect(allowed(policy, "img-src")).toEqual(["'self'", "blob:"]);
  expect(policy).not.toContain("unsafe");
  expect(policy).not.toContain("clerk");
});

test("with Clerk, only the application named by the key may add scripts", () => {
  const policy = ownerPolicy(CONVEX, key("calm-fox-2.clerk.accounts.dev"));
  expect(allowed(policy, "script-src")).toEqual([
    "'self'",
    startHash,
    "https://calm-fox-2.clerk.accounts.dev",
    "https://challenges.cloudflare.com",
    "https://*.protect.clerk.com",
  ]);
  expect(allowed(policy, "connect-src")).toContain("https://calm-fox-2.clerk.accounts.dev");
  expect(allowed(policy, "connect-src")).toContain(CONVEX);
  expect(allowed(policy, "default-src")).toEqual(["'none'"]);
  expect(allowed(policy, "frame-ancestors")).toEqual(["'none'"]);
});

test("a damaged key stops the page instead of loosening its policy", () => {
  expect(() => ownerPolicy(CONVEX, key("evil.example; script-src *"))).toThrow();
});
