import { join, dirname } from "node:path";
import { isIP } from "node:net";
import { Buffer } from "node:buffer";
import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

import type { Plugin } from "vite";

import { ChromeControl } from "./chrome-control";
import { AutomationEngine } from "./automation-engine";
import { CustomerUpdateScheduler } from "./customer-update-schedule";
import { CustomerBackupJob } from "./customer-backup";
import { saveCustomerBackupToDrive } from "./customer-backup-drive";
import { emailCustomerBackup } from "./customer-backup-gmail";
import type { CustomerBackup } from "../types/customer-backup";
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

function middleware(
  control: ChromeControl,
  engine: AutomationEngine,
  backup: CustomerBackupJob,
  onScheduleError: () => void,
) {
  const scheduler = new CustomerUpdateScheduler(
    join(dirname(control.backupCheckpointPath), "customer-update-schedule.json"),
  );
  let connecting = false;
  const password = process.env["CUSTOMER_BACKUP_PASSWORD"];
  const digest = (value: string) => createHash("sha256").update(value).digest();
  const passwordDigest = password ? digest(encodeURIComponent(password)) : undefined;
  const timer = setInterval(() => {
    if (
      connecting ||
      backup.busy ||
      ["running", "paused", "stopping"].includes(engine.getState().phase)
    )
      return;
    connecting = true;
    void scheduler
      .runIfDue(backup)
      .catch(onScheduleError)
      .finally(() => {
        connecting = false;
      });
  }, 15_000);
  timer.unref();

  const handle = async (request: Request, response: Response, next: Next) => {
    if (!isSameOriginLoopback(request)) {
      sendJson(response, 403, { error: "Chỉ cho phép yêu cầu cùng origin trên máy local." });
      return;
    }

    const path = new URL(request.url || "/", "http://localhost").pathname;
    const provided = request.headers["x-customer-backup-password"];
    const backupUnlocked =
      passwordDigest !== undefined &&
      typeof provided === "string" &&
      timingSafeEqual(passwordDigest, digest(provided));
    if (
      !backupUnlocked &&
      (path === "/backup/start" ||
        path === "/backup/data" ||
        (path === "/backup/status" && provided !== undefined))
    ) {
      sendJson(response, passwordDigest ? 403 : 503, {
        error: passwordDigest
          ? "Mật khẩu tính năng nâng cao không đúng."
          : "Hãy cấu hình CUSTOMER_BACKUP_PASSWORD trước khi chạy ứng dụng local.",
      });
      return;
    }
    try {
      if (path === "/backup/schedule") {
        if (request.method === "GET") {
          sendJson(response, 200, await scheduler.status());
          return;
        }
        if (request.method !== "POST" && request.method !== "DELETE") {
          sendJson(response, 405, { error: "Phương thức yêu cầu không được hỗ trợ." });
          return;
        }
        if (connecting) {
          sendJson(response, 409, { error: "Dịch vụ đang bận. Hãy thử lại." });
          return;
        }
        connecting = true;
        try {
          if (request.method === "DELETE") {
            sendJson(response, 200, await scheduler.cancel());
          } else {
            const body = await readJson(request);
            if (!isLaunchOptions(body)) {
              sendJson(response, 400, { error: "Thiếu địa chỉ AppSheet." });
              return;
            }
            sendJson(response, 200, await scheduler.create(body.targetUrl));
          }
        } finally {
          connecting = false;
        }
        return;
      }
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
        sendJson(response, 200, await backup.status(!backupUnlocked));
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
        sendJson(response, 200, await backup.stop(!backupUnlocked));
        return;
      }
      if (path === "/backup/retry-delivery") {
        sendJson(response, 200, await backup.retryDelivery());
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
              sendJson(response, 400, { error: "Thiếu địa chỉ AppSheet." });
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
  return { handle, stopScheduleTimer: () => clearInterval(timer) };
}

export function chromeControlPlugin(): Plugin {
  const control = new ChromeControl();
  const engine = new AutomationEngine(
    () => control.automationPage(),
    control.automationCheckpointPath,
  );
  const driveFolder = process.env["CUSTOMER_BACKUP_DRIVE_FOLDER"];
  const gmailPassword = process.env["CUSTOMER_BACKUP_GMAIL_APP_PASSWORD"];
  async function deliverBackup(data: CustomerBackup): Promise<{
    state: "sent" | "failed" | "unconfigured";
    message: string;
  }> {
    if (gmailPassword) {
      try {
        await emailCustomerBackup(data, "hunganhlux@gmail.com", gmailPassword);
        return { state: "sent", message: "Đã gửi Excel đến hunganhlux@gmail.com." };
      } catch (error) {
        return {
          state: "failed",
          message: error instanceof Error ? error.message : "Gmail chưa xác nhận gửi Excel.",
        };
      }
    }
    if (driveFolder) {
      try {
        const filename = await saveCustomerBackupToDrive(data, driveFolder);
        return {
          state: "sent",
          message: `Đã lưu ${filename} vào thư mục đồng bộ Google Drive.`,
        };
      } catch {
        return {
          state: "failed",
          message: "Chưa lưu được Excel vào thư mục Google Drive. Kiểm tra đường dẫn và quyền ghi.",
        };
      }
    }
    return { state: "unconfigured", message: "Chưa cấu hình gửi Excel tự động." };
  }
  const backup = new CustomerBackupJob(
    (url, timeout, updating) =>
      updating
        ? control.openCustomerUpdatePage(url, timeout)
        : control.openBackupPage(url, timeout),
    control.backupCheckpointPath,
    deliverBackup,
  );
  return {
    name: "auto-appsheet-local-chrome-control",
    apply: "serve",
    configureServer(server) {
      const { handle, stopScheduleTimer } = middleware(control, engine, backup, () => {
        server.config.logger.error("Không đọc hoặc lưu được lịch cập nhật khách hàng.");
      });
      server.middlewares.use("/__local/chrome", handle);
      server.httpServer?.once("close", () => {
        stopScheduleTimer();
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
