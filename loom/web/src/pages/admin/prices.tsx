import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { actions, type PriceChange, queries } from "@/lib/data";
import { count, perMillion, when } from "@/lib/format";
import { Button, Notice, Page, Section, Segmented, Select } from "@/ui/basics";
import { type Column, LoadError, PagedTable } from "@/ui/table";
import { useToast } from "@/ui/toast";

const scopes = [
  ["mine", "在用的模型"],
  ["all", "全部模型"],
] as const;

const intervals = [1, 6, 12, 24, 168] as const;
function intervalText(hours: number): string {
  if (hours === 1) return "每小时";
  if (hours === 24) return "每天";
  if (hours === 168) return "每周";
  return hours % 24 === 0 ? `每 ${hours / 24} 天` : `每 ${hours} 小时`;
}

export function Prices() {
  const { data, error } = useQuery(queries.priceStatus());
  const [scope, setScope] = useState<(typeof scopes)[number][0]>("mine");
  const [page, setPage] = useState(1);
  const client = useQueryClient();
  const toast = useToast();
  const sync = useMutation({
    mutationFn: actions.syncPrices,
    onSuccess: async ({ changed, models }) => {
      await client.invalidateQueries();
      toast(changed ? `已同步，${count(changed)} 个模型的价格有变化` : `已同步 ${count(models)} 个模型，价格没有变化`);
    },
  });
  const schedule = useMutation({
    mutationFn: actions.schedulePrices,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["prices"] });
      toast("同步周期已保存");
    },
  });
  const failure = error ?? sync.error ?? schedule.error;
  const hours = data?.schedule.scheduled ? data.schedule.interval_hours : null;
  const options = hours === null || intervals.some((value) => value === hours) ? intervals : [hours, ...intervals];
  return (
    <Page
      title="价格同步"
      lead="从 LiteLLM 官方价格表更新模型价格。单独设置过价格的模型不受影响。"
      actions={
        <Button tone="primary" busy={sync.isPending} onClick={() => sync.mutate()}>
          立即同步
        </Button>
      }
    >
      {failure ? <LoadError error={failure} /> : null}
      {data && data.source.source !== "remote" ? (
        <Notice tone="warn">
          没有下载到最新价格，正在使用安装包自带的价格表。
          {data.source.fallback_reason ? `原因：${data.source.fallback_reason}` : ""}
        </Notice>
      ) : null}
      <dl className="grid min-h-14 grid-cols-2 gap-x-8 gap-y-4 lg:grid-cols-4">
        <div>
          <dt className="text-muted mb-1">
            <label htmlFor="interval">自动同步</label>
          </dt>
          <dd>
            <Select
              id="interval"
              disabled={!data || schedule.isPending}
              value={hours ?? ""}
              onChange={(event) => schedule.mutate(event.target.value ? Number(event.target.value) : null)}
            >
              <option value="">已关闭</option>
              {options.map((value) => (
                <option key={value} value={value}>
                  {intervalText(value)}
                </option>
              ))}
            </Select>
          </dd>
        </div>
        <Fact label="上次同步" value={data ? when(data.source.loaded_at) : ""} />
        <Fact label="下次同步" value={data ? (hours === null ? "不自动同步" : when(data.schedule.next_run)) : ""} />
        <Fact label="价格表里的模型" value={data ? count(data.source.model_count) : ""} />
      </dl>
      <Section
        title="价格变化"
        actions={
          <Segmented
            label="范围"
            value={scope}
            options={scopes}
            onChange={(next) => {
              setScope(next);
              setPage(1);
            }}
          />
        }
      >
        <PagedTable
          query={queries.priceChanges(scope, page)}
          page={page}
          onPage={setPage}
          rows={(changes) => changes.items}
          total={(changes) => changes.total}
          rowKey={(change) => change.id}
          columns={changeColumns}
          empty="还没有价格变化。同步发现变化后会记录在这里。"
        />
      </Section>
    </Page>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted mb-1">{label}</dt>
      <dd className="leading-9 font-medium">{value}</dd>
    </div>
  );
}

function Shift({ before, after }: { before: number | null; after: number | null }) {
  if (before === after) return <span className="text-muted">{perMillion(after)}</span>;
  const rise = (after ?? 0) > (before ?? 0);
  return (
    <span>
      <span className="text-muted line-through">{perMillion(before)}</span>{" "}
      <span className={`font-medium ${rise ? "text-madder" : "text-fern"}`}>{perMillion(after)}</span>
    </span>
  );
}

const changeColumns: readonly Column<PriceChange>[] = [
  { title: "发现时间", cell: (change) => <span className="whitespace-nowrap">{when(change.detected_at)}</span> },
  { title: "模型", cell: (change) => <span className="font-medium">{change.model}</span> },
  { title: "输入", numeric: true, cell: (change) => <Shift before={change.old_input} after={change.new_input} /> },
  { title: "输出", numeric: true, cell: (change) => <Shift before={change.old_output} after={change.new_output} /> },
  {
    title: "缓存读取",
    numeric: true,
    cell: (change) => <Shift before={change.old_cache_read} after={change.new_cache_read} />,
  },
  {
    title: "缓存写入",
    numeric: true,
    cell: (change) => <Shift before={change.old_cache_write} after={change.new_cache_write} />,
  },
];
