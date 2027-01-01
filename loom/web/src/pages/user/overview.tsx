import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { queries } from "@/lib/data";
import { money } from "@/lib/format";
import { BalanceBand } from "@/ui/balance-band";
import { Notice, Page } from "@/ui/basics";
import { LoadError } from "@/ui/table";
import { SpendTrend } from "../usage-parts";

export function UserOverview() {
  const { data: me, error } = useQuery(queries.me());
  return (
    <Page title="概览">
      {error ? <LoadError error={error} /> : null}
      <section aria-label="余额" className="min-h-36">
        {me ? (
          <>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
              <p>
                <span className="text-muted">可用余额 </span>
                <strong className="text-3xl font-semibold">
                  {me.balance.limited ? money(me.balance.available) : "不限额度"}
                </strong>
              </p>
              <p className="text-muted">
                已用 {money(me.balance.spend)}
                {me.balance.limited ? `，累计额度 ${money(me.balance.granted)}` : ""}
                <Link to="/ledger" className="text-indigo ml-3">
                  查看流水
                </Link>
              </p>
            </div>
            <BalanceBand balance={me.balance} />
          </>
        ) : null}
      </section>
      {me ? <BalanceWarning available={me.balance.available} threshold={me.low_balance_threshold} /> : null}
      <SpendTrend scope="mine" />
    </Page>
  );
}

function BalanceWarning({ available, threshold }: { available: number | null; threshold: number }) {
  if (available === null || available >= threshold) return null;
  if (available <= 0) return <Notice tone="bad">余额已用完，新的请求会被拒绝。请联系管理员充值。</Notice>;
  return <Notice tone="warn">余额低于 {money(threshold)}，用完后请求会被拒绝。请联系管理员充值。</Notice>;
}
