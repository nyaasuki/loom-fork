/**
 * Walks both consoles against a running proxy: a new user is created, credited, signs in, makes a key, spends,
 * runs out of balance and is refused. Run it after every LiteLLM upgrade.
 *
 *   LOOM_URL=http://localhost:4000 LOOM_ADMIN_USER=... LOOM_ADMIN_PASSWORD=... LOOM_TEST_MODEL=... npm run test:browser
 *
 * LOOM_TEST_MODEL must have a price. Point it at a mocked model to avoid provider charges.
 * Set LOOM_SCREENSHOTS to a directory to keep a picture of every page.
 */
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright";

const url = process.env.LOOM_URL ?? "http://localhost:4000";
const adminUser = process.env.LOOM_ADMIN_USER ?? "admin";
const adminPassword = process.env.LOOM_ADMIN_PASSWORD;
const model = process.env.LOOM_TEST_MODEL;
const shots = process.env.LOOM_SCREENSHOTS;
assert(adminPassword && model, "Set LOOM_ADMIN_PASSWORD and LOOM_TEST_MODEL");

const email = `loom-e2e-${Date.now()}@example.com`;
const ownPassword = `Own-${crypto.randomUUID()}`;
const problems = [];
let expectedFailure = false;

const browser = await chromium.launch();

async function openPage(options = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    deviceScaleFactor: shots ? 2 : 1,
    locale: "zh-CN",
    ...options,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
  page.on("response", (response) => {
    if (response.status() >= 400 && !expectedFailure) problems.push(`${response.status()} ${response.url()}`);
  });
  return page;
}

async function visit(page, name, path) {
  await page.goto(`${url}/loom${path}`);
  await page.waitForLoadState("networkidle");
  assert.equal(await page.getByText("加载失败").count(), 0, `${path} failed to load`);
  if (shots) await page.screenshot({ path: join(shots, `${name}.png`) });
}

async function signIn(page, user, password) {
  await page.goto(`${url}/loom/login`);
  await page.getByLabel("邮箱或管理员用户名").fill(user);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登录" }).click();
}

const chat = (key) =>
  fetch(`${url}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: [{ role: "user", content: "ping" }] }),
  });

async function changeBalance(page, action, amount) {
  const row = page.getByRole("row", { name: email });
  await row.getByRole("button", { name: "调整余额" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("group", { name: "操作" }).getByRole("button", { name: action }).click();
  if (amount) await dialog.getByLabel("金额（美元）").fill(amount);
  await dialog.locator("button[type=submit]").click();
  await dialog.waitFor({ state: "detached" });
}

try {
  const admin = await openPage();
  expectedFailure = true;
  await signIn(admin, adminUser, "wrong");
  await admin.getByText("账号或密码不正确。").waitFor();
  expectedFailure = false;
  await signIn(admin, adminUser, adminPassword);
  await admin.waitForURL("**/loom/admin");

  await visit(admin, "admin-users", "/admin/users");
  await admin.getByRole("button", { name: "新建用户" }).click();
  const create = admin.getByRole("dialog");
  await create.getByLabel("邮箱").fill(email);
  await create.getByLabel("初始余额（美元）").fill("5");
  const firstPassword = await create.getByLabel("初始密码").inputValue();
  if (shots) await admin.screenshot({ path: join(shots, "admin-create-user.png") });
  await create.locator("button[type=submit]").click();
  await admin.getByText("把登录信息发给用户").waitFor();
  await admin.getByRole("button", { name: "完成" }).click();
  await admin.getByRole("searchbox", { name: "搜索用户" }).fill(email);
  await admin.getByRole("row", { name: email }).getByText("$5.00").waitFor();

  const user = await openPage();
  await signIn(user, email, firstPassword);
  await user.waitForURL("**/loom/password");
  await user.getByLabel("当前密码").fill(firstPassword);
  await user.getByLabel("新密码", { exact: true }).fill(ownPassword);
  await user.getByLabel("再次输入新密码").fill(ownPassword);
  await user.getByRole("button", { name: "修改密码" }).click();
  await user.waitForURL("**/loom/login");
  await signIn(user, email, ownPassword);
  await user.getByText("可用余额").waitFor();

  await visit(user, "user-keys-empty", "/keys");
  await user.getByRole("button", { name: "创建密钥" }).first().click();
  await user.getByLabel("名称").fill("e2e");
  await user.getByRole("dialog").locator("button[type=submit]").click();
  await user.getByText("密钥已创建").waitFor();
  const key = await user.getByRole("dialog").locator("code").first().innerText();
  await user.getByRole("button", { name: "我已保存" }).click();
  await user.getByRole("row", { name: "e2e" }).waitFor();

  assert.equal((await chat(key)).status, 200, "a funded user can call the model");

  for (const [name, path] of [
    ["user-overview", "/"],
    ["user-keys", "/keys"],
    ["user-models", "/models"],
    ["user-usage", "/usage"],
    ["user-ledger", "/ledger"],
    ["user-account", "/account"],
  ]) {
    await visit(user, name, path);
  }
  await user.goto(`${url}/loom/admin`);
  await user.waitForURL("**/loom/");

  await changeBalance(admin, "扣减", "4.9");
  await admin.getByRole("row", { name: email }).getByText("不足").waitFor();
  assert.equal(await admin.getByRole("row", { name: email }).getByText("$5.00").count(), 0, "spend is deducted");
  await changeBalance(admin, "充值", "1");
  expectedFailure = true;
  await admin.getByRole("row", { name: email }).getByRole("button", { name: "调整余额" }).click();
  await admin.getByRole("group", { name: "操作" }).getByRole("button", { name: "扣减" }).click();
  await admin.getByLabel("金额（美元）").fill("100");
  await admin.getByRole("dialog").locator("button[type=submit]").click();
  await admin.getByText("扣减金额超过了可用余额。").waitFor();
  expectedFailure = false;
  await admin.getByRole("button", { name: "取消" }).click();

  await changeBalance(admin, "清零");
  const refused = await chat(key);
  assert(refused.status >= 400, `a user without balance is refused, got ${refused.status}`);
  await visit(user, "user-overview-empty", "/");
  await user.getByText("余额已用完").waitFor();

  for (const [name, path] of [
    ["admin-overview", "/admin"],
    ["admin-keys", "/admin/keys"],
    ["admin-models", "/admin/models"],
    ["admin-prices", "/admin/prices"],
    ["admin-logs", "/admin/logs"],
    ["admin-ledger", "/admin/ledger"],
  ]) {
    await visit(admin, name, path);
  }

  await visit(admin, "admin-users-after", "/admin/users");
  await admin.getByRole("searchbox", { name: "搜索用户" }).fill(email);
  await admin.getByRole("row", { name: email }).getByRole("button", { name: "删除" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "删除用户" }).click();
  await admin.getByText("没有符合条件的用户。").waitFor();
  assert((await chat(key)).status >= 400, "a deleted user's key stops working");
  await user.getByRole("button", { name: "退出登录" }).first().click();

  assert.deepEqual(problems, []);
  console.log("Both consoles passed");
} catch (error) {
  console.error(problems.join("\n"));
  throw error;
} finally {
  await browser.close();
}
