import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/motion";

export function ScrambleText({
  text,
  chars = "0123456789abcdef",
  duration = 0.7,
  className,
}: {
  text: string;
  chars?: string;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const first = useRef(true);

  useGSAP(
    () => {
      if (!ref.current) return;
      if (first.current) {
        first.current = false;
        ref.current.textContent = text;
        return;
      }
      gsap.to(ref.current, {
        duration,
        ease: "none",
        scrambleText: { text, chars, speed: 0.6, revealDelay: duration * 0.35 },
      });
    },
    { dependencies: [text] },
  );

  return <span ref={ref} className={className} aria-label={text} />;
}
