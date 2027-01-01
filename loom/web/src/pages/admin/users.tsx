import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useDeferredValue, useState } from "react";
import { actions, type LedgerEntry, queries, type User } from "@/lib/data";
import { BUILT_IN_ADMIN, count, money, userLabel } from "@/lib/format";
import { generatePassword, PASSWORD_HINT } from "@/lib/password.ts";
import { Badge, Button, Field, Input, Notice, Page, Segmented, Select, TextField } from "@/ui/basics";
import { CopyField, Dialog, FormDialog } from "@/ui/dialog";
import { PagedTable } from "@/ui/table";

const shows = [
  ["all", "全部"],
  ["low", "余额不足"],
  ["unlimited", "不限额度"],
] as const;

const roles: Record<string, string> = {
  proxy_admin: "管理员",
  proxy_admin_viewer: "只读管理员",
  internal_user: "普通用户",
  internal_user_viewer: "只读用户",
};

type Open = { kind: "balance" | "password" | "delete"; user: User } | { kind: "create" | "threshold" } | null;

const nameOf = (user: User) => user.user_email ?? user.user_alias ?? userLabel(user.user_id) ?? "";

export function Users() {
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<(typeof shows)[number][0]>("all");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Open>(null);
  const needle = useDeferredValue(search.trim());
  const overview = useQuery(queries.overview());
  const threshold = overview.data?.low_balance_threshold ?? 0;
  const close = () => setOpen(null);
  return (
    <Page
      title="用户与余额"
      lead="余额用完后，代理会直接拒绝该用户的请求。"
      actions={
        <>
          <Button onClick={() => setOpen({ kind: "threshold" })}>设置低余额提醒</Button>
          <Button tone="primary" onClick={() => setOpen({ kind: "create" })}>
            新建用户
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap gap-2">
        <Input
          type="search"
          aria-label="搜索用户"
          placeholder="搜索邮箱、名称或用户 ID"
          className="max-w-xs"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
        <Segmented
          label="筛选"
          value={show}
          options={shows}
          onChange={(next) => {
            setShow(next);
            setPage(1);
          }}
        />
      </div>
      <PagedTable
        query={queries.users({ page, search: needle, show })}
        page={page}
        onPage={setPage}
        rows={(data) => data.items}
        total={(data) => data.total}
        rowKey={(user) => user.user_id}
        empty={needle || show !== "all" ? "没有符合条件的用户。" : "还没有用户。新建一个，再给他充值。"}
        columns={[
          {
            title: "用户",
            cell: (user) => (
              <div>
                <div className="font-medium">{nameOf(user)}</div>
                {user.user_alias && user.user_email ? (
                  <div className="text-muted text-[13px]">{user.user_alias}</div>
                ) : null}
              </div>
            ),
          },
          { title: "角色", cell: (user) => roles[user.user_role ?? ""] ?? user.user_role ?? "未设置" },
          {
            title: "可用余额",
            numeric: true,
            cell: (user) => <Available user={user} threshold={threshold} />,
          },
          { title: "已用", numeric: true, cell: (user) => money(user.spend) },
          {
            title: "密钥",
            numeric: true,
            cell: (user) => (
              <Link to="/admin/keys" search={{ user: user.user_id }} className="text-indigo">
                {count(user.key_count)}
              </Link>
            ),
          },
          {
            title: "操作",
            numeric: true,
            cell: (user) => (
              <>
                <Button tone="quiet" onClick={() => setOpen({ kind: "balance", user })}>
                  调整余额
                </Button>
                <Link
                  to="/admin/ledger"
                  search={{ user: user.user_id }}
                  className="text-indigo hover:bg-indigo-soft rounded-md px-2 py-2 font-medium"
                >
                  流水
                </Link>
                {user.user_id === BUILT_IN_ADMIN ? null : (
                  <>
                    <Button tone="quiet" onClick={() => setOpen({ kind: "password", user })}>
                      重设密码
                    </Button>
                    <Button tone="quiet" onClick={() => setOpen({ kind: "delete", user })}>
                      删除
                    </Button>
                  </>
                )}
              </>
            ),
          },
        ]}
      />
      {open?.kind === "create" ? <CreateUser onClose={close} /> : null}
      {open?.kind === "threshold" ? <Threshold current={threshold} onClose={close} /> : null}
      {open?.kind === "balance" ? <ChangeBalance user={open.user} onClose={close} /> : null}
      {open?.kind === "password" ? <ResetPassword user={open.user} onClose={close} /> : null}
      {open?.kind === "delete" ? (
        <FormDialog
          title={`删除用户“${nameOf(open.user)}”`}
          submit="删除用户"
          done="用户已删除"
          danger
          onSubmit={() => actions.deleteUser(open.user.user_id)}
          onClose={close}
        >
          <p>
            该用户的 {count(open.user.key_count)} 个密钥会一起删除并立即失效，
            {open.user.available === null ? "" : `剩余余额 ${money(open.user.available)} 作废，`}
            不能恢复。余额流水会保留。
          </p>
        </FormDialog>
      ) : null}
    </Page>
  );
}

function Available({ user, threshold }: { user: User; threshold: number }) {
  if (user.available === null) return <span className="text-muted">不限额度</span>;
  return (
    <span className="inline-flex items-center gap-2">
      {user.available <= 0 ? (
        <Badge tone="bad">已用完</Badge>
      ) : user.available < threshold ? (
        <Badge tone="warn">不足</Badge>
      ) : null}
      {money(user.available)}
    </span>
  );
}

type Change = LedgerEntry["kind"];

const changeText: Record<Change, { title: string; submit: string; done: string; effect?: string }> = {
  topup: { title: "充值", submit: "充值", done: "已充值" },
  deduct: { title: "扣减", submit: "扣减", done: "已扣减" },
  clear: {
    title: "清零",
    submit: "清零余额",
    done: "余额已清零",
    effect: "剩余余额全部扣除，充值之前该用户的请求会被拒绝。",
  },
  limit: {
    title: "余额归零并限制",
    submit: "改为按余额限制",
    done: "已改为按余额限制",
    effect: "可用余额从 0 开始，充值之前该用户的请求会被拒绝。",
  },
  unlimit: {
    title: "不限额度",
    submit: "改为不限额度",
    done: "已改为不限额度",
    effect: "该用户可以无限使用，现有余额不再生效。",
  },
};

function ChangeBalance({ user, onClose }: { user: User; onClose: () => void }) {
  const [kind, setKind] = useState<Change>("topup");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  // The key only changes when the form does, so retrying after a lost response cannot credit twice.
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());
  function edit<T>(set: (value: T) => void, value: T) {
    set(value);
    setAttempt(crypto.randomUUID());
  }
  const unlimited = user.available === null;
  const choices: readonly Change[] = unlimited ? ["topup", "limit"] : ["topup", "deduct", "clear", "unlimit"];
  const { submit, done, effect } = changeText[kind];
  const after = (user.available ?? 0) + (kind === "deduct" ? -1 : 1) * (Number(amount) || 0);
  const amountHint = unlimited
    ? "充值后该用户改为按余额限制，可用余额等于这次充值的金额。"
    : amount
      ? `调整后余额 ${money(after)}`
      : undefined;
  return (
    <FormDialog
      title={`调整余额：${nameOf(user)}`}
      submit={submit}
      done={done}
      danger={kind === "clear"}
      onSubmit={() =>
        actions.changeBalance({ user_id: user.user_id, kind, amount: effect ? "0" : amount, note }, attempt)
      }
      onClose={onClose}
    >
      <p>
        当前可用余额：<strong>{money(user.available)}</strong>
      </p>
      <Segmented
        label="操作"
        value={kind}
        onChange={(next) => edit(setKind, next)}
        options={choices.map((choice) => [choice, changeText[choice].title] as const)}
      />
      {effect ? (
        <Notice tone="warn">{effect}</Notice>
      ) : (
        <TextField
          label="金额（美元）"
          hint={amountHint}
          type="number"
          min="0.00000001"
          step="any"
          required
          value={amount}
          onChange={(event) => edit(setAmount, event.target.value)}
        />
      )}
      <TextField
        label="备注"
        hint="用户能看到这条备注。"
        maxLength={500}
        value={note}
        onChange={(event) => edit(setNote, event.target.value)}
      />
    </FormDialog>
  );
}

function Threshold({ current, onClose }: { current: number; onClose: () => void }) {
  const [value, setValue] = useState(String(current));
  return (
    <FormDialog
      title="设置低余额提醒"
      submit="保存"
      done="提醒线已保存"
      onSubmit={() => actions.saveThreshold(Number(value))}
      onClose={onClose}
    >
      <TextField
        label="提醒线（美元）"
        hint="余额低于这个数时，用户会在概览页看到提醒，你可以在这里筛选出他们。"
        type="number"
        min="0"
        step="any"
        required
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
    </FormDialog>
  );
}

function PasswordHandover({ email, password, onClose }: { email: string; password: string; onClose: () => void }) {
  return (
    <Dialog title="把登录信息发给用户" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p>密码只显示这一次。用户首次登录时必须改成自己的密码。</p>
        <CopyField label="登录地址" value={`${window.location.origin}/loom/`} />
        <CopyField label="账号" value={email} />
        <CopyField label="初始密码" value={password} />
        <Button tone="primary" className="self-end" onClick={onClose}>
          完成
        </Button>
      </div>
    </Dialog>
  );
}

function ResetPassword({ user, onClose }: { user: User; onClose: () => void }) {
  const [password, setPassword] = useState(generatePassword);
  const [saved, setSaved] = useState(false);
  if (saved) return <PasswordHandover email={nameOf(user)} password={password} onClose={onClose} />;
  return (
    <FormDialog
      title={`重设密码：${nameOf(user)}`}
      submit="重设密码"
      keepOpen
      onSubmit={async () => {
        await actions.updateUser({ user_id: user.user_id, password });
        setSaved(true);
      }}
      onClose={onClose}
    >
      <TextField
        label="新密码"
        hint={PASSWORD_HINT}
        required
        autoComplete="off"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
    </FormDialog>
  );
}

function CreateUser({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [alias, setAlias] = useState("");
  const [role, setRole] = useState("internal_user");
  const [amount, setAmount] = useState("");
  const [password, setPassword] = useState(generatePassword);
  const [userId, setUserId] = useState<string | null>(null);
  const [topup] = useState(() => crypto.randomUUID());
  const [saved, setSaved] = useState(false);
  if (saved) return <PasswordHandover email={email} password={password} onClose={onClose} />;

  // The user id is kept, so a retry after a failed step continues instead of creating a second user.
  const create = async () => {
    const id =
      userId ??
      (
        await actions.createUser({
          user_email: email.trim(),
          user_role: role,
          max_budget: 0,
          ...(alias.trim() ? { user_alias: alias.trim() } : {}),
        })
      ).user_id;
    setUserId(id);
    await actions.updateUser({ user_id: id, password });
    if (Number(amount) > 0) {
      await actions.changeBalance({ user_id: id, kind: "topup", amount, note: "初始余额" }, topup);
    }
    setSaved(true);
  };
  return (
    <FormDialog title="新建用户" submit="新建用户" keepOpen onSubmit={create} onClose={onClose}>
      <TextField
        label="邮箱"
        type="email"
        required
        autoComplete="off"
        disabled={userId !== null}
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label="名称（可选）"
          disabled={userId !== null}
          value={alias}
          onChange={(event) => setAlias(event.target.value)}
        />
        <Field label="角色">
          {(id) => (
            <Select id={id} disabled={userId !== null} value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="internal_user">普通用户</option>
              <option value="proxy_admin">管理员</option>
            </Select>
          )}
        </Field>
      </div>
      <TextField
        label="初始余额（美元）"
        hint="留空则为 0，充值之前不能调用模型。"
        type="number"
        min="0"
        step="any"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
      />
      <TextField
        label="初始密码"
        hint={PASSWORD_HINT}
        required
        autoComplete="off"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
    </FormDialog>
  );
}
