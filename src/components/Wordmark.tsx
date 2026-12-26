import { cn } from "@/lib/utils";
import { SITE_NAME } from "@/lib/pieces";

const tones = ["wordmark-accent", "text-paper", "text-primary", "text-paper", "wordmark-accent", "text-primary"];

/** Hand-painted multicolour wordmark, one colour per letter. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("select-none font-display uppercase leading-none tracking-tight", className)} aria-label={SITE_NAME}>
      {SITE_NAME.split("").map((ch, i) => (
        <span key={i} aria-hidden className={tones[i % tones.length]}>
          {ch}
        </span>
      ))}
    </span>
  );
}
