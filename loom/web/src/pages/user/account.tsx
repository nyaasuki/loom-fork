import { useQuery } from "@tanstack/react-query";
import { queries } from "@/lib/data";
import { Page, Section } from "@/ui/basics";
import { LoadError } from "@/ui/table";
import { PasswordForm } from "../password-form";

export function Account() {
  const { data: me, error } = useQuery(queries.me());
  return (
    <Page title="账户">
      {error ? <LoadError error={error} /> : null}
      <dl className="grid w-fit grid-cols-[auto_1fr] gap-x-8 gap-y-2">
        <dt className="text-muted">邮箱</dt>
        <dd>{me?.email ?? "未设置"}</dd>
        <dt className="text-muted">用户 ID</dt>
        <dd className="break-all">{me?.user_id}</dd>
      </dl>
      <Section title="修改密码">
        <PasswordForm />
      </Section>
    </Page>
  );
}
