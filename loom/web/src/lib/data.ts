/** Every endpoint the console uses. Responses are checked here, so an upstream change fails in one visible place. */
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { request } from "./api";
import { dayKey, type Range } from "./format";

const num = z
  .number()
  .nullish()
  .transform((value) => value ?? null);
const text = z
  .string()
  .nullish()
  .transform((value) => value ?? null);
const anything = z.unknown();

const balanceSchema = z.object({
  limited: z.boolean(),
  granted: z.number().nullable(),
  spend: z.number(),
  available: z.number().nullable(),
});
export type Balance = z.output<typeof balanceSchema>;

const ledgerSchema = z.object({
  total: z.number(),
  items: z.array(
    z.object({
      id: z.number(),
      user_id: z.string(),
      user_email: text,
      kind: z.enum(["topup", "deduct", "clear", "limit", "unlimit"]),
      amount: z.number(),
      balance_after: z.number().nullable(),
      note: z.string(),
      operator_id: text,
      created_at: z.string(),
    }),
  ),
});
export type LedgerEntry = z.output<typeof ledgerSchema>["items"][number];

const keySchema = z.object({
  token: z.string(),
  key_name: text,
  key_alias: text,
  user_id: text,
  team_id: text,
  spend: z.number(),
  max_budget: num,
  models: z.array(z.string()).nullish(),
  expires: text,
  blocked: z.boolean().nullish(),
  created_at: text,
  last_active: text,
});
export type Key = z.output<typeof keySchema>;

const keysSchema = z.object({ keys: z.array(keySchema), total_count: z.number().nullish() });

const metricsSchema = z.object({
  spend: z.number(),
  total_tokens: z.number(),
  api_requests: z.number(),
  failed_requests: z.number(),
});

const activitySchema = z.object({
  results: z.array(
    z.object({
      date: z.string(),
      metrics: metricsSchema,
      breakdown: z.object({
        model_groups: z.record(z.string(), z.object({ metrics: metricsSchema })).nullish(),
      }),
    }),
  ),
});
export type Activity = z.output<typeof activitySchema>;

const logsSchema = z.object({
  total: z.number(),
  data: z.array(
    z.object({
      request_id: z.string(),
      spend: z.number(),
      prompt_tokens: z.number(),
      completion_tokens: z.number(),
      startTime: z.string(),
      endTime: text,
      model: text,
      model_group: text,
      user: text,
      status: text,
      metadata: z.object({ user_api_key_alias: text, status: text }).nullish(),
    }),
  ),
});
export type LogRow = z.output<typeof logsSchema>["data"][number];

const modelGroupsSchema = z.object({
  data: z.array(
    z.object({
      model_group: z.string(),
      providers: z.array(z.string()),
      mode: text,
      max_input_tokens: num,
      input_cost_per_token: num,
      output_cost_per_token: num,
    }),
  ),
});
export type ModelGroup = z.output<typeof modelGroupsSchema>["data"][number];

const modelSchema = z.object({
  id: z.string(),
  name: z.string(),
  target: text,
  provider: text,
  price_key: text,
  editable: z.boolean(),
  priced: z.boolean(),
  input: num,
  output: num,
  cache_read: num,
  cache_write: num,
});
export type Model = z.output<typeof modelSchema>;

const usersSchema = z.object({
  total: z.number(),
  items: z.array(
    z.object({
      user_id: z.string(),
      user_email: text,
      user_alias: text,
      user_role: text,
      created_at: text,
      spend: z.number(),
      max_budget: num,
      available: num,
      key_count: z.number(),
    }),
  ),
});
export type User = z.output<typeof usersSchema>["items"][number];

const overviewSchema = z.object({
  users: z.number(),
  unlimited_users: z.number(),
  low_balance_users: z.number(),
  available: z.number(),
  spend: z.number(),
  low_balance_threshold: z.number(),
  gaps: z.object({
    team_keys_skip_balance: z.boolean(),
    ownerless_keys: z.number(),
    unpriced_models: z.array(z.string()),
  }),
});
export type Overview = z.output<typeof overviewSchema>;

const priceStatusSchema = z.object({
  source: z.object({
    source: z.string(),
    url: text,
    fallback_reason: text,
    loaded_at: text,
    model_count: z.number(),
  }),
  schedule: z.object({ scheduled: z.boolean(), interval_hours: num, last_run: text, next_run: text }),
  recorded: z.object({ recorded_at: z.string() }).nullable(),
});

const priceChangesSchema = z.object({
  total: z.number(),
  items: z.array(
    z.object({
      id: z.number(),
      model: z.string(),
      provider: z.string(),
      old_input: num,
      new_input: num,
      old_output: num,
      new_output: num,
      old_cache_read: num,
      new_cache_read: num,
      old_cache_write: num,
      new_cache_write: num,
      detected_at: z.string(),
    }),
  ),
});
export type PriceChange = z.output<typeof priceChangesSchema>["items"][number];

const meSchema = z.object({
  user_id: z.string(),
  email: text,
  alias: text,
  role: text,
  low_balance_threshold: z.number(),
  balance: balanceSchema,
});

export const PAGE_SIZE = 20;

const utc = (date: Date) => date.toISOString().slice(0, 19).replace("T", " ");

export const queries = {
  me: () =>
    queryOptions({ queryKey: ["me"], queryFn: () => request("/loom/api/me", meSchema), refetchInterval: 30_000 }),
  myLedger: (page: number) =>
    queryOptions({
      queryKey: ["ledger", "me", page],
      queryFn: () => request("/loom/api/me/ledger", ledgerSchema, { query: { page, page_size: PAGE_SIZE } }),
    }),
  keys: (filter: { page: number; userId?: string; search?: string }) =>
    queryOptions({
      queryKey: ["keys", filter],
      queryFn: () =>
        request("/key/list", keysSchema, {
          query: {
            page: filter.page,
            size: PAGE_SIZE,
            return_full_object: true,
            user_id: filter.userId,
            search: filter.search,
            sort_by: "created_at",
            sort_order: "desc",
          },
        }),
    }),
  activity: (scope: "mine" | "all", range: Range) =>
    queryOptions({
      queryKey: ["activity", scope, dayKey(range.from), dayKey(range.to)],
      queryFn: () =>
        request("/user/daily/activity/aggregated", activitySchema, {
          query: {
            start_date: dayKey(range.from),
            end_date: dayKey(range.to),
            timezone: new Date().getTimezoneOffset(),
          },
        }),
    }),
  logs: (filter: { page: number; range: Range; userId?: string; model?: string; failed?: boolean }) =>
    queryOptions({
      queryKey: ["logs", filter],
      queryFn: () =>
        request("/spend/logs/v2", logsSchema, {
          query: {
            page: filter.page,
            page_size: PAGE_SIZE,
            start_date: utc(filter.range.from),
            end_date: utc(filter.range.to),
            user_id: filter.userId,
            model: filter.model,
            status_filter: filter.failed ? "failure" : undefined,
          },
        }),
    }),
  modelGroups: () =>
    queryOptions({ queryKey: ["model-groups"], queryFn: () => request("/model_group/info", modelGroupsSchema) }),
  overview: () =>
    queryOptions({ queryKey: ["overview"], queryFn: () => request("/loom/api/admin/overview", overviewSchema) }),
  users: (filter: { page: number; search?: string; show: "all" | "low" | "unlimited" }) =>
    queryOptions({
      queryKey: ["users", filter],
      queryFn: () => request("/loom/api/admin/users", usersSchema, { query: { ...filter, page_size: PAGE_SIZE } }),
    }),
  ledger: (filter: { page: number; userId?: string }) =>
    queryOptions({
      queryKey: ["ledger", "all", filter],
      queryFn: () =>
        request("/loom/api/admin/ledger", ledgerSchema, {
          query: { page: filter.page, page_size: PAGE_SIZE, user_id: filter.userId },
        }),
    }),
  models: () =>
    queryOptions({
      queryKey: ["models"],
      queryFn: async () => (await request("/loom/api/admin/models", z.object({ items: z.array(modelSchema) }))).items,
    }),
  priceStatus: () =>
    queryOptions({
      queryKey: ["prices", "status"],
      queryFn: () => request("/loom/api/admin/prices/status", priceStatusSchema),
    }),
  priceChanges: (scope: "mine" | "all", page: number) =>
    queryOptions({
      queryKey: ["prices", "changes", scope, page],
      queryFn: () =>
        request("/loom/api/admin/prices/changes", priceChangesSchema, { query: { scope, page, page_size: PAGE_SIZE } }),
    }),
};

export const actions = {
  login: (username: string, password: string) =>
    request("/v2/login", z.object({ token: z.string() }), { method: "POST", body: { username, password } }),
  logout: () => request("/session/logout", anything, { method: "POST" }),
  changePassword: (current_password: string, new_password: string) =>
    request("/user/password/change", anything, { method: "POST", body: { current_password, new_password } }),
  createKey: (key: { key_alias: string; max_budget?: number; duration?: string; models: string[]; user_id?: string }) =>
    request("/key/generate", z.object({ key: z.string() }), { method: "POST", body: key }),
  deleteKey: (token: string) => request("/key/delete", anything, { method: "POST", body: { keys: [token] } }),
  setKeyBlocked: (token: string, blocked: boolean) =>
    request(blocked ? "/key/block" : "/key/unblock", anything, { method: "POST", body: { key: token } }),
  createUser: (user: { user_email: string; user_alias?: string; user_role: string; max_budget: number | null }) =>
    request("/user/new", z.object({ user_id: z.string() }), {
      method: "POST",
      body: { ...user, auto_create_key: false },
    }),
  updateUser: (user: { user_id: string; password?: string; user_role?: string }) =>
    request("/user/update", anything, { method: "POST", body: user }),
  deleteUser: (user_id: string) => request("/user/delete", anything, { method: "POST", body: { user_ids: [user_id] } }),
  changeBalance: (change: { user_id: string; kind: string; amount: string; note: string }, idempotencyKey: string) =>
    request("/loom/api/admin/balance", anything, {
      method: "POST",
      body: change,
      headers: { "Idempotency-Key": idempotencyKey },
    }),
  saveThreshold: (low_balance_threshold: number) =>
    request("/loom/api/admin/settings", anything, { method: "PUT", body: { low_balance_threshold } }),
  syncPrices: () =>
    request("/loom/api/admin/prices/sync", z.object({ changed: z.number(), models: z.number() }), { method: "POST" }),
  schedulePrices: (hours: number | null) =>
    request("/loom/api/admin/prices/schedule", anything, { method: "PUT", body: { hours } }),
  createModel: (model: { model_name: string; litellm_params: Record<string, unknown> }) =>
    request("/model/new", anything, { method: "POST", body: { ...model, model_info: {} } }),
  setModelPrice: (id: string, input: number, output: number) =>
    request(`/model/${encodeURIComponent(id)}/update`, anything, {
      method: "PATCH",
      body: { litellm_params: { input_cost_per_token: input, output_cost_per_token: output } },
    }),
  deleteModel: (id: string) => request("/model/delete", anything, { method: "POST", body: { id } }),
};
