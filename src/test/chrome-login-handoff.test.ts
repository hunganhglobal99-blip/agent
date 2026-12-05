import { EventEmitter } from "node:events";
import { spawn } from "node:child_process";
import { describe, expect, it, vi } from "vitest";

import { ChromeControl } from "@/server/chrome-control";

vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  const mockedSpawn = vi.fn();
  return { ...actual, spawn: mockedSpawn, default: { ...actual, spawn: mockedSpawn } };
});
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  const methods = {
    access: vi.fn(async () => {}),
    lstat: vi.fn(async (path: string) => {
      if (!path.endsWith("SingletonLock")) return { isDirectory: () => true };
      throw Object.assign(new Error("No singleton lock"), { code: "ENOENT" });
    }),
  };
  return { ...actual, ...methods, default: { ...actual, ...methods } };
});
describe("AppSheet manual login and passive verification", () => {
  it("keeps login in native Chrome and reports an unverified connection", async () => {
    const chrome = Object.assign(new EventEmitter(), { unref: vi.fn() });
    const targetUrl = "https://www.appsheet.com/start/example";
    const control = new ChromeControl();
    vi.mocked(spawn).mockImplementation(() => {
      queueMicrotask(() => chrome.emit("spawn"));
      return chrome as unknown as ReturnType<typeof spawn>;
    });

    const opened = await control.openManualLogin({ targetUrl });
    expect(opened.status.manualChromeRunning).toBe(true);
    expect(spawn).toHaveBeenCalledWith(
      expect.any(String),
      [`--user-data-dir=${control.profilePath}`, "--new-window", targetUrl],
      expect.objectContaining({ detached: true }),
    );
    const checked = await control.check();
    expect(checked.message).toContain("UNKNOWN");
    expect(checked.status).toMatchObject({
      connected: false,
      targetLoaded: false,
      appSheetAuthState: "unknown",
      automationReady: false,
      manualChromeRunning: true,
    });
    expect(spawn).toHaveBeenCalledOnce();

    const retry = Object.assign(new EventEmitter(), { unref: vi.fn() });
    vi.mocked(spawn).mockImplementationOnce(() => {
      queueMicrotask(() => retry.emit("spawn"));
      return retry as unknown as ReturnType<typeof spawn>;
    });
    await control.openManualLogin({ targetUrl });
    retry.emit("exit", 0);
    expect((await control.check()).status.manualChromeRunning).toBe(true);

    chrome.emit("exit", 0);
    expect((await control.check()).status.manualChromeRunning).toBe(false);
    expect(spawn).toHaveBeenCalledTimes(2);
  });
});
