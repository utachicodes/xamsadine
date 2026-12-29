import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { timingSafeEqual } from "../../convex/lib/timingSafeEqual";

vi.mock("../../convex/rateLimiter", () => ({
  rateLimiter: { limit: vi.fn(async () => undefined) },
}));

vi.mock("../../convex/lib/timingSafeEqual", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../convex/lib/timingSafeEqual")>();
  return { ...actual, timingSafeEqual: vi.fn(actual.timingSafeEqual) };
});

const { mcpHttpAction } = await import("../../convex/mcp");
const { whatsappHttpAction } = await import("../../convex/whatsapp");

type HttpHandler = (ctx: unknown, req: Request) => Promise<Response>;
const mcpHandler = (mcpHttpAction as unknown as { _handler: HttpHandler })._handler;
const whatsappHandler = (whatsappHttpAction as unknown as { _handler: HttpHandler })._handler;
const comparator = vi.mocked(timingSafeEqual);

const ctx = {
  runAction: vi.fn(async () => []),
  runQuery: vi.fn(async () => []),
  runMutation: vi.fn(async () => undefined),
};

async function expectedTwilioSignature(authToken: string, url: string, params: Record<string, string>): Promise<string> {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

describe("timingSafeEqual", () => {
  it("returns true for equal strings", async () => {
    expect(await timingSafeEqual("Bearer secret-key", "Bearer secret-key")).toBe(true);
  });

  it("returns false for unequal strings of the same length, including single-byte differences", async () => {
    expect(await timingSafeEqual("Bearer secret-key", "Bearer secret-keZ")).toBe(false);
    expect(await timingSafeEqual("abc", "abd")).toBe(false);
    expect(await timingSafeEqual("abc", "ABC")).toBe(false);
  });

  it("returns false for differing lengths and empty strings", async () => {
    expect(await timingSafeEqual("Bearer secret-key", "Bearer secret-key!")).toBe(false);
    expect(await timingSafeEqual("Bearer secret-key", "Bearer ")).toBe(false);
    expect(await timingSafeEqual("", "a")).toBe(false);
    expect(await timingSafeEqual("", "")).toBe(true);
  });

  it("handles unicode and non-ASCII strings without throwing", async () => {
    expect(await timingSafeEqual("clé-sécète-康复-🕊️", "clé-sécète-康复-🕊️")).toBe(true);
    expect(await timingSafeEqual("clé-sécète-康复-🕊️", "clé-sécète-康复-🕉️")).toBe(false);
    expect(await timingSafeEqual("بسم الله", "بسم الله")).toBe(true);
    expect(await timingSafeEqual("بسم الله", "بسم الله!")).toBe(false);
    expect(await timingSafeEqual("é", "e")).toBe(false);
  });

  it("compares the whole input rather than stopping at a matching prefix", async () => {
    const long = "x".repeat(4096) + "a";
    expect(await timingSafeEqual(long, "x".repeat(4096) + "a")).toBe(true);
    expect(await timingSafeEqual(long, "x".repeat(4096) + "b")).toBe(false);
  });
});

describe("MCP bearer auth uses constant-time comparison", () => {
  const previousKey = process.env.MCP_API_KEY;

  beforeEach(() => {
    comparator.mockClear();
    process.env.MCP_API_KEY = "secret-key-123-safe";
  });

  afterEach(() => {
    if (previousKey === undefined) delete process.env.MCP_API_KEY;
    else process.env.MCP_API_KEY = previousKey;
  });

  it("accepts the correct bearer key via the helper", async () => {
    const res = await mcpHandler(ctx, new Request("https://example.convex.site/mcp", {
      method: "POST",
      headers: { authorization: "Bearer secret-key-123-safe" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    }));
    expect(res.status).toBe(200);
    expect(comparator).toHaveBeenCalledWith("Bearer secret-key-123-safe", "Bearer secret-key-123-safe");
  });

  it("rejects wrong, missing, empty and differing-length headers via the helper", async () => {
    const headersCases: Array<string | null> = [
      "Bearer secret-key-123-safZ",
      "Bearer secret-key-123-safe!",
      "Bearer",
      "",
      null,
    ];
    for (const value of headersCases) {
      const req = new Request("https://example.convex.site/mcp", {
        method: "POST",
        headers: value === null ? {} : { authorization: value },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      });
      const res = await mcpHandler(ctx, req);
      expect(res.status).toBe(401);
      expect(comparator).toHaveBeenCalledWith(value ?? "", "Bearer secret-key-123-safe");
    }
  });
});

describe("Twilio signature check uses constant-time comparison", () => {
  const previousToken = process.env.TWILIO_AUTH_TOKEN;

  beforeEach(() => {
    comparator.mockClear();
    process.env.TWILIO_AUTH_TOKEN = "auth-token-é-🕊️";
  });

  afterEach(() => {
    if (previousToken === undefined) delete process.env.TWILIO_AUTH_TOKEN;
    else process.env.TWILIO_AUTH_TOKEN = previousToken;
  });

  function whatsappRequest(signature: string | null, body: Record<string, string> = {}): Request {
    const form = new URLSearchParams({ From: "+221700000000", Body: "Salam", ...body });
    return new Request("https://example.convex.site/whatsapp", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        ...(signature === null ? {} : { "x-twilio-signature": signature }),
      },
      body: form.toString(),
    });
  }

  it("accepts a valid signature via the helper", async () => {
    const params = { From: "+221700000000", Body: "Salam" };
    const signature = await expectedTwilioSignature("auth-token-é-🕊️", "https://example.convex.site/whatsapp", params);
    const res = await whatsappHandler(ctx, whatsappRequest(signature));
    expect(res.status).toBe(200);
    expect(comparator).toHaveBeenCalledWith(signature, signature);
  });

  it("rejects wrong, missing, empty and differing-length signatures via the helper", async () => {
    const params = { From: "+221700000000", Body: "Salam" };
    const valid = await expectedTwilioSignature("auth-token-é-🕊️", "https://example.convex.site/whatsapp", params);
    const cases: Array<string | null> = [
      valid.slice(0, -1) + (valid.endsWith("A") ? "B" : "A"),
      valid + "=",
      "",
      null,
      "é".repeat(28),
    ];
    for (const value of cases) {
      const res = await whatsappHandler(ctx, whatsappRequest(value));
      expect(res.status).toBe(403);
      expect(comparator).toHaveBeenCalled();
    }
  });
});
