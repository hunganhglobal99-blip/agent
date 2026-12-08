import type { Page } from "playwright-core";

const ADD_CUSTOMER_LABEL = "Thêm khách hàng mới";

export function addCustomerButton(page: Page) {
  const titledButton = page
    .locator('button, [role="button"]')
    .and(page.getByTitle(ADD_CUSTOMER_LABEL, { exact: true }));
  const namedButton = page.getByRole("button", { name: ADD_CUSTOMER_LABEL, exact: true });

  const navigationButton = page.locator('[role="button"]').filter({
    has: page.locator(".fa-user-plus"),
    hasText: /^\s*Thêm khách hàng mới\s*$/u,
    visible: true,
  });
  return titledButton.or(namedButton).or(navigationButton).filter({ visible: true });
}

export function appSheetMenuButton(page: Page) {
  return page
    .getByRole("button", {
      name: /^(?:menu|navigation menu|open (?:navigation )?menu|mở menu|trình đơn|mở trình đơn)$/iu,
    })
    .filter({ visible: true });
}

export async function revealAddCustomerButton(page: Page, timeout: number): Promise<void> {
  const action = addCustomerButton(page);
  if ((await action.count()) !== 0) return;

  const menu = appSheetMenuButton(page);
  if ((await menu.count()) !== 1) return;
  await menu.click({ timeout });
  await action.waitFor({ state: "visible", timeout });
}

export async function selectInternetSource(page: Page): Promise<void> {
  const sourceLabel = page
    .locator('[data-testonly-column="Nguồn KH"]')
    .filter({ has: page.getByText("Internet", { exact: true }) });
  const option = page
    .getByTestId("button-select-button")
    .and(page.getByRole("button"))
    .filter({ has: sourceLabel, visible: true });

  if ((await option.count()) !== 1) {
    throw new Error("Không tìm thấy duy nhất lựa chọn “Internet” trong trường “Nguồn KH”.");
  }

  const readSelection = () =>
    option.evaluate((element) => {
      const state =
        element.getAttribute("aria-pressed") ??
        element.getAttribute("aria-selected") ??
        element.getAttribute("aria-checked");
      return state === "true" ? true : state === "false" ? false : null;
    });

  if ((await readSelection()) === true) return;
  await option.click();
  if ((await readSelection()) === false) {
    throw new Error("AppSheet chưa xác nhận đã chọn “Internet” cho trường “Nguồn KH”.");
  }
}
