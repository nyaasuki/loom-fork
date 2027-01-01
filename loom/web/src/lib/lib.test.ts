import assert from "node:assert/strict";
import { test } from "node:test";
import { errorMessage, translate } from "./api.ts";
import { daysIn, lastDays, money, perMillion } from "./format.ts";
import { generatePassword, isStrongPassword } from "./password.ts";
import { parseSession } from "./session.ts";

const sessionFor = (claims: object) => `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;
const claims = { key: "<API_KEY>", user_id: "u", user_email: "a@example.com", user_role: "internal_user", exp: 2_000 };

test("money keeps small amounts visible", () => {
  assert.equal(money(0), "$0.00");
  assert.equal(money(1234.5), "$1,234.50");
  assert.equal(money(0.00022), "$0.00022");
  assert.equal(money(-4.9), "-$4.90");
  assert.equal(money(null), "不限");
});

test("prices are shown per million tokens", () => {
  assert.equal(perMillion(2.5e-6), "$2.5");
  assert.equal(perMillion(null), "未定价");
});

test("a range covers today and every day before it", () => {
  const days = daysIn(lastDays(7, new Date(2027, 0, 3, 9)));
  assert.equal(days.length, 7);
  assert.equal(days[0], "2026-12-28");
  assert.equal(days.at(-1), "2027-01-03");
});

test("sessions are read from the login token and expire", () => {
  const session = parseSession(sessionFor(claims), 1_000_000);
  assert.equal(session?.userId, "u");
  assert.equal(session?.isAdmin, false);
  assert.equal(parseSession(sessionFor(claims), 2_000_000), null);
  assert.equal(parseSession("garbage"), null);
});

test("server errors are unwrapped from every shape", () => {
  assert.equal(errorMessage({ error: { message: "{'error': 'No access'}" } }), "No access");
  assert.equal(errorMessage({ detail: { error: "Gone" } }), "Gone");
  assert.equal(errorMessage({ detail: [{ msg: "too long" }, { msg: "required" }] }), "too long；required");
  assert.equal(errorMessage("plain"), "plain");
  assert.equal(translate("unknown words"), "unknown words");
});

test("generated passwords satisfy the policy", () => {
  for (let index = 0; index < 50; index++) assert(isStrongPassword(generatePassword()));
  assert(!isStrongPassword("short1!A"));
});
