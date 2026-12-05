import type { Page } from "playwright-core";
import { describe, expect, it, vi } from "vitest";

import { AutomationEngine } from "@/server/automation-engine";
import { DEFAULT_SETTINGS } from "@/components/app-provider";

function openCustomerForm(value: string, duplicate = false) {
  const waitFor = vi.fn(async () => {});
  let confirmationOpen = false;
  const click = vi.fn(async () => {
    confirmationOpen = duplicate;
  });
  const confirmClick = vi.fn(async () => {
    confirmationOpen = false;
  });
  const confirmation = {
    isVisible: async () => confirmationOpen,
    waitFor: async () => {},
    click: confirmClick,
  };
  const dialog = {
    or: () => ({ filter: () => ({ getByRole: () => confirmation }) }),
  };
  const visible = { count: async () => 1, isVisible: async () => true };
  const page = {
    locator: () => ({ ...visible, inputValue: async () => value, waitFor }),
    getByRole: (role: string) => (role === "button" ? { ...visible, click } : dialog),
    getByText: () => ({ filter: () => ({ count: async () => (duplicate ? 1 : 0) }) }),
  } as unknown as Page;

  return { engine: new AutomationEngine(async () => page, ""), click, confirmClick, waitFor };
}

describe("An AppSheet form left open before a run", () => {
  it("closes an empty form and waits for it to disappear", async () => {
    const { engine, click, waitFor } = openCustomerForm("");

    await engine.closeEmptyCustomerForm();

    expect(click).toHaveBeenCalledOnce();
    expect(waitFor).toHaveBeenCalledWith({ state: "hidden", timeout: 5_000 });
  });

  it("confirms Không lưu in the dialog for a duplicate row", async () => {
    const { engine, click, confirmClick } = openCustomerForm("Khách trùng", true);

    await engine.closeEmptyCustomerForm();

    expect(click).toHaveBeenCalledOnce();
    expect(confirmClick).toHaveBeenCalledOnce();
  });

  it("keeps unsaved data for the operator", async () => {
    const { engine, click } = openCustomerForm("Khách đang nhập");

    await expect(engine.closeEmptyCustomerForm()).rejects.toThrow("dữ liệu nhập dở");
    expect(click).not.toHaveBeenCalled();
  });
});

it.each([true, false])(
  "opens the next form from a detail view (menu available: %s)",
  async (hasMenu) => {
    const listUrl = "https://www.appsheet.com/start/example#view=Customers";
    let currentUrl = "https://www.appsheet.com/start/example#view=CustomerDetail";
    let menuOpen = false;
    const action = {
      count: async () => Number(menuOpen || currentUrl === listUrl),
      click: vi.fn(async () => expect(menuOpen || currentUrl === listUrl).toBe(true)),
      waitFor: vi.fn(),
    };
    const menu = {
      count: async () => Number(hasMenu),
      click: vi.fn(async () => {
        menuOpen = true;
      }),
    };
    const button = { or: () => button, and: () => button, filter: () => action };
    const field = { count: async () => 0, isVisible: async () => false, waitFor: vi.fn() };
    const goto = vi.fn(async (url: string) => {
      currentUrl = url;
    });
    const page = {
      url: () => currentUrl,
      goto,
      locator: (selector: string) => (selector.startsWith("input") ? field : button),
      getByTitle: () => action,
      getByRole: (_role: string, options: { name: string | RegExp }) =>
        options.name instanceof RegExp ? { filter: () => menu } : action,
    } as unknown as Page;
    const engine = new AutomationEngine(async () => page, "");

    await engine["openCreateForm"](page, DEFAULT_SETTINGS, listUrl);

    expect(goto).toHaveBeenCalledTimes(hasMenu ? 0 : 1);
    expect(menu.click).toHaveBeenCalledTimes(hasMenu ? 1 : 0);
    expect(action.click).toHaveBeenCalledOnce();
    expect(field.waitFor).toHaveBeenCalledTimes(7);
  },
);
