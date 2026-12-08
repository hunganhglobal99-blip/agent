import type { Locator, Page } from "playwright-core";
import { BACKUP_COLUMNS, type BackupCustomer } from "../types/customer-backup";

export function customerReportUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("Hãy nhập link Báo cáo AppSheet hợp lệ.");
  }
  if (
    url.protocol !== "https:" ||
    !["appsheet.com", "www.appsheet.com"].includes(url.hostname) ||
    url.port ||
    url.username ||
    url.password ||
    !/^\/start\/[^/]+\/?$/.test(url.pathname)
  ) {
    throw new Error("Hãy nhập link Báo cáo từ appsheet.com/start/…");
  }
  const state = new URLSearchParams(url.hash.slice(1));
  state.delete("row");
  state.set("view", "Báo cáo");
  url.hash = state.toString().replaceAll("+", "%20");
  return url.href;
}

export function reportTable(page: Page): Locator {
  const native = page.locator('table, [role="grid"], [role="table"]').filter({
    has: page.getByText("Mã KH", { exact: true }),
  });
  const appSheet = page.getByTestId("table-view-container").filter({
    has: page.locator('[data-testonly-column="Mã KH"]'),
  });
  return appSheet.or(native).filter({ visible: true });
}

export async function readReportRows(table: Locator): Promise<BackupCustomer[]> {
  return table.evaluate((element) => {
    const appSheetHeader = element.querySelector('[data-testid="table-view-header-column-resizer"]')
      ?.parentElement?.parentElement;
    const headers = appSheetHeader
      ? Array.from(
          appSheetHeader.children,
          (header) =>
            header.querySelector("[data-testonly-column]")?.getAttribute("data-testonly-column") ??
            "",
        )
      : Array.from(element.querySelectorAll('th, [role="columnheader"]'), (header) =>
          (header as HTMLElement).innerText.trim(),
        );
    const codeIndex = headers.indexOf("Mã KH");
    if (codeIndex < 0) throw new Error("Không tìm thấy cột Mã KH trong Báo cáo.");
    const rowSelector = appSheetHeader ? '[data-testid="table-view-row"]' : 'tr, [role="row"]';
    return Array.from(element.querySelectorAll(rowSelector)).flatMap((row) => {
      const cells = Array.from(
        appSheetHeader
          ? row.children
          : row.querySelectorAll(':scope > td, :scope > [role="cell"], :scope > [role="gridcell"]'),
        (cell) => (cell as HTMLElement).innerText.trim(),
      );
      if (!cells[codeIndex] || !row.getClientRects().length) return [];
      return [
        Object.fromEntries(headers.flatMap((label, i) => (label ? [[label, cells[i] ?? ""]] : []))),
      ];
    });
  });
}

export async function scrollReport(table: Locator, rewind = false): Promise<boolean> {
  return table.evaluate((element, rewind) => {
    const bodyRow = element.querySelector(
      '[data-testid="table-view-row"], td, [role="gridcell"], [role="cell"]',
    );
    for (
      let container: Element | null = bodyRow?.parentElement ?? element;
      container;
      container = container.parentElement
    ) {
      const scrollable = /auto|scroll/.test(getComputedStyle(container).overflowY);
      if (!scrollable || container.scrollHeight <= container.clientHeight + 1) continue;
      const before = container.scrollTop;
      container.scrollTop = rewind
        ? 0
        : before + Math.max(1, Math.floor(container.clientHeight * 0.7));
      return container.scrollTop !== before;
    }
    const before = window.scrollY;
    if (rewind) window.scrollTo(0, 0);
    else window.scrollBy(0, Math.floor(window.innerHeight * 0.7));
    return window.scrollY !== before;
  }, rewind);
}

export async function readCustomerDetail(
  page: Page,
  table: Locator,
  customer: BackupCustomer,
  select = true,
): Promise<BackupCustomer> {
  const code = customer["Mã KH"]!;
  const report = await table.elementHandle();
  try {
    if (select) await table.getByText(code, { exact: true }).click({ timeout: 10_000 });
    const detail = await page.waitForFunction(
      ({ code, columns, report }) => {
        const isVisible = (element: Element) =>
          element.getClientRects().length > 0 && getComputedStyle(element).visibility === "visible";
        for (const panel of document.querySelectorAll('[data-testid="slideshow-page-main"]')) {
          const values = Object.fromEntries(
            Array.from(panel.querySelectorAll<HTMLElement>("[data-testonly-column]"))
              .filter(isVisible)
              .flatMap((field) => {
                const label = field.getAttribute("data-testonly-column")?.trim();
                if (!label) return [];
                const text = field.innerText.trim();
                return [[label, text.startsWith(label) ? text.slice(label.length).trim() : text]];
              }),
          );
          if (
            values["Mã KH"] === code &&
            "Tên khách hàng" in values &&
            ("SĐT KH" in values || "Chi nhánh" in values)
          )
            return values;
        }
        const leaves = Array.from(
          document.querySelectorAll<HTMLElement>("label, dt, div, span, p"),
        ).filter((element) => element.childElementCount === 0 && isVisible(element));
        const labels = new Set<string>(columns);
        const fields: Array<{ label: string; value: string; group: HTMLElement }> = [];
        for (const leaf of leaves) {
          const label = leaf.innerText.trim();
          if (!labels.has(label) || report.contains(leaf)) continue;
          for (
            let group = leaf.parentElement;
            group && group !== document.body;
            group = group.parentElement
          ) {
            if (group.contains(report)) break;
            const lines = group.innerText
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean);
            if (lines[0] !== label || lines.slice(1).some((line) => labels.has(line))) break;
            if (lines.length > 1) {
              fields.push({ label, value: lines.slice(1).join("\n"), group });
              break;
            }
          }
        }
        const codeField = fields.find((field) => field.label === "Mã KH" && field.value === code);
        if (!codeField) return false;
        let result: BackupCustomer | false = false;
        for (
          let panel = codeField.group.parentElement;
          panel && panel !== document.body;
          panel = panel.parentElement
        ) {
          if (panel.contains(report)) break;
          const values = Object.fromEntries(
            fields
              .filter((field) => panel.contains(field.group))
              .map(({ label, value }) => [label, value]),
          );
          if (
            values["Mã KH"] === code &&
            values["Tên khách hàng"] &&
            (values["SĐT KH"] || values["Chi nhánh"])
          )
            result = values;
        }
        return result;
      },
      { code, columns: BACKUP_COLUMNS, report },
      { timeout: 10_000 },
    );
    try {
      const values = await detail.jsonValue();
      if (!values) throw new Error("Không đọc được chi tiết khách hàng.");
      return { ...customer, ...values };
    } finally {
      await detail.dispose();
    }
  } finally {
    await report.dispose();
  }
}

export async function saveCustomerUnchanged(
  page: Page,
  table: Locator,
  customer: BackupCustomer,
  beforeSave: () => Promise<boolean>,
): Promise<BackupCustomer | undefined> {
  const action = (label: string) =>
    page
      .getByRole("button", { name: label, exact: true })
      .or(page.locator('button, [role="button"]').and(page.getByTitle(label, { exact: true })))
      .filter({ visible: true });
  const update = action("Cập nhật");
  const save = action("Lưu");
  if ((await save.count()) !== 0) throw new Error("Đang có form AppSheet mở.");
  await update.click({ timeout: 10_000 }).catch(() => {
    throw new Error(`Không bấm được nút Cập nhật trong chi tiết khách hàng ${customer["Mã KH"]}.`);
  });
  await save.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {
    throw new Error(`Không thấy nút Lưu sau khi mở form của khách hàng ${customer["Mã KH"]}.`);
  });
  if (!(await beforeSave())) return undefined;
  await save.click({ timeout: 10_000 });
  await save.waitFor({ state: "hidden", timeout: 20_000 });
  if ((await update.count()) === 0) {
    await table.getByText(customer["Mã KH"]!, { exact: true }).click({ timeout: 10_000 });
  }
  const detail = await readCustomerDetail(page, table, customer, false);
  const field = "Thời điểm liên hệ mới nhất";
  return detail[field] && detail[field] !== customer[field] ? detail : undefined;
}
