const FLAKES = [
  { left: "7%", size: 16, duration: "16s", delay: "0s", sway: "18px", drift: "10px", opacity: 0.34 },
  { left: "18%", size: 11, duration: "19s", delay: "2.2s", sway: "-16px", drift: "-8px", opacity: 0.26 },
  { left: "29%", size: 20, duration: "22s", delay: "1.1s", sway: "12px", drift: "16px", opacity: 0.22 },
  { left: "41%", size: 13, duration: "17s", delay: "3.4s", sway: "-20px", drift: "-12px", opacity: 0.3 },
  { left: "53%", size: 18, duration: "20s", delay: "0.6s", sway: "15px", drift: "8px", opacity: 0.24 },
  { left: "64%", size: 10, duration: "18s", delay: "4.1s", sway: "-12px", drift: "-14px", opacity: 0.32 },
  { left: "76%", size: 17, duration: "21s", delay: "1.8s", sway: "20px", drift: "12px", opacity: 0.2 },
  { left: "88%", size: 12, duration: "15s", delay: "2.8s", sway: "-14px", drift: "-6px", opacity: 0.28 },
  { left: "12%", size: 22, duration: "24s", delay: "5s", sway: "10px", drift: "18px", opacity: 0.16 },
  { left: "71%", size: 14, duration: "23s", delay: "6.2s", sway: "-18px", drift: "-10px", opacity: 0.18 },
] as const;

export function HolidayChrome() {
  return (
    <div className="holiday-snow" aria-hidden="true">
      {FLAKES.map((flake) => (
        <span
          key={`${flake.left}-${flake.delay}`}
          className="holiday-snow__flake"
          style={{
            left: flake.left,
            width: flake.size,
            height: flake.size,
            opacity: flake.opacity,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
            ["--holiday-sway" as string]: flake.sway,
            ["--holiday-drift" as string]: flake.drift,
          }}
        />
      ))}
    </div>
  );
}
