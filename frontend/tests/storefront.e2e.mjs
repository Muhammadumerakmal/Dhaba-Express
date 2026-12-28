import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { chromium } from "playwright-core";

function localUrl(name) {
  const url = new URL(process.env[name]);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname), `${name} must be a dedicated loopback QA deployment`);
  return url.origin;
}

test("customer pickup, live kitchen tracking, staff handoff and admin reporting", { timeout: 180_000 }, async () => {
  const web = localUrl("DHABA_E2E_WEB_URL");
  const backend = localUrl("DHABA_E2E_API_URL");
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const kitchenPassword = process.env.SEED_KITCHEN1_PASSWORD;
  assert.ok(adminPassword && kitchenPassword, "Set the isolated seed credentials for admin and kitchen1");
  const suffix = randomUUID().slice(0, 10);
  const browser = await chromium.launch({ executablePath: process.env.DHABA_E2E_BROWSER, headless: true });
  const errors = [];

  async function newPage(width = 1440) {
    const context = await browser.newContext({ viewport: { width, height: 940 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    return page;
  }

  async function signIn(page, path, username, password) {
    await page.goto(`${web}${path}`);
    await page.getByLabel("Username", { exact: true }).fill(username);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: /^Sign in/ }).click();
    await page.waitForURL((url) => !url.pathname.endsWith("/login"));
  }

  async function call(path, method, token, body) {
    const response = await fetch(`${backend}${path}`, {
      method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const value = await response.json();
    assert.ok(response.ok, `${method} ${path}: ${response.status} ${JSON.stringify(value)}`);
    return value;
  }

  async function inspectLayout(page, routes) {
    for (const width of [390, 820, 1440]) {
      await page.setViewportSize({ width, height: 940 });
      for (const route of routes) {
        const result = await page.goto(`${web}${route}`);
        assert.equal(result.status(), 200, route);
        await page.getByRole("heading", { level: 1 }).first().waitFor({ state: "visible" });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 1, `${route} overflows by ${overflow}px at ${width}px`);
      }
    }
  }

  try {
    assert.deepEqual(await call("/health", "GET"), { status: "healthy" });
    const customer = await newPage(390);
    const customerName = `customer-${suffix}`;
    const customerPassword = `IsolatedCustomer-${suffix}!`;
    await customer.goto(`${web}/register`);
    await customer.getByLabel("Username", { exact: true }).fill(customerName);
    await customer.getByLabel("Email", { exact: true }).fill(`${customerName}@example.com`);
    await customer.getByLabel("Password", { exact: true }).fill(customerPassword);
    await customer.getByRole("button", { name: "Create account", exact: true }).click();
    await customer.waitForURL(/\/login/);
    await signIn(customer, "/login", customerName, customerPassword);
    await customer.goto(`${web}/menu`);
    await customer.getByRole("heading", { name: "Chicken Karahi", exact: true }).waitFor();
    const mobileMenu = customer.locator('button[aria-controls="primary-navigation"]');
    await mobileMenu.click();
    assert.equal(await mobileMenu.getAttribute("aria-expanded"), "true");
    await customer.keyboard.press("Escape");
    assert.equal(await mobileMenu.getAttribute("aria-expanded"), "false");
    assert.equal(await mobileMenu.evaluate((element) => element === document.activeElement), true);
    const search = customer.getByRole("searchbox", { name: "Search dishes" });
    await search.fill("no-matching-dish");
    await customer.getByText("No dishes match", { exact: true }).waitFor();
    await customer.getByRole("button", { name: "Clear search" }).click();
    assert.equal(await search.inputValue(), "");
    await customer.getByLabel("Category").selectOption({ label: "Main Course" });
    await customer.getByLabel("Sort by").selectOption("price-desc");
    await search.fill("karahi");
    const customize = customer.getByRole("button", { name: "Customize Chicken Karahi" });
    await customize.click();
    await customer.getByRole("dialog", { name: "Chicken Karahi" }).waitFor();
    await customer.keyboard.press("Escape");
    await customer.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(await customize.evaluate((element) => element === document.activeElement), true);
    const dish = customer.getByRole("link", { name: /karahi/i }).first();
    await dish.click();
    await customer.waitForURL(/\/menu\/[0-9a-f-]+/);
    const dishPath = new URL(customer.url()).pathname;
    await customer.getByRole("radio", { name: "Large", exact: true }).check();
    await customer.getByRole("button", { name: /Add to bag/ }).click();
    await customer.getByText(/Added .* to your bag/).waitFor();
    await customer.goto(`${web}/cart`);
    await customer.getByRole("button", { name: "Edit Chicken Karahi" }).click();
    const cartEditor = customer.getByRole("dialog", { name: "Edit Chicken Karahi" });
    await cartEditor.getByRole("radio", { name: "Family", exact: true }).check();
    await cartEditor.getByRole("button", { name: "Increase Chicken Karahi quantity" }).click();
    await cartEditor.getByRole("button", { name: /Save selection/ }).click();
    await customer.getByText("Family portion", { exact: true }).waitFor();
    await customer.goto(`${web}/checkout`);
    await customer.getByLabel(/Special instructions/).fill("Please pack separately");
    await customer.getByRole("button", { name: /Review order total/ }).click();
    await customer.getByRole("button", { name: /Place order/ }).click();
    await customer.waitForURL(/\/tracking\/[0-9a-f-]+/);
    const tracking = new URL(customer.url()).pathname;
    const id = tracking.split("/").pop();
    await customer.getByText("Live updates connected").waitFor();

    const kitchen = await newPage();
    await signIn(kitchen, "/kitchen/login", "kitchen1", kitchenPassword);
    const kitchenCard = kitchen.locator(".kitchen-card").filter({ hasText: id.slice(0, 8) });
    await kitchenCard.getByText(/Please pack separately/).waitFor();
    for (const action of ["Start preparation", "Mark cooked", "Mark ready"]) {
      await kitchenCard.getByRole("button", { name: action }).click();
      if (action === "Start preparation") await kitchenCard.getByRole("timer").waitFor();
    }
    await customer.locator(".track-status").getByText(/Ready/).waitFor();

    const admin = await newPage();
    await signIn(admin, "/admin/login", "admin", adminPassword);
    const token = await admin.evaluate(() => localStorage.getItem("access_token"));
    const staffName = `staff-${suffix}`;
    const staffPassword = `IsolatedStaff-${suffix}!`;
    const staff = await call("/admin/staff", "POST", token, {
      username: staffName, email: `${staffName}@example.com`, role: "staff", password: staffPassword,
    });
    const task = await call("/admin/tasks", "POST", token, { order_id: id, assignee_id: staff.id });
    const service = await newPage(390);
    await signIn(service, "/staff/login", staffName, staffPassword);
    await service.goto(`${web}/staff/tasks/${task.id}`);
    await service.getByRole("button", { name: "Start reminder" }).click();
    await service.getByRole("button", { name: "Pause", exact: true }).click();
    await service.reload();
    await service.getByRole("button", { name: "Resume", exact: true }).click();
    await service.getByRole("button", { name: "Reset reminder", exact: true }).click();
    await service.getByRole("button", { name: "Start task", exact: true }).click();
    await service.getByRole("button", { name: "Complete task", exact: true }).click();
    const confirm = service.getByRole("dialog");
    if (await confirm.isVisible()) await confirm.getByRole("button", { name: "Complete task", exact: true }).click();
    await service.getByText(/Completed/i).first().waitFor();

    const payment = await call(`/payments/order/${id}`, "GET", token);
    await call(`/payments/verify/${payment.id}?expected_amount_cents=${payment.amount_cents}`, "POST", token);
    await call(`/admin/orders/${id}/status`, "PUT", token, { status: "picked_up" });
    await customer.locator(".track-status").getByText(/Picked up/).waitFor();
    await admin.goto(`${web}/admin/manage/reports`);
    await admin.getByRole("button", { name: "View report" }).click();
    await admin.getByRole("heading", { name: "Order status breakdown" }).waitFor();

    await inspectLayout(customer, ["/", "/menu", dishPath, "/cart", "/orders", tracking, "/profile", "/contact", "/support", "/reviews"]);
    await inspectLayout(admin, ["/admin", "/admin/orders", "/admin/manage/menu", "/admin/manage/reports", "/admin/manage/audit"]);
    await inspectLayout(kitchen, ["/kitchen"]);
    await inspectLayout(service, ["/staff", "/staff/history"]);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
