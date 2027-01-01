import { keepPreviousData, type QueryKey, useQuery, type UseQueryOptions } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { PAGE_SIZE } from "@/lib/data";
import { count } from "@/lib/format";
import { Button, Notice } from "./basics";

export type Column<T> = {
  title: string;
  cell: (row: T) => ReactNode;
  numeric?: boolean;
};

export function Table<T>({
  rows,
  columns,
  rowKey,
  empty,
}: {
  rows: readonly T[] | undefined;
  columns: readonly Column<T>[];
  rowKey: (row: T) => string | number;
  empty: ReactNode;
}) {
  if (!rows) return <p className="text-muted border-line border-t py-10">正在加载…</p>;
  if (rows.length === 0) return <div className="text-muted border-line border-t py-10">{empty}</div>;
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-line text-muted border-b">
            {columns.map((column) => (
              <th
                key={column.title}
                scope="col"
                className={`py-2 pr-7 font-normal whitespace-nowrap last:pr-0 ${column.numeric ? "text-right" : ""}`}
              >
                {column.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-line hover:bg-panel/60 border-b">
              {columns.map((column) => (
                <td
                  key={column.title}
                  className={`h-11 py-1.5 pr-7 last:pr-0 ${column.numeric ? "text-right whitespace-nowrap" : ""}`}
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PagedTable<D, T>({
  query,
  page,
  onPage,
  rows,
  total,
  ...table
}: {
  query: UseQueryOptions<D, Error, D, any> & { queryKey: QueryKey };
  page: number;
  onPage: (page: number) => void;
  rows: (data: D) => readonly T[];
  total: (data: D) => number;
  columns: readonly Column<T>[];
  rowKey: (row: T) => string | number;
  empty: ReactNode;
}) {
  const { data, error, isPlaceholderData } = useQuery({ ...query, placeholderData: keepPreviousData });
  if (error) return <LoadError error={error} />;
  const all = data ? total(data) : 0;
  const pages = Math.max(1, Math.ceil(all / PAGE_SIZE));
  return (
    <div className={isPlaceholderData ? "opacity-60" : ""}>
      <Table rows={data && rows(data)} {...table} />
      {pages > 1 ? (
        <nav aria-label="分页" className="mt-3 flex items-center justify-between gap-3">
          <span className="text-muted">
            第 {page} 页，共 {pages} 页，{count(all)} 条
          </span>
          <span className="flex gap-2">
            <Button disabled={page <= 1} onClick={() => onPage(page - 1)}>
              上一页
            </Button>
            <Button disabled={page >= pages} onClick={() => onPage(page + 1)}>
              下一页
            </Button>
          </span>
        </nav>
      ) : null}
    </div>
  );
}

export function LoadError({ error }: { error: Error }) {
  return <Notice tone="bad">加载失败：{error.message}。刷新页面重试；如果一直失败，请查看代理日志。</Notice>;
}
