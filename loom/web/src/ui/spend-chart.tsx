import { useState } from "react";
import type { Activity } from "@/lib/data";
import { count, daysIn, money, type Range } from "@/lib/format";
import { Table } from "./table";

const EMPTY = { spend: 0, total_tokens: 0, api_requests: 0, failed_requests: 0 };

function niceCeiling(value: number): number {
  if (value <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 5, 10].find((step) => step * unit >= value) ?? 10) * unit;
}

export function SpendChart({ activity, range }: { activity: Activity; range: Range }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const byDay = new Map(activity.results.map((day) => [day.date, day.metrics]));
  const days = daysIn(range).map((date) => ({ date, ...(byDay.get(date) ?? EMPTY) }));
  const top = niceCeiling(Math.max(...days.map((day) => day.spend)));
  const active = hovered === null ? undefined : days[hovered];
  return (
    <div>
      <div className="flex gap-3">
        <div aria-hidden className="text-muted flex h-44 flex-col justify-between text-right text-[13px] leading-none">
          <span>{money(top)}</span>
          <span>{money(top / 2)}</span>
          <span>$0</span>
        </div>
        <div className="relative min-w-0 flex-1" onPointerLeave={() => setHovered(null)}>
          <div aria-hidden className="border-line absolute inset-x-0 top-1.5 h-[calc(100%-2rem)] border-y">
            <div className="border-line absolute inset-x-0 top-1/2 border-t" />
          </div>
          <div role="img" aria-label="每日花费柱状图，数据见下方表格" className="relative flex h-44 items-end py-1.5">
            {days.map((day, index) => (
              <div
                key={day.date}
                onPointerEnter={() => setHovered(index)}
                className="flex h-full min-w-0 flex-1 items-end justify-center px-px"
              >
                <div
                  className={`bg-indigo w-full max-w-7 rounded-t ${hovered !== null && hovered !== index ? "opacity-45" : ""}`}
                  style={{ height: `${(day.spend / top) * 100}%`, minHeight: day.spend > 0 ? 2 : 0 }}
                />
              </div>
            ))}
          </div>
          <div aria-hidden className="text-muted flex justify-between text-[13px]">
            <span>{days[0]?.date.slice(5)}</span>
            <span>{days.at(-1)?.date.slice(5)}</span>
          </div>
          {active && hovered !== null ? (
            <div
              className="border-line bg-raised pointer-events-none absolute top-0 z-10 rounded-md border px-3 py-2 whitespace-nowrap shadow-md"
              style={
                hovered < days.length / 2
                  ? { left: `${((hovered + 1) / days.length) * 100}%` }
                  : { right: `${((days.length - hovered) / days.length) * 100}%` }
              }
            >
              <div className="text-muted">{active.date}</div>
              <div className="font-semibold">{money(active.spend)}</div>
              <div>
                {count(active.api_requests)} 次请求，{count(active.total_tokens)} tokens
              </div>
            </div>
          ) : null}
        </div>
      </div>
      <details className="mt-3">
        <summary className="text-indigo w-fit">查看每日数据</summary>
        <div className="mt-2 max-h-80 overflow-y-auto">
          <Table
            rows={days.toReversed()}
            rowKey={(day) => day.date}
            empty="这段时间没有数据。"
            columns={[
              { title: "日期", cell: (day) => day.date },
              { title: "花费", numeric: true, cell: (day) => money(day.spend) },
              { title: "请求", numeric: true, cell: (day) => count(day.api_requests) },
              { title: "失败", numeric: true, cell: (day) => count(day.failed_requests) },
              { title: "Tokens", numeric: true, cell: (day) => count(day.total_tokens) },
            ]}
          />
        </div>
      </details>
    </div>
  );
}
