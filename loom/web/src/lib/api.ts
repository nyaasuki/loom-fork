import { z } from "zod";
import { currentSession, forgetSession } from "./session.ts";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Options = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  headers?: Record<string, string>;
};

/** LiteLLM wraps error text in several shapes, sometimes with a printed Python dict inside. */
export function errorMessage(body: unknown): string {
  if (typeof body === "string") return /^\{'error': ['"](.*)['"]\}$/s.exec(body)?.[1] ?? body;
  if (Array.isArray(body)) return body.map((item) => errorMessage(item?.msg ?? item)).join("；");
  if (body && typeof body === "object") {
    const { detail, error, message } = body as Record<string, unknown>;
    return errorMessage(detail ?? error ?? message ?? "请求失败");
  }
  return "请求失败";
}

const translations: readonly (readonly [RegExp, string])[] = [
  [/^Invalid credentials used to access UI/, "账号或密码不正确。"],
  [/balance is lower than the amount/, "扣减金额超过了可用余额。"],
  [/balance changed while this request ran/, "余额刚刚发生了变化，请确认后重试。"],
  [/no balance to clear/, "该用户没有可清零的余额。"],
  [/already limited by balance/, "该用户已经按余额限制。"],
  [/User with email .* already exists|user_email.*exists/i, "这个邮箱已经有账号了。"],
  [/key with alias .* already exists/i, "已经有同名的密钥，请换一个名称。"],
  [/Current password is incorrect/i, "当前密码不正确。"],
];

/** Falls back to the server's own words, which are more useful than a generic Chinese message. */
export const translate = (message: string) => translations.find(([known]) => known.test(message))?.[1] ?? message;

export async function request<T extends z.ZodType>(
  path: string,
  schema: T,
  options: Options = {},
): Promise<z.output<T>> {
  const query = Object.entries(options.query ?? {}).filter(([, value]) => value !== undefined && value !== "");
  const search = new URLSearchParams(query.map(([key, value]) => [key, String(value)])).toString();
  const session = currentSession();
  const response = await fetch(search ? `${path}?${search}` : path, {
    method: options.method ?? "GET",
    headers: {
      Accept: "application/json",
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(session ? { Authorization: `Bearer ${session.key}` } : {}),
      ...options.headers,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  const body = parseJson(text);
  if (response.ok) return schema.parse(body);
  const message = errorMessage(body) || `请求失败（${response.status}）`;
  if (response.status === 401 && session && isExpired(message)) {
    forgetSession();
    window.location.assign("/loom/login");
  }
  throw new ApiError(translate(message), response.status);
}

const isExpired = (message: string) => /expired|invalid proxy server token|token_not_found/i.test(message);

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
