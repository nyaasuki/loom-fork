import { useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { actions } from "./lib/data";
import { userLabel } from "./lib/format";
import { currentSession, forgetSession } from "./lib/session.ts";

const userNav = [
  ["/", "概览"],
  ["/keys", "我的密钥"],
  ["/models", "模型与价格"],
  ["/usage", "用量与请求"],
  ["/ledger", "余额流水"],
  ["/account", "账户"],
] as const;

const adminNav = [
  ["/admin", "概览"],
  ["/admin/users", "用户与余额"],
  ["/admin/keys", "密钥"],
  ["/admin/models", "模型"],
  ["/admin/prices", "价格同步"],
  ["/admin/logs", "请求日志"],
  ["/admin/ledger", "余额流水"],
] as const;

const quiet = "text-muted hover:text-ink rounded px-2 py-1.5 text-left";

export function Shell() {
  const session = currentSession();
  const inAdmin = useLocation({ select: (location) => location.pathname.startsWith("/admin") });
  const nav = inAdmin ? adminNav : userNav;
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[208px_minmax(0,1fr)]">
      <aside className="bg-panel md:border-line flex flex-col gap-3 p-3 md:sticky md:top-0 md:h-dvh md:border-r md:p-4">
        <div className="flex items-center gap-2.5 px-2">
          <img src="/loom/icon.svg" alt="" className="size-6" />
          <span className="text-[17px] font-semibold">Loom</span>
          <span className="ml-auto flex md:hidden">
            <ThemeToggle />
            <SignOut />
          </span>
        </div>
        {session?.isAdmin ? (
          <div className="border-line bg-surface grid grid-cols-2 rounded-md border p-0.5 text-center">
            <Link to="/admin" className={`rounded py-1 ${inAdmin ? "bg-indigo-soft text-indigo font-medium" : ""}`}>
              管理员
            </Link>
            <Link to="/" className={`rounded py-1 ${inAdmin ? "" : "bg-indigo-soft text-indigo font-medium"}`}>
              个人
            </Link>
          </div>
        ) : null}
        <nav aria-label="主导航" className="-mx-3 flex gap-1 overflow-x-auto px-3 md:mx-0 md:flex-col md:px-0">
          {nav.map(([to, text]) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === "/" || to === "/admin", includeSearch: false }}
              className="hover:bg-surface rounded-md px-2.5 py-2 whitespace-nowrap"
              activeProps={{ className: "bg-surface text-indigo font-semibold", "aria-current": "page" }}
            >
              {text}
            </Link>
          ))}
        </nav>
        <div className="mt-auto hidden flex-col md:flex">
          <span className="truncate px-2 py-1.5" title={session?.email ?? session?.userId}>
            {session?.email ?? userLabel(session?.userId ?? null)}
          </span>
          <ThemeToggle />
          <SignOut />
        </div>
      </aside>
      <main className="mx-auto w-full max-w-[1240px] min-w-0 px-4 py-6 md:px-8 md:py-7">
        <Outlet />
      </main>
    </div>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className={quiet}
      onClick={() => {
        document.documentElement.dataset.theme = next;
        localStorage.setItem("loom-theme", next);
        setTheme(next);
      }}
    >
      {next === "dark" ? "切换到深色" : "切换到浅色"}
    </button>
  );
}

function SignOut() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className={quiet}
      onClick={async () => {
        await actions.logout().catch(() => undefined);
        forgetSession();
        client.clear();
        await navigate({ to: "/login" });
      }}
    >
      退出登录
    </button>
  );
}
