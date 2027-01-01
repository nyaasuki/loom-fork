import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { useId } from "react";

type Tone = "primary" | "plain" | "danger" | "quiet";

const tones: Record<Tone, string> = {
  primary: "bg-indigo text-indigo-ink hover:opacity-90",
  plain: "border border-line bg-raised hover:bg-panel",
  danger: "bg-madder text-surface hover:opacity-90",
  quiet: "text-indigo hover:bg-indigo-soft px-2",
};

export function Button({
  tone = "plain",
  busy = false,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; busy?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={busy || rest.disabled}
      className={`inline-flex h-9 shrink-0 items-center justify-center rounded-md px-3.5 font-medium whitespace-nowrap disabled:opacity-50 ${tones[tone]} ${className}`}
    >
      {busy ? "处理中…" : children}
    </button>
  );
}

const control = "h-9 rounded-md border border-line bg-raised px-3 placeholder:text-muted/70";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children(id)}
      {hint ? <p className="text-muted text-[13px]">{hint}</p> : null}
    </div>
  );
}

export function Input({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={`${control} w-full ${className}`} />;
}

export function TextField({
  label,
  hint,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode }) {
  return (
    <Field label={label} hint={hint}>
      {(id) => <Input id={id} {...rest} />}
    </Field>
  );
}

export function Select({ className = "", ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...rest} className={`${control} ${className}`} />;
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="bg-panel inline-flex h-9 rounded-md p-0.5">
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          className={`rounded px-3 whitespace-nowrap ${option === value ? "bg-raised font-medium shadow-sm" : "text-muted hover:text-ink"}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

const badges = {
  good: "bg-fern-soft text-fern",
  warn: "bg-weld-soft text-weld",
  bad: "bg-madder-soft text-madder",
  plain: "bg-panel text-muted",
};

export function Badge({ tone = "plain", children }: { tone?: keyof typeof badges; children: ReactNode }) {
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-[13px] whitespace-nowrap ${badges[tone]}`}>
      {children}
    </span>
  );
}

export function Notice({ tone, children }: { tone: "warn" | "bad" | "good"; children: ReactNode }) {
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={`rounded-md px-4 py-3 ${badges[tone]}`}>
      {children}
    </div>
  );
}

export function Page({
  title,
  lead,
  actions,
  children,
}: {
  title: string;
  lead?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-[22px] leading-8 font-semibold">{title}</h1>
          {lead ? <p className="text-muted mt-1 max-w-[62ch]">{lead}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </header>
      <div className="mt-6 flex flex-col gap-6">{children}</div>
    </>
  );
}

export function Section({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}
