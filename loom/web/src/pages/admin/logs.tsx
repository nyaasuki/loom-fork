import { getRouteApi } from "@tanstack/react-router";
import { Page } from "@/ui/basics";
import { RequestLog } from "../usage-parts";
import { UserFilter } from "./user-filter";

const route = getRouteApi("/shell/admin/logs");

export function AdminLogs() {
  const { user } = route.useSearch();
  return (
    <Page title="请求日志">
      {user ? <UserFilter user={user} to="/admin/logs" /> : null}
      <RequestLog key={user} userId={user} showUser />
    </Page>
  );
}
