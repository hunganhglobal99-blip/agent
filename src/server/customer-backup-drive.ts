import { open, rename, rm } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import * as XLSX from "xlsx";

import { createCustomerBackupWorkbook } from "../services/customer-backup-workbook";
import type { CustomerBackup } from "../types/customer-backup";

export async function saveCustomerBackupToDrive(backup: CustomerBackup, folder: string) {
  if (!isAbsolute(folder)) throw new Error("Cần đường dẫn tuyệt đối tới thư mục Google Drive.");
  const timestamp = new Date().toISOString().replaceAll(":", "-");
  const filename = `sao-luu-khach-hang-${timestamp}.xlsx`;
  const destination = join(folder, filename);
  const temporary = join(folder, `.${filename}.tmp`);
  const contents = XLSX.write(createCustomerBackupWorkbook(backup), {
    type: "buffer",
    bookType: "xlsx",
  }) as Buffer;
  const file = await open(temporary, "wx", 0o600);
  try {
    try {
      await file.writeFile(contents);
    } finally {
      await file.close();
    }
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
  return filename;
}
