import { isIP } from "node:net";
import { Buffer } from "node:buffer";
import type { IncomingMessage, ServerResponse } from "node:http";

import type { Plugin } from "vite";

import { ChromeControl } from "./chrome-control";
import { AutomationEngine } from "./automation-engine";
import { CustomerBackupJob } from "./customer-backup";
import type { ChromeDropdownInspection, ChromeLaunchOptions } from "../types/chrome";
import type { AppSettings, CustomerRecord, CustomerStatus } from "../types/customer";

type Request = IncomingMessage;
type Response = ServerResponse;
type Next = (error?: Error) => void;

const BODY_LIMIT = 10 * 1024 * 1024;

const CUSTOMER_STATUSES: CustomerStatus[] = [
  "PENDING",
  "PROCESSING",
  "SUCCESS",
  "DUPLICATE",
  "FAILED",
  "SKIPPED",
  "UNKNOWN",
];

function isLoopbackHost(host: string | undefined): boolean {
  if (!host) return false;
  try {
    const hostname = new URL(`http://${host}`).hostname;
    return (
      hostname === "localhost" ||
      (isIP(hostname) === 4 && hostname.startsWith("127.")) ||
      hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

function isSameOriginLoopback(request: Request): boolean {
  if (!isLoopbackHost(request.headers.host)) return false;
  const origin = request.headers.origin;
  if (!origin) return request.headers["sec-fetch-site"] === "same-origin";
  try {
    const parsedOrigin = new URL(origin);
    return (
      parsedOrigin.host === request.headers.host &&
      (parsedOrigin.protocol === "http:" || parsedOrigin.protocol === "https:") &&
      isLoopbackHost(parsedOrigin.host)
    );
  } catch {
    return false;
  }
}

async function readJson(request: Request): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > BODY_LIMIT) throw new Error("Yêu cầu vượt quá giới hạn kích thước.");
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new Error("Nội dung yêu cầu JSON không hợp lệ.");
  }
}

function sendJson(response: Response, statusCode: number, value: unknown): void {
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(value));
}

function isLaunchOptions(value: unknown): value is ChromeLaunchOptions {
  if (!value || typeof value !== "object") return false;
  const options = value as Record<string, unknown>;
  return typeof options["targetUrl"] === "string";
}

function isDropdownInspection(value: unknown): value is ChromeDropdownInspection {
  if (!value || typeof value !== "object") return false;
  const options = value as Record<string, unknown>;
  return typeof options["field"] === "string";
}

function isCustomerRecord(value: unknown): value is CustomerRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["id"] === "string" &&
    typeof record["sourceRow"] === "number" &&
    typeof record["phone"] === "string" &&
    typeof record["customerCode"] === "string" &&
    typeof record["name"] === "string" &&
    typeof record["vehicleType"] === "string" &&
    typeof record["color"] === "string" &&
    typeof record["customerStatus"] === "string" &&
    typeof record["source"] === "string" &&
    typeof record["district"] === "string" &&
    CUSTOMER_STATUSES.includes(record["status"] as CustomerStatus) &&
    typeof record["error"] === "string" &&
    typeof record["importedAt"] === "string" &&
    Boolean(record["original"]) &&
    typeof record["original"] === "object"
  );
}

function isAutomationStartRequest(
  value: unknown,
): value is { records: CustomerRecord[]; settings: AppSettings } {
  if (!value || typeof value !== "object") return false;
  const request = value as Record<string, unknown>;
  const settings = request["settings"];
  if (!Array.isArray(request["records"]) || !request["records"].every(isCustomerRecord)) {
    return false;
  }
  if (!settings || typeof settings !== "object") return false;
  const options = settings as Record<string, unknown>;
  return (
    typeof options["targetUrl"] === "string" &&
    typeof options["websiteWaitSeconds"] === "number" &&
    typeof options["dropdownWaitSeconds"] === "number" &&
    typeof options["saveWaitSeconds"] === "number" &&
    typeof options["retryCount"] === "number"
  );
}

function middleware(control: ChromeControl, engine: AutomationEngine, backup: CustomerBackupJob) {
  let connecting = false;
  return async (request: Request, response: Response, next: Next) => {
    if (!isSameOriginLoopback(request)) {
      sendJson(response, 403, { error: "Chỉ cho phép yêu cầu cùng origin trên máy local." });
      return;
    }

    const path = new URL(request.url || "/", "http://localhost").pathname;
    try {
      if (request.method === "GET" && path === "/status") {
        sendJson(response, 200, await control.status());
        return;
      }
      if (request.method === "GET" && path === "/inspect") {
        sendJson(response, 200, await control.inspectPage());
        return;
      }
      if (request.method === "GET" && path === "/automation/status") {
        await engine.initialize();
        sendJson(response, 200, engine.getState());
        return;
      }
      if (request.method === "GET" && path === "/backup/status") {
        sendJson(response, 200, await backup.status());
        return;
      }
      if (request.method === "GET" && path === "/backup/data") {
        sendJson(response, 200, await backup.exportData());
        return;
      }
      if (request.method !== "POST") {
        sendJson(response, 405, { error: "Phương thức yêu cầu không được hỗ trợ." });
        return;
      }

      if (path === "/backup/stop") {
        sendJson(response, 200, await backup.stop());
        return;
      }
      if (
        path === "/manual-login" ||
        path === "/automation/start" ||
        path === "/backup/start" ||
        path === "/backup/update"
      ) {
        if (
          connecting ||
          backup.busy ||
          ["running", "paused", "stopping"].includes(engine.getState().phase)
        ) {
          sendJson(response, 409, { error: "Đang kết nối hoặc có một phiên nhập liệu hoạt động." });
          return;
        }
        connecting = true;
        try {
          const body = await readJson(request);
          if (path === "/backup/start" || path === "/backup/update") {
            if (!isLaunchOptions(body)) {
              sendJson(response, 400, { error: "Thiếu link Báo cáo AppSheet." });
              return;
            }
            sendJson(response, 200, await backup.start(body.targetUrl, path === "/backup/update"));
          } else if (path === "/manual-login") {
            if (!isLaunchOptions(body)) {
              sendJson(response, 400, { error: "Thiếu link AppSheet." });
              return;
            }
            sendJson(response, 200, await control.openManualLogin(body));
          } else {
            if (!isAutomationStartRequest(body)) {
              sendJson(response, 400, { error: "Cấu hình phiên nhập liệu không hợp lệ." });
              return;
            }
            if (!body.records.some((record) => record.status === "PENDING")) {
              sendJson(response, 400, { error: "Tệp Excel không có dòng đang chờ xử lý." });
              return;
            }
            const status = await control.prepareAutomation(
              body.settings.targetUrl,
              Math.min(180, Math.max(5, body.settings.websiteWaitSeconds)) * 1000,
            );
            if (!status.automationReady) {
              const error =
                status.appSheetAuthState === "login-required"
                  ? "AppSheet yêu cầu đăng nhập lại. Vào Cài đặt và chọn Đăng nhập bằng Chrome."
                  : status.customerFormOpen
                    ? "Hãy đóng form khách hàng đang mở, rồi bấm Chạy lại."
                    : "Hãy mở AppSheet đến khi thấy nút Thêm khách hàng mới, rồi bấm Chạy lại.";
              sendJson(response, 409, { error });
              return;
            }
            sendJson(response, 200, await engine.start(body.records, body.settings));
          }
        } finally {
          connecting = false;
        }
        return;
      }
      if (path === "/check" || path === "/open") {
        sendJson(response, 200, await control.check());
        return;
      }
      if (path === "/inspect-dropdown") {
        const requestBody = await readJson(request);
        if (!isDropdownInspection(requestBody)) {
          sendJson(response, 400, { error: "Thiếu tên trường dropdown cần khảo sát." });
          return;
        }
        sendJson(response, 200, await control.inspectDropdownOptions(requestBody.field));
        return;
      }
      if (path === "/automation/pause") {
        sendJson(response, 200, await engine.pause());
        return;
      }
      if (path === "/automation/resume") {
        sendJson(response, 200, await engine.resume());
        return;
      }
      if (path === "/automation/stop") {
        sendJson(response, 200, await engine.stop());
        return;
      }
      if (path === "/disconnect") {
        if (connecting || backup.busy) {
          sendJson(response, 409, { error: "Đang kết nối AppSheet." });
          return;
        }
        connecting = true;
        try {
          await engine.stopAndWait();
          sendJson(response, 200, await control.disconnect());
        } finally {
          connecting = false;
        }
        return;
      }
      next();
    } catch (error) {
      sendJson(response, 500, {
        error: error instanceof Error ? error.message : "Không thể điều khiển Chrome.",
      });
    }
  };
}

export function chromeControlPlugin(): Plugin {
  const control = new ChromeControl();
  const engine = new AutomationEngine(
    () => control.automationPage(),
    control.automationCheckpointPath,
  );
  const backup = new CustomerBackupJob(
    (url, timeout) => control.openBackupPage(url, timeout),
    control.backupCheckpointPath,
  );
  return {
    name: "auto-appsheet-local-chrome-control",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__local/chrome", middleware(control, engine, backup));
      server.httpServer?.once("close", () => {
        void (async () => {
          await engine.stopAndWait();
          await backup.stopAndWait();
          await control.disconnect();
        })().catch(() => {
          server.config.logger.error(
            "AUTO APPSHEET could not safely stop automation or close its managed Chrome.",
          );
        });
      });
    },
  };
}
