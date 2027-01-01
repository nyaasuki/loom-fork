/** Spend and request views shared by both consoles. */
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { type Activity, type LogRow, queries } from "@/lib/data";
import { count, lastDays, money, type Range, userLabel, when } from "@/lib/format";
import { Badge, Section, Segmented, Select } from "@/ui/basics";
import { SpendChart } from "@/ui/spend-chart";
import { type Column, LoadError, PagedTable, Table } from "@/ui/table";

const spans = [
  ["7", "7 天"],
  ["30", "30 天"],
  ["90", "90 天"],
] as const;
type Span = (typeof spans)[number][0];

const total = (activity: Activity, field: "spend" | "api_requests" | "total_tokens") =>
  activity.results.reduce((sum, day) => sum + day.metrics[field], 0);

export function SpendTrend({ scope, withModels = false }: { scope: "mine" | "all"; withModels?: boolean }) {
  const [span, setSpan] = useState<Span>("30");
  const range = useMemo(() => lastDays(Number(span)), [span]);
  const { data, error } = useQuery(queries.activity(scope, range));
  return (
    <>
      <Section
        title="每日花费"
        actions={<Segmented label="时间范围" value={span} options={spans} onChange={setSpan} />}
      >
        {error ? <LoadError error={error} /> : null}
        {data ? (
          <>
            <p className="text-muted">
              共花费 {money(total(data, "spend"))}，{count(total(data, "api_requests"))} 次请求，
              {count(total(data, "total_tokens"))} tokens
            </p>
            <SpendChart activity={data} range={range} />
          </>
        ) : error ? null : (
          <div className="bg-panel h-56 rounded-md" />
        )}
      </Section>
      {withModels ? (
        <Section title="按模型">
          <ModelSpend activity={data} />
        </Section>
      ) : null}
    </>
  );
}

type ModelTotal = { name: string; spend: number; requests: number; tokens: number };

export function spendByModel(activity: Activity): ModelTotal[] {
  const totals = new Map<string, ModelTotal>();
  for (const day of activity.results) {
    for (const [name, { metrics }] of Object.entries(day.breakdown.model_groups ?? {})) {
      const before = totals.get(name) ?? { name, spend: 0, requests: 0, tokens: 0 };
      totals.set(name, {
        name,
        spend: before.spend + metrics.spend,
        requests: before.requests + metrics.api_requests,
        tokens: before.tokens + metrics.total_tokens,
      });
    }
  }
  return [...totals.values()].sort((a, b) => b.spend - a.spend || b.requests - a.requests);
}

function ModelSpend({ activity }: { activity: Activity | undefined }) {
  return (
    <Table
      rows={activity && spendByModel(activity)}
      rowKey={(model) => model.name}
      empty="这段时间没有请求。"
      columns={[
        { title: "模型", cell: (model) => model.name || "未知模型" },
        { title: "请求", numeric: true, cell: (model) => count(model.requests) },
        { title: "Tokens", numeric: true, cell: (model) => count(model.tokens) },
        { title: "花费", numeric: true, cell: (model) => money(model.spend) },
      ]}
    />
  );
}

const failed = (row: LogRow) => (row.status ?? row.metadata?.status) === "failure";

const logColumns: readonly Column<LogRow>[] = [
  { title: "时间", cell: (row) => <span className="whitespace-nowrap">{when(row.startTime)}</span> },
  { title: "模型", cell: (row) => row.model_group || row.model || "未知模型" },
  { title: "密钥", cell: (row) => row.metadata?.user_api_key_alias ?? "未命名" },
  { title: "状态", cell: (row) => (failed(row) ? <Badge tone="bad">失败</Badge> : <Badge tone="good">成功</Badge>) },
  { title: "输入", numeric: true, cell: (row) => count(row.prompt_tokens) },
  { title: "输出", numeric: true, cell: (row) => count(row.completion_tokens) },
  {
    title: "耗时",
    numeric: true,
    cell: (row) =>
      row.endTime ? `${((Date.parse(row.endTime) - Date.parse(row.startTime)) / 1000).toFixed(1)} 秒` : "未知",
  },
  { title: "花费", numeric: true, cell: (row) => money(row.spend) },
];

const userColumn: Column<LogRow> = { title: "用户", cell: (row) => userLabel(row.user) || "未绑定" };

export function RequestLog({ userId, showUser = false }: { userId?: string; showUser?: boolean }) {
  const [page, setPage] = useState(1);
  const [span, setSpan] = useState<Span>("7");
  const [status, setStatus] = useState("all");
  const range: Range = useMemo(() => lastDays(Number(span)), [span]);
  const columns = showUser ? [...logColumns.slice(0, 1), userColumn, ...logColumns.slice(1)] : logColumns;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Segmented
          label="时间范围"
          value={span}
          options={spans}
          onChange={(next) => {
            setSpan(next);
            setPage(1);
          }}
        />
        <Select
          aria-label="状态"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
        >
          <option value="all">全部状态</option>
          <option value="failed">只看失败</option>
        </Select>
      </div>
      <PagedTable
        query={queries.logs({ page, range, userId, failed: status === "failed" })}
        page={page}
        onPage={setPage}
        rows={(data) => data.data}
        total={(data) => data.total}
        rowKey={(row) => row.request_id}
        columns={columns}
        empty="没有符合条件的请求。"
      />
    </div>
  );
}
