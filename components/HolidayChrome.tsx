const LIGHTS = [
  { left: "4%", tone: "lime", delay: "0s" },
  { left: "11%", tone: "moon", delay: "0.35s" },
  { left: "18%", tone: "blue", delay: "0.7s" },
  { left: "25%", tone: "lime", delay: "1.05s" },
  { left: "32%", tone: "moon", delay: "0.2s" },
  { left: "39%", tone: "blue", delay: "0.55s" },
  { left: "46%", tone: "lime", delay: "0.9s" },
  { left: "53%", tone: "moon", delay: "1.25s" },
  { left: "60%", tone: "blue", delay: "0.15s" },
  { left: "67%", tone: "lime", delay: "0.5s" },
  { left: "74%", tone: "moon", delay: "0.85s" },
  { left: "81%", tone: "blue", delay: "1.2s" },
  { left: "88%", tone: "lime", delay: "0.4s" },
  { left: "95%", tone: "moon", delay: "0.75s" },
] as const;

const FLAKES = [
  { left: "4%", size: 3, duration: "11s", delay: "0s", drift: "18px", opacity: 0.7 },
  { left: "11%", size: 4, duration: "14s", delay: "1.4s", drift: "-14px", opacity: 0.55 },
  { left: "18%", size: 2.5, duration: "10s", delay: "0.6s", drift: "10px", opacity: 0.8 },
  { left: "26%", size: 3.5, duration: "13s", delay: "2.1s", drift: "-20px", opacity: 0.6 },
  { left: "33%", size: 3, duration: "12s", delay: "0.3s", drift: "16px", opacity: 0.75 },
  { left: "41%", size: 4.5, duration: "15s", delay: "1.8s", drift: "-8px", opacity: 0.5 },
  { left: "48%", size: 2.5, duration: "9.5s", delay: "2.6s", drift: "22px", opacity: 0.85 },
  { left: "55%", size: 3.5, duration: "13.5s", delay: "0.9s", drift: "-16px", opacity: 0.65 },
  { left: "62%", size: 3, duration: "11.5s", delay: "1.1s", drift: "12px", opacity: 0.7 },
  { left: "69%", size: 4, duration: "14.5s", delay: "0.2s", drift: "-18px", opacity: 0.55 },
  { left: "76%", size: 2.5, duration: "10.5s", delay: "2.4s", drift: "14px", opacity: 0.8 },
  { left: "83%", size: 3.5, duration: "12.5s", delay: "1.6s", drift: "-10px", opacity: 0.6 },
  { left: "90%", size: 3, duration: "11s", delay: "0.8s", drift: "20px", opacity: 0.72 },
  { left: "96%", size: 4, duration: "13.8s", delay: "2s", drift: "-12px", opacity: 0.5 },
  { left: "8%", size: 2, duration: "16s", delay: "3.2s", drift: "8px", opacity: 0.45 },
  { left: "37%", size: 2, duration: "15.5s", delay: "3.8s", drift: "-22px", opacity: 0.4 },
  { left: "58%", size: 2.5, duration: "16.5s", delay: "4.1s", drift: "6px", opacity: 0.42 },
  { left: "79%", size: 2, duration: "15s", delay: "3.5s", drift: "-6px", opacity: 0.48 },
] as const;

export function HolidayChrome() {
  return (
    <>
      <div className="holiday-lights" aria-hidden="true">
        <div className="holiday-lights__wire" />
        {LIGHTS.map((light) => (
          <span
            key={light.left}
            className={`holiday-lights__bulb holiday-lights__bulb--${light.tone}`}
            style={{ left: light.left, animationDelay: light.delay }}
          />
        ))}
      </div>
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
              ["--holiday-drift" as string]: flake.drift,
            }}
          />
        ))}
      </div>
    </>
  );
}
