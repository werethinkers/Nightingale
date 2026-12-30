import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const ask = (auth?: string) => new Request("http://x/api/maker", { method: "POST", headers: auth ? { authorization: auth } : {} });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("who may use the AI", () => {
  it("only lets in people the sign-in service knows, and asks it once a minute", async () => {
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://auth.test"); const good = `Bearer ${"g".repeat(40)}`;
    const check = vi.fn(async (_u: string, o: { headers: Record<string, string> }) => (o.headers.Authorization === good ? Response.json({ id: "ann" }) : new Response("", { status: 401 }))); vi.stubGlobal("fetch", check);
    const { person } = await import("../src/lib/maker/ai-server");
    expect(await person(ask())).toBeNull(); expect(await person(ask("Bearer short"))).toBeNull(); expect(check).not.toHaveBeenCalled();
    expect(await person(ask(`Bearer ${"b".repeat(40)}`))).toBeNull(); expect(await person(ask(good))).toBe("ann"); expect(await person(ask(good))).toBe("ann"); expect(check).toHaveBeenCalledTimes(2);
    check.mockRejectedValueOnce(new Error("offline")); expect(await person(ask(`Bearer ${"c".repeat(40)}`))).toBeNull();
  });
});
