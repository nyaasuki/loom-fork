import { z } from "zod";

const claimsSchema = z.object({
  key: z.string(),
  user_id: z.string().nullable(),
  user_email: z.string().nullish(),
  user_role: z.string(),
  exp: z.number(),
  password_reset_required: z.boolean().nullish(),
});

export type Session = {
  key: string;
  userId: string;
  email: string | null;
  isAdmin: boolean;
  mustChangePassword: boolean;
};

export function parseSession(token: string, now = Date.now()): Session | null {
  try {
    const payload = token.split(".")[1]?.replace(/-/g, "+").replace(/_/g, "/") ?? "";
    const bytes = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0));
    const claims = claimsSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
    if (claims.exp * 1000 <= now) return null;
    return {
      key: claims.key,
      userId: claims.user_id ?? "",
      email: claims.user_email ?? null,
      isAdmin: claims.user_role === "proxy_admin",
      mustChangePassword: claims.password_reset_required === true,
    };
  } catch {
    return null;
  }
}

/** LiteLLM's login sets this cookie for its own dashboard. Loom signs in the same way and reads the same cookie. */
export function currentSession(): Session | null {
  const token = document.cookie
    .split("; ")
    .find((pair) => pair.startsWith("token="))
    ?.slice("token=".length);
  return token ? parseSession(token) : null;
}

export function forgetSession(): void {
  document.cookie = "token=; path=/; max-age=0";
}
