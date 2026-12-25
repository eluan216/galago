"use client";

import { useEffect, useState } from "react";
import {
  isChristmasThemeActive,
  readHolidayBannerDismissed,
  writeHolidayBannerDismissed,
} from "@/lib/holiday-theme";

export function HolidayBanner({
  slot = "page",
}: {
  slot?: "page" | "dash";
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isChristmasThemeActive()) {
      setVisible(false);
      return;
    }
    setVisible(!readHolidayBannerDismissed(window.localStorage));
  }, []);

  if (!visible) return null;

  return (
    <div
      className={`holiday-banner-slot${
        slot === "dash" ? " holiday-banner-slot--dash" : ""
      }`}
    >
      <div className="holiday-banner" role="status">
        <span className="holiday-banner__mark" aria-hidden="true" />
        <p className="holiday-banner__copy">
          Merry Christmas from <span>Galago</span>
          <span className="hidden sm:inline">
            {" "}
            — wallets stay open through the holidays.
          </span>
        </p>
        <button
          type="button"
          className="holiday-banner__dismiss"
          aria-label="Dismiss holiday greeting"
          onClick={() => {
            writeHolidayBannerDismissed(window.localStorage);
            setVisible(false);
          }}
        >
          <svg
            viewBox="0 0 16 16"
            width="12"
            height="12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
    </div>
  );
}
