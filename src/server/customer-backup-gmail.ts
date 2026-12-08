import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as XLSX from "xlsx";

import { createCustomerBackupWorkbook } from "../services/customer-backup-workbook";
import type { CustomerBackup } from "../types/customer-backup";

function gmailSendError(code: string | number | undefined) {
  switch (code) {
    case 67:
      return "Gmail từ chối đăng nhập. Kiểm tra mật khẩu ứng dụng của hunganhlux@gmail.com.";
    case 6:
    case 7:
    case 28:
      return "Không kết nối được Gmail. Kiểm tra mạng trước khi gửi lại Excel.";
    case "ENOENT":
      return "Không tìm thấy curl trên máy để gửi Excel.";
    default:
      return "Gmail chưa xác nhận gửi Excel. Kiểm tra hộp thư trước khi thử lại.";
  }
}

export async function emailCustomerBackup(backup: CustomerBackup, to: string, appPassword: string) {
  const password = appPassword.replaceAll(" ", "");
  if (!/^[A-Za-z0-9]{16}$/.test(password)) throw new Error("Mật khẩu ứng dụng Gmail không hợp lệ.");

  const date = new Date();
  const filename = `sao-luu-khach-hang-${date.toISOString().replaceAll(":", "-")}.xlsx`;
  const boundary = randomUUID();
  const file = XLSX.write(createCustomerBackupWorkbook(backup), {
    type: "base64",
    bookType: "xlsx",
  }) as string;
  const message = [
    `From: <${to}>`,
    `To: <${to}>`,
    "Subject: AUTO APPSHEET - Excel backup",
    `Date: ${date.toUTCString()}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=us-ascii",
    "",
    "Customer backup from the completed update is attached.",
    `--${boundary}`,
    "Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    `Content-Disposition: attachment; filename="${filename}"`,
    "Content-Transfer-Encoding: base64",
    "",
    file.match(/.{1,76}/g)?.join("\r\n") ?? "",
    `--${boundary}--`,
    "",
  ].join("\r\n");

  const directory = await mkdtemp(join(tmpdir(), "customer-backup-mail-"));
  try {
    const path = join(directory, "message.eml");
    await writeFile(path, message, { mode: 0o600 });
    await new Promise<void>((resolve, reject) => {
      const child = execFile(
        "curl",
        [
          "--disable",
          "--silent",
          "--max-time",
          "120",
          "--url",
          "smtps://smtp.gmail.com:465",
          "--mail-from",
          to,
          "--mail-rcpt",
          to,
          "--upload-file",
          path,
          "--config",
          "-",
        ],
        { timeout: 125_000, windowsHide: true },
        (error) => {
          if (error) reject(new Error(gmailSendError(error.code ?? undefined)));
          else resolve();
        },
      );
      child.stdin?.on("error", () => undefined);
      child.stdin?.end(`user = "${to}:${password}"\n`);
    });
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
}
