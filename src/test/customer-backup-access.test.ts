import type { IncomingMessage, ServerResponse } from "node:http";
import type { ViteDevServer } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CustomerBackupJob } from "@/server/customer-backup";
import { chromeControlPlugin } from "@/server/chrome-vite-plugin";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function setup(password?: string) {
  vi.stubEnv("CUSTOMER_BACKUP_PASSWORD", password);
  const idle = { phase: "idle", collected: 0, issues: 0, message: "" } as const;
  const status = vi.spyOn(CustomerBackupJob.prototype, "status").mockResolvedValue(idle);
  const exportData = vi
    .spyOn(CustomerBackupJob.prototype, "exportData")
    .mockResolvedValue({ customers: [], issues: [], status: idle });
  const use = vi.fn();
  const configure = chromeControlPlugin().configureServer;
  if (typeof configure !== "function") throw new Error("Missing Chrome middleware");
  configure.call(
    {} as ThisParameterType<typeof configure>,
    { middlewares: { use } } as unknown as ViteDevServer,
  );
  const dispatch = use.mock.calls[0]?.[1] as (
    request: IncomingMessage,
    response: ServerResponse,
    next: () => void,
  ) => Promise<void>;

  async function request(url: string, method = "GET", credential?: string) {
    const response = { statusCode: 0, setHeader: vi.fn(), end: vi.fn() };
    const headers = {
      host: "localhost:3000",
      "sec-fetch-site": "same-origin",
      ...(credential === undefined ? {} : { "x-customer-backup-password": credential }),
    };
    await dispatch(
      { url, method, headers } as IncomingMessage,
      response as unknown as ServerResponse,
      vi.fn(),
    );
    return response.statusCode;
  }

  return { request, status, exportData };
}

describe("advanced customer backup access", () => {
  it("requires the configured password for collection and export", async () => {
    const { request, status, exportData } = setup("mật khẩu thử");
    expect(await request("/backup/start", "POST")).toBe(403);
    expect(await request("/backup/data")).toBe(403);
    expect(await request("/backup/status", "GET", "wrong")).toBe(403);
    expect(exportData).not.toHaveBeenCalled();

    const credential = encodeURIComponent("mật khẩu thử");
    expect(await request("/backup/status", "GET", credential)).toBe(200);
    expect(status).toHaveBeenLastCalledWith(false);
    expect(await request("/backup/data", "GET", credential)).toBe(200);
    expect(exportData).toHaveBeenCalledOnce();
  });

  it("keeps advanced tools locked without a configured password", async () => {
    const { request, status } = setup();
    expect(await request("/backup/status", "GET", "guess")).toBe(503);
    expect(await request("/backup/data")).toBe(503);
    expect(await request("/backup/status")).toBe(200);
    expect(status).toHaveBeenLastCalledWith(true);
  });
});
