import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button, Notice } from "./basics";
import { useToast } from "./toast";

/** Mounted only while open, so its state starts fresh every time. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      className="bg-surface text-ink w-[min(28rem,calc(100vw-2rem))] rounded-lg p-6 shadow-2xl"
    >
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {children}
    </dialog>
  );
}

type FormDialogProps = {
  title: string;
  submit: string;
  done?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Set when a result follows in the same place, such as a new key that is shown once. */
  keepOpen?: boolean;
  onSubmit: () => Promise<unknown>;
  onClose: () => void;
  children: ReactNode;
};

export function FormDialog(props: FormDialogProps) {
  const { title, submit, done, danger, disabled, keepOpen, onSubmit, onClose, children } = props;
  const client = useQueryClient();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: onSubmit,
    onSettled: () => client.invalidateQueries(),
    onSuccess: () => {
      if (done) toast(done);
      if (!keepOpen) onClose();
    },
  });
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        {children}
        {mutation.error ? <Notice tone="bad">{mutation.error.message}</Notice> : null}
        <div className="mt-2 flex justify-end gap-2">
          <Button onClick={onClose}>取消</Button>
          <Button type="submit" tone={danger ? "danger" : "primary"} busy={mutation.isPending} disabled={disabled}>
            {submit}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-medium">{label}</span>
      <div className="flex gap-2">
        <code className="border-line bg-panel min-w-0 flex-1 rounded-md border px-3 py-2 text-[13px] break-all select-all">
          {value}
        </code>
        <Button
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
          }}
        >
          {copied ? "已复制" : "复制"}
        </Button>
      </div>
    </div>
  );
}
