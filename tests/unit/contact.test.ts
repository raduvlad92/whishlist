import { afterEach, expect, test, vi } from "vitest";
import { readContact } from "../../shared/contact.ts";
import { startWorker } from "../fixtures/worker.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const somebody = { name: "Alex", address: "Street 1\nTown", email: "alex@wishlist.test" };

test("nobody can forget a part of the contact that the law asks for", () => {
  expect(readContact(JSON.stringify(somebody))).toEqual(somebody);
  expect(readContact("")).toBeNull();
  expect(readContact(undefined)).toBeNull();
  for (const part of ["name", "address", "email"]) {
    expect(() => readContact(JSON.stringify({ ...somebody, [part]: "" }))).toThrow("needs");
  }
});

test("the page about privacy does not exist before it can say who runs the app", async () => {
  const { send } = startWorker({ answer: () => Response.json({}) });
  vi.stubEnv("VITE_CONTACT", "");
  expect((await send("/privacy")).status).toBe(404);
  vi.stubEnv("VITE_CONTACT", JSON.stringify(somebody));
  expect((await send("/privacy")).status).toBe(200);
});
