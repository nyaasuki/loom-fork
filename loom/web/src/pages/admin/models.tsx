import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { actions, type Model, queries } from "@/lib/data";
import { perMillion } from "@/lib/format";
import { Badge, Button, Input, Page, TextField } from "@/ui/basics";
import { FormDialog } from "@/ui/dialog";
import { LoadError, Table } from "@/ui/table";

type Open = { kind: "price" | "delete"; model: Model } | { kind: "create" } | null;

export function AdminModels() {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Open>(null);
  const { data, error } = useQuery(queries.models());
  const needle = search.trim().toLowerCase();
  const rows = data?.filter((model) => `${model.name} ${model.target ?? ""}`.toLowerCase().includes(needle));
  const close = () => setOpen(null);
  return (
    <Page
      title="模型"
      lead="价格单位是美元每百万 tokens。没有单独设置价格的模型使用同步来的官方价格。"
      actions={
        <Button tone="primary" onClick={() => setOpen({ kind: "create" })}>
          添加模型
        </Button>
      }
    >
      <Input
        type="search"
        aria-label="搜索模型"
        placeholder="搜索模型"
        className="max-w-xs"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {error ? (
        <LoadError error={error} />
      ) : (
        <Table
          rows={rows}
          rowKey={(model) => model.id}
          empty={needle ? "没有匹配的模型。" : "还没有模型。添加一个供应商模型，用户就能调用。"}
          columns={[
            {
              title: "名称",
              cell: (model) => (
                <span className="inline-flex flex-wrap items-center gap-2 font-medium">
                  {model.name}
                  {model.priced ? null : <Badge tone="warn">未定价，不扣余额</Badge>}
                </span>
              ),
            },
            { title: "供应商模型", cell: (model) => model.target },
            { title: "输入", numeric: true, cell: (model) => perMillion(model.input) },
            { title: "输出", numeric: true, cell: (model) => perMillion(model.output) },
            { title: "缓存读取", numeric: true, cell: (model) => perMillion(model.cache_read) },
            {
              title: "操作",
              numeric: true,
              cell: (model) =>
                model.editable ? (
                  <>
                    <Button tone="quiet" onClick={() => setOpen({ kind: "price", model })}>
                      设置价格
                    </Button>
                    <Button tone="quiet" onClick={() => setOpen({ kind: "delete", model })}>
                      删除
                    </Button>
                  </>
                ) : (
                  <span className="text-muted">在配置文件中修改</span>
                ),
            },
          ]}
        />
      )}
      {open?.kind === "create" ? <CreateModel onClose={close} /> : null}
      {open?.kind === "price" ? <SetPrice model={open.model} onClose={close} /> : null}
      {open?.kind === "delete" ? (
        <FormDialog
          title={`删除模型“${open.model.name}”`}
          submit="删除模型"
          done="模型已删除"
          danger
          onSubmit={() => actions.deleteModel(open.model.id)}
          onClose={close}
        >
          <p>用户会立即无法调用它，保存的供应商密钥也会一起删除。</p>
        </FormDialog>
      ) : null}
    </Page>
  );
}

const perToken = (perMillionTokens: string) => Number(perMillionTokens) / 1_000_000;
const asField = (price: number | null) => (price === null ? "" : String(Number((price * 1_000_000).toPrecision(10))));

function PriceFields({
  input,
  output,
  required,
  onInput,
  onOutput,
}: {
  input: string;
  output: string;
  required: boolean;
  onInput: (value: string) => void;
  onOutput: (value: string) => void;
}) {
  const shared = { type: "number", min: "0", step: "any", required } as const;
  return (
    <div className="grid grid-cols-2 gap-4">
      <TextField {...shared} label="输入价格" value={input} onChange={(event) => onInput(event.target.value)} />
      <TextField {...shared} label="输出价格" value={output} onChange={(event) => onOutput(event.target.value)} />
    </div>
  );
}

function SetPrice({ model, onClose }: { model: Model; onClose: () => void }) {
  const [input, setInput] = useState(asField(model.input));
  const [output, setOutput] = useState(asField(model.output));
  return (
    <FormDialog
      title={`设置价格：${model.name}`}
      submit="保存价格"
      done="价格已保存"
      onSubmit={() => actions.setModelPrice(model.id, perToken(input), perToken(output))}
      onClose={onClose}
    >
      <p className="text-muted">美元每百万 tokens。保存后这个模型固定使用这里的价格，不再跟随价格同步。</p>
      <PriceFields input={input} output={output} required onInput={setInput} onOutput={setOutput} />
    </FormDialog>
  );
}

function CreateModel({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiBase, setApiBase] = useState("");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const create = () =>
    actions.createModel({
      model_name: name.trim(),
      litellm_params: {
        model: target.trim(),
        ...(apiKey ? { api_key: apiKey } : {}),
        ...(apiBase ? { api_base: apiBase.trim() } : {}),
        ...(input || output
          ? { input_cost_per_token: perToken(input || "0"), output_cost_per_token: perToken(output || "0") }
          : {}),
      },
    });
  return (
    <FormDialog title="添加模型" submit="添加模型" done="模型已添加" onSubmit={create} onClose={onClose}>
      <TextField
        label="名称"
        hint="用户调用时填写的模型名。"
        required
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <TextField
        label="供应商模型"
        hint="格式为“供应商/模型”，例如 openai/gpt-4o。"
        required
        value={target}
        onChange={(event) => setTarget(event.target.value)}
      />
      <TextField
        label="供应商密钥"
        hint="加密保存在代理数据库里，之后不再显示。"
        type="password"
        autoComplete="off"
        value={apiKey}
        onChange={(event) => setApiKey(event.target.value)}
      />
      <TextField
        label="接口地址（可选）"
        hint="只有自建或中转服务需要填写。"
        type="url"
        value={apiBase}
        onChange={(event) => setApiBase(event.target.value)}
      />
      <PriceFields input={input} output={output} required={false} onInput={setInput} onOutput={setOutput} />
      <p className="text-muted -mt-2 text-[13px]">美元每百万 tokens。留空则自动使用同步来的官方价格。</p>
    </FormDialog>
  );
}
