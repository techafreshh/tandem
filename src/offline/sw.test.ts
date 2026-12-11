import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

// Repo root is two levels above src/offline/.
const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

function readRepoFile(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

const ORIGIN = "https://tandem.test/";
const ORIGIN_NO_SLASH = "https://tandem.test";
const INDEX_URL = new URL("./index.html", ORIGIN).href;

interface FakeResponse {
  ok: boolean;
  status: number;
  marker: string;
  clone: () => FakeResponse;
}

function makeResponse(status: number, marker: string): FakeResponse {
  const response: FakeResponse = {
    ok: status >= 200 && status < 300,
    status,
    marker,
    clone: () => makeResponse(status, marker),
  };
  return response;
}

interface WorkerHarness {
  store: Map<string, FakeResponse>;
  seededShell: FakeResponse;
  put: ReturnType<typeof vi.fn>;
  dispatchNavigate: () => Promise<unknown>;
}

function createWorker(fetchImpl: () => Promise<FakeResponse>): WorkerHarness {
  const seededShell = makeResponse(200, "seeded-good-shell");
  const store = new Map<string, FakeResponse>([[INDEX_URL, seededShell]]);

  const keyOf = (key: unknown): string =>
    typeof key === "string" ? key : (key as { url: string }).url;

  const put = vi.fn(async (key: unknown, response: FakeResponse) => {
    store.set(keyOf(key), response);
  });
  const match = vi.fn(async (key: unknown) => store.get(keyOf(key)));
  const fakeCache = { put, match };

  const listeners: Record<string, (event: unknown) => void> = {};
  const fakeSelf = {
    location: { href: ORIGIN, origin: ORIGIN_NO_SLASH },
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      listeners[type] = handler;
    },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };

  const caches = {
    open: async () => fakeCache,
    keys: async () => [],
    delete: async () => true,
  };

  const sandbox = {
    self: fakeSelf,
    caches,
    fetch: fetchImpl,
    URL,
  };

  runInNewContext(readRepoFile("public/sw.js"), sandbox, {
    filename: "public/sw.js",
  });

  const fetchListener = listeners["fetch"];
  if (!fetchListener) throw new Error("sw.js registered no fetch listener");

  const dispatchNavigate = async (): Promise<unknown> => {
    const request = {
      method: "GET",
      url: "https://tandem.test/missing-page",
      mode: "navigate",
    };
    let captured: Promise<unknown> | undefined;
    const event = {
      request,
      respondWith: (promise: Promise<unknown>) => {
        captured = promise;
      },
    };
    fetchListener(event);
    if (!captured) throw new Error("fetch listener did not call respondWith");
    return captured;
  };

  return { store, seededShell, put, dispatchNavigate };
}

describe("service worker navigate handler (issue #68)", () => {
  it.each([404, 500])(
    "does not cache a %i navigation response as the shell, but still serves it",
    async (status) => {
      const errorResponse = makeResponse(status, `host-error-${status}`);
      const { store, seededShell, put, dispatchNavigate } = createWorker(
        async () => errorResponse,
      );

      const result = await dispatchNavigate();

      expect(result).toBe(errorResponse);
      expect(put).not.toHaveBeenCalled();
      expect(store.get(INDEX_URL)).toBe(seededShell);
    },
  );

  it("caches a 200 navigation response as the shell", async () => {
    const freshResponse = makeResponse(200, "fresh-shell");
    const { store, put, dispatchNavigate } = createWorker(
      async () => freshResponse,
    );

    const result = await dispatchNavigate();

    expect(result).toBe(freshResponse);
    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith(
      INDEX_URL,
      expect.objectContaining({ ok: true, status: 200, marker: "fresh-shell" }),
    );
    const cached = store.get(INDEX_URL);
    expect(cached).toEqual(
      expect.objectContaining({ ok: true, status: 200, marker: "fresh-shell" }),
    );
    expect(cached).not.toBe(freshResponse);
  });

  it("falls back to the cached shell when the network fails", async () => {
    const { seededShell, put, dispatchNavigate } = createWorker(async () => {
      throw new Error("network down");
    });

    const result = await dispatchNavigate();

    expect(result).toBe(seededShell);
    expect(put).not.toHaveBeenCalled();
  });

  it("bumps CACHE_VERSION to tandem-shell-v2", () => {
    expect(readRepoFile("public/sw.js")).toContain('"tandem-shell-v2"');
  });
});
