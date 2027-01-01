import { currentSession } from "@/lib/session.ts";
import { Page, Section } from "@/ui/basics";
import { RequestLog, SpendTrend } from "../usage-parts";

export function UserUsage() {
  return (
    <Page title="用量与请求">
      <SpendTrend scope="mine" withModels />
      <Section title="请求记录">
        <RequestLog userId={currentSession()?.userId} />
      </Section>
    </Page>
  );
}
