/** Key creation and removal shared by both consoles. */
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { actions, type Key, queries } from "@/lib/data";
import { money, when } from "@/lib/format";
import { Badge, Button, Field, Select, TextField } from "@/ui/basics";
import { CopyField, Dialog, FormDialog } from "@/ui/dialog";
import type { Column } from "@/ui/table";

const lifetimes = [
  ["", "永不过期"],
  ["30d", "30 天"],
  ["90d", "90 天"],
  ["365d", "1 年"],
] as const;

export function CreateKey({ userId, owner, onClose }: { userId?: string; owner?: ReactNode; onClose: () => void }) {
  const [name, setName] = useState("");
  const [cap, setCap] = useState("");
  const [lifetime, setLifetime] = useState("");
  const [models, setModels] = useState<readonly string[]>([]);
  const [created, setCreated] = useState<string | null>(null);
  const available = useQuery(queries.modelGroups());

  if (created) {
    return (
      <Dialog title="密钥已创建" onClose={onClose}>
        <div className="flex flex-col gap-4">
          <p>密钥只显示这一次，请现在复制并保存。</p>
          <CopyField label="密钥" value={created} />
          <CopyField label="接口地址（兼容 OpenAI）" value={`${window.location.origin}/v1`} />
          <Button tone="primary" className="self-end" onClick={onClose}>
            我已保存
          </Button>
        </div>
      </Dialog>
    );
  }
  return (
    <FormDialog
      title="创建密钥"
      submit="创建密钥"
      keepOpen
      onClose={onClose}
      onSubmit={async () => {
        const { key } = await actions.createKey({
          key_alias: name.trim(),
          models: [...models],
          ...(cap ? { max_budget: Number(cap) } : {}),
          ...(lifetime ? { duration: lifetime } : {}),
          ...(userId ? { user_id: userId } : {}),
        });
        setCreated(key);
      }}
    >
      {owner}
      <TextField
        label="名称"
        placeholder="例如：我的笔记应用"
        required
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label="花费上限（美元）"
          hint="留空则只受余额限制。"
          type="number"
          min="0.01"
          step="any"
          value={cap}
          onChange={(event) => setCap(event.target.value)}
        />
        <Field label="有效期">
          {(id) => (
            <Select id={id} value={lifetime} onChange={(event) => setLifetime(event.target.value)}>
              {lifetimes.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 font-medium">可用模型</legend>
        <p className="text-muted mb-2 text-[13px]">不勾选时可以使用全部模型。</p>
        <div className="border-line max-h-36 overflow-y-auto rounded-md border px-3 py-1">
          {available.data?.data.map(({ model_group }) => (
            <label key={model_group} className="flex items-center gap-2 py-1">
              <input
                type="checkbox"
                checked={models.includes(model_group)}
                onChange={(event) =>
                  setModels(
                    event.target.checked ? [...models, model_group] : models.filter((model) => model !== model_group),
                  )
                }
              />
              {model_group}
            </label>
          ))}
        </div>
      </fieldset>
    </FormDialog>
  );
}

export function DeleteKey({ target, onClose }: { target: Key; onClose: () => void }) {
  return (
    <FormDialog
      title={`删除密钥“${target.key_alias ?? target.key_name ?? "未命名"}”`}
      submit="删除密钥"
      done="密钥已删除"
      danger
      onSubmit={() => actions.deleteKey(target.token)}
      onClose={onClose}
    >
      <p>使用这个密钥的应用会立即无法访问，删除后不能恢复。</p>
    </FormDialog>
  );
}

export function KeyStatus({ item }: { item: Key }) {
  if (item.blocked) return <Badge tone="bad">已停用</Badge>;
  if (item.expires && Date.parse(item.expires) < Date.now()) return <Badge tone="warn">已过期</Badge>;
  return <Badge tone="good">可用</Badge>;
}

export const keyName: Column<Key> = {
  title: "名称",
  cell: (item) => (
    <div>
      <div>{item.key_alias ?? "未命名"}</div>
      <div className="text-muted text-[13px]">{item.key_name}</div>
    </div>
  ),
};

export const keyDetails: readonly Column<Key>[] = [
  { title: "状态", cell: (item) => <KeyStatus item={item} /> },
  {
    title: "可用模型",
    cell: (item) => {
      const models = item.models ?? [];
      return models.length > 0 ? <span title={models.join("\n")}>{models.length} 个模型</span> : "全部";
    },
  },
  {
    title: "已用与上限",
    numeric: true,
    cell: (item) => (item.max_budget === null ? money(item.spend) : `${money(item.spend)} / ${money(item.max_budget)}`),
  },
  { title: "最近使用", cell: (item) => <span className="whitespace-nowrap">{when(item.last_active)}</span> },
  { title: "过期时间", cell: (item) => (item.expires ? when(item.expires) : "永不过期") },
];
