"use client";

import { GalagoMark } from "@/components/logo";
import {
  CountUpNumber,
  EyeToggle,
  useBalanceHidden,
} from "@/components/MotionPrimitives";

function formatNaira(kobo: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
  }).format(kobo / 100);
}

export function GalagoCard({
  balanceKobo,
  displayName,
}: {
  balanceKobo: number;
  displayName: string;
}) {
  const [hidden, toggleHidden] = useBalanceHidden();

  return (
    <div className="galago-card relative aspect-[1.62/1] rounded-[28px] overflow-hidden shadow-[0_24px_50px_rgba(8,4,80,0.45)]">
      <div className="galago-sheen" aria-hidden />
      <div className="g-wallet-sheen" aria-hidden />
      <div className="absolute -right-[8%] -top-[30%] w-[62%] aspect-square rounded-full bg-[var(--li)]" />
      <div
        className="absolute right-0 bottom-0 w-[48%] h-[58%] bg-[var(--ink)]"
        style={{
          clipPath: "polygon(100% 0, 100% 100%, 0 100%)",
        }}
      />
      <div className="absolute left-[6%] top-[7%] right-[6%] flex justify-between items-center text-white font-bold text-[12px] tracking-[0.1em] uppercase">
        <span className="flex items-center gap-2">
          <GalagoMark className="w-7 h-7" />
          Galago Card
        </span>
        <span className="text-[var(--ink)] bg-white rounded-full px-2.5 py-0.5 text-[11px] normal-case tracking-normal font-bold">
          NGN
        </span>
      </div>
      <div className="galago-card-pane absolute left-[5%] right-[5%] bottom-[6%] h-[55%] rounded-[20px] px-[6%] flex items-center justify-between text-white">
        <div className="min-w-0">
          <small className="block text-[13px] font-medium text-white/90">
            Available balance
          </small>
          <output
            className="g-balance font-display block text-[clamp(30px,8.4vw,42px)] font-bold leading-[1.05] my-1 tabular-nums"
            data-hidden={hidden ? "true" : "false"}
            aria-live="polite"
          >
            <CountUpNumber value={balanceKobo} format={formatNaira} duration={900} />
          </output>
          <div className="text-[14px] font-semibold truncate">{displayName}</div>
        </div>
        <EyeToggle
          hidden={hidden}
          onToggle={toggleHidden}
          className="w-11 h-11 rounded-full border-0 bg-[var(--ink)] text-white hover:bg-black"
        />
      </div>
    </div>
  );
}
