import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent as lazy,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { currentSession } from "./lib/session.ts";
import { Login } from "./pages/login";
import { Shell } from "./shell";

const root = createRootRoute({ component: Outlet });

const login = createRoute({ getParentRoute: () => root, path: "/login", component: Login });

const firstPassword = createRoute({
  getParentRoute: () => root,
  path: "/password",
  beforeLoad: () => {
    if (!currentSession()) throw redirect({ to: "/login" });
  },
  component: lazy(() => import("./pages/first-password"), "FirstPassword"),
});

const shell = createRoute({
  getParentRoute: () => root,
  id: "shell",
  beforeLoad: () => {
    const session = currentSession();
    if (!session) throw redirect({ to: "/login" });
    if (session.mustChangePassword) throw redirect({ to: "/password" });
  },
  component: Shell,
});

const user = <P extends string>(path: P) => ({ getParentRoute: () => shell, path }) as const;

const userPages = [
  createRoute({ ...user("/"), component: lazy(() => import("./pages/user/overview"), "UserOverview") }),
  createRoute({ ...user("/keys"), component: lazy(() => import("./pages/user/keys"), "UserKeys") }),
  createRoute({ ...user("/models"), component: lazy(() => import("./pages/user/models"), "UserModels") }),
  createRoute({ ...user("/usage"), component: lazy(() => import("./pages/user/usage"), "UserUsage") }),
  createRoute({ ...user("/ledger"), component: lazy(() => import("./pages/user/ledger"), "UserLedger") }),
  createRoute({ ...user("/account"), component: lazy(() => import("./pages/user/account"), "Account") }),
] as const;

const admin = createRoute({
  getParentRoute: () => shell,
  path: "/admin",
  beforeLoad: () => {
    if (!currentSession()?.isAdmin) throw redirect({ to: "/" });
  },
  component: Outlet,
});

const page = <P extends string>(path: P) => ({ getParentRoute: () => admin, path }) as const;

const forUser = (search: Record<string, unknown>): { user?: string } =>
  typeof search.user === "string" && search.user ? { user: search.user } : {};

const adminPages = [
  createRoute({ ...page("/"), component: lazy(() => import("./pages/admin/overview"), "AdminOverview") }),
  createRoute({ ...page("/users"), component: lazy(() => import("./pages/admin/users"), "Users") }),
  createRoute({
    ...page("/keys"),
    validateSearch: forUser,
    component: lazy(() => import("./pages/admin/keys"), "AdminKeys"),
  }),
  createRoute({ ...page("/models"), component: lazy(() => import("./pages/admin/models"), "AdminModels") }),
  createRoute({ ...page("/prices"), component: lazy(() => import("./pages/admin/prices"), "Prices") }),
  createRoute({
    ...page("/logs"),
    validateSearch: forUser,
    component: lazy(() => import("./pages/admin/logs"), "AdminLogs"),
  }),
  createRoute({
    ...page("/ledger"),
    validateSearch: forUser,
    component: lazy(() => import("./pages/admin/ledger"), "AdminLedger"),
  }),
] as const;

const notFound = () => <p className="p-8">没有这个页面。请从左侧导航重新进入。</p>;

export const router = createRouter({
  routeTree: root.addChildren([
    login,
    firstPassword,
    shell.addChildren([...userPages, admin.addChildren([...adminPages])]),
  ]),
  basepath: "/loom",
  defaultPreload: "intent",
  defaultNotFoundComponent: notFound,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
