import type { Locator, Page } from "playwright-core";
import * as XLSX from "xlsx";
import { describe, expect, it, vi } from "vitest";
import {
  customerReportUrl,
  readCustomerDetail,
  readReportRows,
  saveCustomerUnchanged,
} from "@/server/appsheet-report";
import { createCustomerBackupWorkbook } from "@/services/customer-backup-workbook";
import { parseExcelFile } from "@/services/excel-service";

describe("AppSheet customer backup", () => {
  it("opens the update form and prevents Save if the backup could not be recorded", async () => {
    const update = { click: vi.fn(async () => undefined) };
    const save = { count: async () => 0, waitFor: vi.fn(async () => undefined), click: vi.fn() };
    const page = {
      locator: () => ({ and: vi.fn() }),
      getByTitle: vi.fn(),
      getByRole: (_role: string, options: { name: string }) => ({
        or: () => ({ filter: () => (options.name === "Cập nhật" ? update : save) }),
      }),
    } as unknown as Page;
    const beforeSave = vi.fn(async () => {
      throw new Error("Không lưu được tiến độ.");
    });
    await expect(saveCustomerUnchanged(page, {} as Locator, {}, beforeSave)).rejects.toThrow(
      "Không lưu được tiến độ.",
    );
    expect(update.click).toHaveBeenCalledOnce();
    expect(save.waitFor).toHaveBeenCalledOnce();
    expect(save.click).not.toHaveBeenCalled();
  });

  it("uses the Báo cáo list even when the supplied link selects a single record", () => {
    const url = new URL(
      customerReportUrl(
        "https://www.appsheet.com/start/example?platform=desktop#appName=Example&vss=keep&row=00123456&view=B%C3%A1o%20c%C3%A1o_Detail",
      ),
    );
    const state = new URLSearchParams(url.hash.slice(1));
    expect(state.get("view")).toBe("Báo cáo");
    expect(state.get("vss")).toBe("keep");
    expect(state.has("row")).toBe(false);
    expect(() => customerReportUrl("https://www.appsheet.com.example/start/example")).toThrow();
  });

  it.each([false, true])(
    "exports the selected detail as text (AppSheet layout: %s)",
    async (appSheet) => {
      const nativeTable = `
      <table>
        <tr><th>Mã KH</th><th>Ghi chú</th></tr>
        <tr><td>00123456</td><td>Hẹn gọi lại</td></tr>
      </table>`;
      const appSheetTable = `
      <div data-testid="table-view-container">
        <div>
          <span><span data-testonly-column="Mã KH">Mã KH</span><span data-testid="table-view-header-column-resizer"></span></span>
          <span><span data-testonly-column="Ghi chú">Ghi chú</span><span data-testid="table-view-header-column-resizer"></span></span>
        </div>
        <span data-testid="table-view-row"><div>00123456</div><div>Hẹn gọi lại</div></span>
      </div>`;
      document.body.innerHTML = `${appSheet ? appSheetTable : nativeTable}
      <aside ${appSheet ? 'data-testid="slideshow-page-main"' : ""}>
        <div data-testonly-column="Mã KH"><label>Mã KH</label><div>00123456</div></div>
        <div data-testonly-column="Tên khách hàng"><label>Tên khách hàng</label><div>Khách mẫu</div></div>
        <div data-testonly-column="SĐT KH"><label>SĐT KH</label><div>0012345678</div></div>
        <div data-testonly-column="Chi nhánh"><label>Chi nhánh</label><div>Đô Lương</div></div>
        <div data-testonly-column="Nguồn KH"><label>Nguồn KH</label><div>Internet</div></div>
      </aside>`;
      for (const element of document.body.querySelectorAll<HTMLElement>("*")) {
        Object.defineProperty(element, "innerText", {
          get: () =>
            element.childElementCount
              ? Array.from(element.children, (child) => (child as HTMLElement).innerText).join("\n")
              : element.textContent,
        });
        Object.defineProperty(element, "getClientRects", { value: () => [{}] });
        element.style.visibility = "visible";
      }
      const tableElement = document.querySelector('table, [data-testid="table-view-container"]')!;
      const click = vi.fn();
      const table = {
        evaluate: (read: (element: Element) => unknown) => read(tableElement),
        getByText: () => ({ click }),
        elementHandle: async () => ({ dispose: vi.fn() }),
      } as unknown as Locator;
      const page = {
        waitForFunction: async (
          read: (input: { code: string; columns: string[]; report: Element }) => unknown,
          args: { code: string; columns: string[] },
        ) => {
          const value = read({ ...args, report: tableElement });
          if (!value) throw new Error("Chi tiết không khớp.");
          return { jsonValue: async () => value, dispose: vi.fn() };
        },
      } as unknown as Page;
      const [row] = await readReportRows(table);
      expect(row).toEqual({ "Mã KH": "00123456", "Ghi chú": "Hẹn gọi lại" });
      await expect(readCustomerDetail(page, table, { "Mã KH": "99999999" })).rejects.toThrow(
        "Chi tiết không khớp.",
      );
      const customer = await readCustomerDetail(page, table, row!);
      const workbook = createCustomerBackupWorkbook({
        customers: [customer],
        issues: [{ code: "00000001", reason: "Thiếu SĐT" }],
        status: { phase: "stopped", collected: 1, issues: 1, message: "" },
      });
      const binary = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
      const sheets = XLSX.read(binary);
      expect(sheets.Sheets["Khách hàng"]?.["A2"]).toMatchObject({ t: "s", v: "00123456" });
      expect(sheets.Sheets["Khách hàng"]?.["B2"]).toMatchObject({ t: "s", v: "0012345678" });
      expect(sheets.Sheets["Cần kiểm tra"]?.["A3"]?.v).toBe("00000001");
      const imported = await parseExcelFile({
        name: "sao-luu.xlsx",
        arrayBuffer: async () => binary,
      });
      expect(imported.records[0]).toMatchObject({
        name: "Khách mẫu",
        phone: "0012345678",
        original: { "Ghi chú": "Hẹn gọi lại", "Chi nhánh": "Đô Lương" },
      });
    },
  );
});
