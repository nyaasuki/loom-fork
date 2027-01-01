import type { Balance } from "@/lib/data";
import { money } from "@/lib/format";

const THREADS = 72;

/** Each warp thread is an equal share of everything credited so far. Spent threads lose their dye. */
export function BalanceBand({ balance }: { balance: Balance }) {
  const share = balance.limited && balance.granted ? Math.max(0, (balance.available ?? 0) / balance.granted) : 1;
  const empty = balance.limited && (balance.available ?? 0) <= 0;
  const dyed = empty ? 0 : Math.max(1, Math.round(share * THREADS));
  const label = balance.limited ? `剩余 ${money(balance.available)}，累计额度 ${money(balance.granted)}` : "不限额度";
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${THREADS * 10} 56`}
      preserveAspectRatio="none"
      className="h-14 w-full"
    >
      {Array.from({ length: THREADS }, (_, index) => (
        <rect
          key={index}
          x={index * 10 + 1.5}
          y={index % 2 ? 0 : 4}
          width={7}
          height={52}
          rx={1.5}
          fill={index < dyed ? "var(--indigo)" : "var(--line)"}
        />
      ))}
    </svg>
  );
}
