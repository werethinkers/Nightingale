import { expect, it } from "vitest";
import { safeAuthPath } from "../src/lib/auth-redirect";

it.each([null, "", "https://elsewhere.test", "//elsewhere.test", "/\\elsewhere.test", "/\t/elsewhere.test", "/.//elsewhere.test", "javascript:alert(1)"])("rejects unsafe callback %s", value => {
  expect(safeAuthPath(value)).toBe("/projects");
});
it.each(["/studio", "/studio?project=123", "/login/reset", "/materials#samples"])("preserves local callback %s", value => {
  expect(safeAuthPath(value)).toBe(value);
});
