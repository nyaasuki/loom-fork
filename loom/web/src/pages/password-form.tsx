import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { actions } from "@/lib/data";
import { isStrongPassword, PASSWORD_HINT } from "@/lib/password.ts";
import { forgetSession } from "@/lib/session.ts";
import { Button, Notice, TextField } from "@/ui/basics";
import { useToast } from "@/ui/toast";

export function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const navigate = useNavigate();
  const client = useQueryClient();
  const toast = useToast();
  const change = useMutation({
    mutationFn: () => actions.changePassword(current, next),
    onSuccess: async () => {
      forgetSession();
      client.clear();
      toast("密码已修改，请用新密码登录");
      await navigate({ to: "/login" });
    },
  });
  const mismatch = repeat !== "" && repeat !== next;
  return (
    <form
      className="flex max-w-sm flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        change.mutate();
      }}
    >
      <TextField
        label="当前密码"
        type="password"
        autoComplete="current-password"
        required
        value={current}
        onChange={(event) => setCurrent(event.target.value)}
      />
      <TextField
        label="新密码"
        hint={PASSWORD_HINT}
        type="password"
        autoComplete="new-password"
        required
        value={next}
        onChange={(event) => setNext(event.target.value)}
      />
      <TextField
        label="再次输入新密码"
        hint={mismatch ? "两次输入的新密码不一致。" : undefined}
        type="password"
        autoComplete="new-password"
        required
        value={repeat}
        onChange={(event) => setRepeat(event.target.value)}
      />
      {change.error ? <Notice tone="bad">{change.error.message}</Notice> : null}
      <Button
        type="submit"
        tone="primary"
        className="self-start"
        busy={change.isPending}
        disabled={!isStrongPassword(next) || repeat !== next}
      >
        修改密码
      </Button>
    </form>
  );
}
