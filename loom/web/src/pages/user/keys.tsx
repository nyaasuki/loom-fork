import { useState } from "react";
import { type Key, queries } from "@/lib/data";
import { currentSession } from "@/lib/session.ts";
import { Button, Page } from "@/ui/basics";
import { PagedTable } from "@/ui/table";
import { CreateKey, DeleteKey, keyDetails, keyName } from "../key-parts";

export function UserKeys() {
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Key | null>(null);
  const userId = currentSession()?.userId;
  return (
    <Page
      title="我的密钥"
      lead="应用使用密钥调用模型，所有密钥共用你的余额。"
      actions={
        <Button tone="primary" onClick={() => setCreating(true)}>
          创建密钥
        </Button>
      }
    >
      <PagedTable
        query={queries.keys({ page, userId })}
        page={page}
        onPage={setPage}
        rows={(data) => data.keys}
        total={(data) => data.total_count ?? 0}
        rowKey={(item) => item.token}
        empty="还没有密钥。创建一个，就可以开始调用模型。"
        columns={[
          keyName,
          ...keyDetails,
          {
            title: "操作",
            numeric: true,
            cell: (item) => (
              <Button tone="quiet" onClick={() => setDeleting(item)}>
                删除
              </Button>
            ),
          },
        ]}
      />
      {creating ? <CreateKey onClose={() => setCreating(false)} /> : null}
      {deleting ? <DeleteKey target={deleting} onClose={() => setDeleting(null)} /> : null}
    </Page>
  );
}
