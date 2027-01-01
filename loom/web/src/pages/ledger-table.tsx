import type { Column } from "@/ui/table";
import type { LedgerEntry } from "@/lib/data";
import { money, when } from "@/lib/format";

const kinds: Record<LedgerEntry["kind"], string> = {
  topup: "充值",
  deduct: "扣减",
  clear: "清零",
  limit: "改为按余额限制",
  unlimit: "改为不限额度",
};

function Amount({ entry }: { entry: LedgerEntry }) {
  if (entry.kind === "topup") return <span className="text-fern">+{money(entry.amount)}</span>;
  if (entry.kind === "deduct" || entry.kind === "clear")
    return <span className="text-madder">{money(entry.amount)}</span>;
  return <span className="text-muted">无变动</span>;
}

export const ledgerColumns: readonly Column<LedgerEntry>[] = [
  { title: "时间", cell: (entry) => <span className="whitespace-nowrap">{when(entry.created_at)}</span> },
  { title: "类型", cell: (entry) => <span className="whitespace-nowrap">{kinds[entry.kind]}</span> },
  { title: "金额", numeric: true, cell: (entry) => <Amount entry={entry} /> },
  { title: "变动后余额", numeric: true, cell: (entry) => money(entry.balance_after) },
  { title: "备注", cell: (entry) => entry.note || <span className="text-muted">无</span> },
];
