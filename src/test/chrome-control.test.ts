import { describe, expect, it } from "vitest";

import { classifyAppSheetAuth, sanitizePageUrl, validateTargetUrl } from "@/server/chrome-control";

describe("Chrome control URL validation", () => {
  it("allows an empty target so Chrome can be opened for manual navigation", () => {
    expect(validateTargetUrl("")).toBe("");
  });

  describe("Playwright page and AppSheet authentication diagnostics", () => {
    it("strips query strings and fragments from the reported page URL", () => {
      expect(
        sanitizePageUrl("https://www.appsheet.com/start/example?private=value#view=detail"),
      ).toBe("https://www.appsheet.com/start/example");
      expect(sanitizePageUrl("about:blank")).toBe("");
    });

    it("distinguishes login evidence from unloaded and unknown pages", () => {
      const target = "https://www.appsheet.com/start/example";
      const noAppSignals = {
        readyState: "complete",
        loginFormVisible: false,
        appSurfaceVisible: false,
        createCustomerActionVisible: false,
        customerFormReady: false,
      };
      expect(
        classifyAppSheetAuth(target, "https://accounts.google.com/signin", {
          ...noAppSignals,
        }),
      ).toBe("login-required");
      expect(
        classifyAppSheetAuth(target, "https://accounts.google.com/", {
          ...noAppSignals,
          loginFormVisible: true,
        }),
      ).toBe("login-required");
      expect(classifyAppSheetAuth(target, target, noAppSignals)).toBe("unknown");
      expect(
        classifyAppSheetAuth(target, target, {
          ...noAppSignals,
          appSurfaceVisible: true,
          customerFormReady: true,
        }),
      ).toBe("authenticated");
      expect(classifyAppSheetAuth(target, "about:blank", noAppSignals)).toBe("target-not-loaded");
      expect(classifyAppSheetAuth("", "about:blank", noAppSignals)).toBe("not-configured");
    });
  });

  it("accepts HTTPS target websites and local HTTP test sites", () => {
    expect(validateTargetUrl("https://www.appsheet.com/start/example")).toBe(
      "https://www.appsheet.com/start/example",
    );
    expect(validateTargetUrl("http://127.0.0.1:8081/test")).toBe("http://127.0.0.1:8081/test");
  });

  it("rejects insecure remote sites and credentials embedded in URLs", () => {
    expect(() => validateTargetUrl("http://example.com")).toThrow("phải sử dụng HTTPS");
    expect(() => validateTargetUrl("https://user:password@example.com")).toThrow(
      "Không đưa thông tin đăng nhập",
    );
    expect(() => validateTargetUrl("file:///tmp/test.html")).toThrow("HTTP hoặc HTTPS");
  });
});
