import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { type Overview, queries } from "@/lib/data";
import { count, money } from "@/lib/format";
import { Notice, Page } from "@/ui/basics";
import { LoadError } from "@/ui/table";
import { SpendTrend } from "../usage-parts";

export function AdminOverview() {
  const { data, error } = useQuery(queries.overview());
  return (
    <Page title="概览">
      {error ? <LoadError error={error} /> : null}
      <dl className="grid min-h-16 grid-cols-2 gap-x-8 gap-y-5 lg:grid-cols-4">
        {data ? (
          <>
            <Figure label="用户余额合计" value={money(data.available)} />
            <Figure label="累计花费" value={money(data.spend)} />
            <Figure label="用户" value={count(data.users)} note={`${count(data.unlimited_users)} 人不限额度`} />
            <Figure
              label={`余额低于 ${money(data.low_balance_threshold)}`}
              value={count(data.low_balance_users)}
              note={
                <Link to="/admin/users" className="text-indigo">
                  管理用户余额
                </Link>
              }
            />
          </>
        ) : null}
      </dl>
      {data ? <Gaps gaps={data.gaps} /> : null}
      <SpendTrend scope="all" withModels />
    </Page>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note?: ReactNode }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="text-2xl font-semibold">{value}</dd>
      {note ? <dd className="text-muted">{note}</dd> : null}
    </div>
  );
}

function Gaps({ gaps }: { gaps: Overview["gaps"] }) {
  const found = [
    gaps.ownerless_keys > 0 ? (
      <li key="keys">
        {count(gaps.ownerless_keys)} 个密钥没有绑定用户，花费不从任何人的余额扣除。
        <Link to="/admin/keys" className="ml-1 underline">
          查看密钥
        </Link>
      </li>
    ) : null,
    gaps.unpriced_models.length > 0 ? (
      <li key="models">
        {gaps.unpriced_models.join("、")} 没有价格，调用不扣余额。
        <Link to="/admin/models" className="ml-1 underline">
          设置价格
        </Link>
      </li>
    ) : null,
    gaps.team_keys_skip_balance ? (
      <li key="teams">
        团队密钥不受用户余额限制。在代理配置的 general_settings 里把 apply_user_budget_to_team_keys 设为 true。
      </li>
    ) : null,
  ].filter(Boolean);
  if (found.length === 0) return null;
  return (
    <Notice tone="warn">
      <p className="font-semibold">有请求不受余额控制</p>
      <ul className="mt-1 flex flex-col gap-1">{found}</ul>
    </Notice>
  );
}
