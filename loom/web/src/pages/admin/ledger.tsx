import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { type LedgerEntry, queries } from "@/lib/data";
import { userLabel } from "@/lib/format";
import { Page } from "@/ui/basics";
import { type Column, PagedTable } from "@/ui/table";
import { ledgerColumns } from "../ledger-table";
import { UserFilter } from "./user-filter";

const route = getRouteApi("/shell/admin/ledger");

const columns: readonly Column<LedgerEntry>[] = [
  ...ledgerColumns.slice(0, 1),
  { title: "用户", cell: (entry) => entry.user_email ?? userLabel(entry.user_id) },
  ...ledgerColumns.slice(1),
  { title: "操作人", cell: (entry) => userLabel(entry.operator_id) },
];

export function AdminLedger() {
  const { user } = route.useSearch();
  const [page, setPage] = useState(1);
  return (
    <Page title="余额流水" lead="每次充值、扣减和限制变更都会留下记录，不能修改或删除。">
      {user ? <UserFilter user={user} to="/admin/ledger" /> : null}
      <PagedTable
        query={queries.ledger({ page, userId: user })}
        page={page}
        onPage={setPage}
        rows={(data) => data.items}
        total={(data) => data.total}
        rowKey={(entry) => entry.id}
        columns={columns}
        empty="还没有余额变动。"
      />
    </Page>
  );
}
