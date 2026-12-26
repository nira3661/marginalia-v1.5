import { cn } from "@/lib/utils";
import { SITE_NAME } from "@/lib/pieces";

const tones = ["wordmark-accent", "text-paper", "text-primary", "text-paper", "wordmark-accent", "text-primary"];

export interface WordmarkProps {
  className?: string;
  /** Enables the full ink-settle, candlelight sheen, straight underline, and playful slime on the landing hero. */
  variant?: "default" | "hero";
}

/** Hand-painted multicolour wordmark, one colour per letter, with subtle letterpress motion. */
export function Wordmark({ className, variant = "default" }: WordmarkProps) {
  const isHero = variant === "hero";

  return (
    <span
      className={cn(
        "wordmark relative inline-block select-none font-display uppercase leading-none tracking-tight",
        isHero && "wordmark--hero pb-1",
        className,
      )}
      aria-label={SITE_NAME}
    >
      <span className="inline-flex items-baseline" aria-hidden="true">
        {SITE_NAME.split("").map((ch, i) => (
          <span
            key={i}
            style={{
              // Expose letter index for staggered ink-settle and candlelight sheen delays.
              ["--i" as string]: i,
              ["--tilt" as string]: i % 2 === 0 ? "-1.5deg" : "1.5deg",
            }}
            className={cn(
              "wordmark-letter inline-block",
              tones[i % tones.length],
              isHero && "wordmark-letter--hero",
            )}
          >
            {ch}
          </span>
        ))}
      </span>

      {isHero ? (
        <span
          aria-hidden="true"
          className="wordmark-flourish pointer-events-none absolute inset-x-0 bottom-0 h-0"
        >
          <svg
            viewBox="0 0 420 4"
            preserveAspectRatio="none"
            className="block h-[2.5px] w-full overflow-visible"
          >
            <path
              d="M2 2 L418 2"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              pathLength={1}
              className="wordmark-flourish-path text-primary/60"
            />
          </svg>
          <span className="wordmark-slime-track absolute bottom-[1.5px] left-0 right-0 block">
            <svg
              viewBox="0 0 34 18"
              className="wordmark-slime block h-[15px] w-[28px] overflow-visible"
            >
              {/* Crawls across with its rounded tail, then softly dissolves into glowing rain motes */}
              <circle cx="0.8" cy="15.1" r="1.4" className="wordmark-slime-drop wordmark-slime-body" />
              <path
                d="M7.2 16.5 C3.8 16.5, 2.6 14.6, 3.6 12.6 C4.6 10.7, 7.6 10.8, 9.8 9.2 C12.4 7.3, 15.2 3.2, 21.8 3.2 C26.6 3.2, 29.8 6.5, 30.1 11.2 C30.4 14.8, 28.9 16.5, 25.8 16.5 Z"
                className="wordmark-slime-body"
              />
              <ellipse
                cx="19.6"
                cy="6.8"
                rx="3.1"
                ry="1.45"
                transform="rotate(-22 19.6 6.8)"
                className="wordmark-slime-sheen"
              />
              <circle cx="15.5" cy="9.1" r="0.85" className="wordmark-slime-sheen" />
              {/* Cute tiny face looking forward */}
              <circle cx="22.8" cy="11.2" r="1.15" className="wordmark-slime-eye" />
              <circle cx="26.8" cy="11.2" r="1.15" className="wordmark-slime-eye" />
              <circle cx="23.15" cy="10.8" r="0.38" className="wordmark-slime-eye-shine" />
              <circle cx="27.15" cy="10.8" r="0.38" className="wordmark-slime-eye-shine" />
              <ellipse cx="21.4" cy="12.7" rx="1.1" ry="0.6" className="wordmark-slime-blush" />
              <ellipse cx="28" cy="12.7" rx="1.05" ry="0.6" className="wordmark-slime-blush" />
            </svg>

            {/* 5 glowing rain motes drifting gently downward as the slime dissolves */}
            <span className="wordmark-slime-motes">
              <span className="wordmark-slime-mote wordmark-slime-mote--1" />
              <span className="wordmark-slime-mote wordmark-slime-mote--2" />
              <span className="wordmark-slime-mote wordmark-slime-mote--3" />
              <span className="wordmark-slime-mote wordmark-slime-mote--4" />
              <span className="wordmark-slime-mote wordmark-slime-mote--5" />
            </span>
          </span>
        </span>
      ) : null}
    </span>
  );
}
