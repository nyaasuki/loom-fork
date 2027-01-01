import { useState } from "react";
import { queries } from "@/lib/data";
import { Page } from "@/ui/basics";
import { PagedTable } from "@/ui/table";
import { ledgerColumns } from "../ledger-table";

export function UserLedger() {
  const [page, setPage] = useState(1);
  return (
    <Page title="余额流水" lead="这里记录充值和调整。每次调用的花费在“用量与请求”里。">
      <PagedTable
        query={queries.myLedger(page)}
        page={page}
        onPage={setPage}
        rows={(data) => data.items}
        total={(data) => data.total}
        rowKey={(entry) => entry.id}
        columns={ledgerColumns}
        empty="还没有余额变动。管理员充值后会显示在这里。"
      />
    </Page>
  );
}
