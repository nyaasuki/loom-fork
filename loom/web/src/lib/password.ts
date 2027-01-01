/** LiteLLM's default password policy. The server still has the last word. */
export const PASSWORD_HINT = "至少 12 位，包含大写字母、小写字母、数字和符号。";

const groups = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "!@#$%^&*-_"] as const;

export function isStrongPassword(password: string): boolean {
  return password.length >= 12 && [/[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/].every((rule) => rule.test(password));
}

function pick(alphabet: string): string {
  const limit = 256 - (256 % alphabet.length);
  for (;;) {
    const [byte = 0] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < limit) return alphabet.charAt(byte % alphabet.length);
  }
}

export function generatePassword(length = 16): string {
  const all = groups.join("");
  for (;;) {
    const password = Array.from({ length }, () => pick(all)).join("");
    if (isStrongPassword(password)) return password;
  }
}
