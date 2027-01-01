import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { actions } from "@/lib/data";
import { currentSession, forgetSession } from "@/lib/session.ts";
import { Button, Notice, TextField } from "@/ui/basics";

const threads = Array.from({ length: 48 }, (_, index) => index);

export function SignedOutPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-rows-[88px_1fr] md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-1">
      <svg aria-hidden viewBox="0 0 480 900" preserveAspectRatio="none" className="bg-panel size-full">
        {threads.map((index) => (
          <rect key={index} x={index * 10 + 1.5} width={7} height={900} fill="var(--indigo)" opacity={1 - index / 52} />
        ))}
      </svg>
      <main className="flex items-start justify-center px-6 py-12 md:items-center">
        <div className="w-full max-w-sm">
          <h1 className="mb-6 text-2xl font-semibold">{title}</h1>
          {children}
        </div>
      </main>
    </div>
  );
}

export function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const navigate = useNavigate();
  const client = useQueryClient();
  const login = useMutation({
    mutationFn: async () => {
      forgetSession();
      await actions.login(email.trim(), password);
    },
    onSuccess: async () => {
      client.clear();
      const session = currentSession();
      if (!session) throw new Error("登录成功，但浏览器没有保存登录状态。请允许本站使用 Cookie。");
      await navigate({ to: session.mustChangePassword ? "/password" : session.isAdmin ? "/admin" : "/" });
    },
  });
  return (
    <SignedOutPage title="登录 Loom">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          login.mutate();
        }}
      >
        <TextField
          label="邮箱或管理员用户名"
          autoComplete="username"
          autoFocus
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <TextField
          label="密码"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {login.error ? <Notice tone="bad">{login.error.message}</Notice> : null}
        <Button type="submit" tone="primary" busy={login.isPending}>
          登录
        </Button>
        <p className="text-muted">忘记密码时，请联系管理员重设。</p>
      </form>
    </SignedOutPage>
  );
}
