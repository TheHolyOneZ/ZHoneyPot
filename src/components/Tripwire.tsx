import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { onAlert } from "@/hooks/useAlertStream";
import { gsap, useGSAP } from "@/lib/motion";
import { kindDef, tokenName } from "@/lib/tokenKinds";
import { tildify } from "@/lib/format";
import type { Token } from "@/lib/types";

const H = 118;
const Y = 46;
const PAD = 34;
const SLACK = 22;

interface Props {
  tokens: Token[];
  hot: Set<string>;
  intro?: boolean;
}

interface Bead {
  token: Token;
  x: number;
}

function curveY(x: number, left: number, right: number, cx: number, bend: number) {
  const a = right - 2 * cx + left;
  const b = 2 * (cx - left);
  const c = left - x;
  let t: number;
  if (Math.abs(a) < 1e-6) t = -c / b;
  else t = (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
  t = Math.min(1, Math.max(0, t));
  return Y + 2 * (1 - t) * t * (2 * bend);
}

export function Tripwire({ tokens, hot, intro = true }: Props) {
  const navigate = useNavigate();
  const wrap = useRef<HTMLDivElement>(null);
  const path = useRef<SVGPathElement>(null);
  const beadEls = useRef(new Map<string, SVGGElement>());
  const state = useRef({ bend: tokens.length ? 0 : SLACK, cx: 0 });
  const known = useRef<Set<string> | null>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<Bead | null>(null);

  const left = PAD;
  const right = Math.max(PAD + 1, width - PAD);

  const beads: Bead[] = useMemo(() => {
    const n = tokens.length;
    if (n === 0 || width === 0) return [];
    const span = right - left;
    return tokens.map((token, i) => ({ token, x: left + (span * (i + 1)) / (n + 1) }));
  }, [tokens, width, left, right]);

  const draw = useRef(() => {});
  draw.current = () => {
    const { bend, cx } = state.current;
    const ctrl = cx || (left + right) / 2;
    path.current?.setAttribute("d", `M${left},${Y} Q${ctrl},${Y + 2 * bend} ${right},${Y}`);
    for (const b of beads) {
      const el = beadEls.current.get(b.token.id);
      if (el) el.setAttribute("transform", `translate(${b.x} ${curveY(b.x, left, right, ctrl, bend)})`);
    }
  };

  useLayoutEffect(() => {
    if (!wrap.current) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    draw.current();
  });

  const pluck = (x: number, amp: number, duration = 1.7) => {
    state.current.cx = x;
    gsap.killTweensOf(state.current);
    gsap.fromTo(
      state.current,
      { bend: amp },
      { bend: 0, duration, ease: "elastic.out(1.15, 0.16)", onUpdate: () => draw.current() },
    );
  };

  const { contextSafe } = useGSAP(
    () => {
      if (width === 0) return;
      const ids = new Set(tokens.map((t) => t.id));

      if (known.current === null) {
        known.current = ids;
        if (!path.current) return;
        const beadNodes = beads.map((b) => beadEls.current.get(b.token.id)).filter(Boolean) as SVGGElement[];
        if (!intro) {
          draw.current();
          return;
        }
        const tl = gsap.timeline({ delay: 0.1 });
        tl.fromTo(path.current, { drawSVG: "0% 0%" }, { drawSVG: "0% 100%", duration: 0.75, ease: "power2.inOut" });
        const cores = beadNodes.map((n) => n.firstElementChild).filter(Boolean);
        if (cores.length > 0) {
          tl.fromTo(
            cores,
            { scale: 0, transformOrigin: "50% 50%" },
            { scale: 1, duration: 0.5, ease: "back.out(2.4)", stagger: { each: 0.05 } },
            0.25,
          );
        }
        tl.set(path.current, { clearProps: "strokeDasharray,strokeDashoffset" });
        if (tokens.length > 0) {
          tl.add(() => pluck((left + right) / 2, 9, 1.4), 0.7);
        }
        return;
      }

      const added = tokens.filter((t) => !known.current!.has(t.id));
      const wasEmpty = known.current.size === 0;
      known.current = ids;

      if (tokens.length === 0) {
        gsap.to(state.current, { bend: SLACK, cx: 0, duration: 0.9, ease: "power3.out", onUpdate: () => draw.current() });
        return;
      }
      if (wasEmpty) {
        state.current.cx = 0;
        gsap.fromTo(
          state.current,
          { bend: SLACK },
          { bend: 0, duration: 1.4, ease: "elastic.out(1, 0.22)", onUpdate: () => draw.current() },
        );
      }
      for (const t of added) {
        const node = beadEls.current.get(t.id)?.firstElementChild;
        if (node) {
          gsap.fromTo(node, { scale: 0, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.7, ease: "elastic.out(1.2, 0.45)" });
        }
      }
    },
    { dependencies: [width, tokens.map((t) => t.id).join(",")], scope: wrap },
  );

  const strike = contextSafe((tokenId: string, test: boolean) => {
    const b = beads.find((bb) => bb.token.id === tokenId);
    if (!b) return;
    pluck(b.x, test ? 16 : 34, test ? 1.5 : 2.4);
    const g = beadEls.current.get(tokenId);
    const halo = g?.querySelector(".halo");
    const core = g?.firstElementChild;
    if (halo) {
      gsap.fromTo(
        halo,
        { scale: 0.6, autoAlpha: 0.9, transformOrigin: "50% 50%" },
        { scale: 3.2, autoAlpha: 0, duration: 1.1, ease: "power2.out" },
      );
    }
    if (core) {
      gsap.fromTo(core, { scale: 1.9, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.9, ease: "elastic.out(1.2, 0.35)" });
    }
  });

  const strikeRef = useRef(strike);
  strikeRef.current = strike;
  useEffect(() => onAlert((a) => strikeRef.current(a.token_id, a.is_test)), []);

  const empty = tokens.length === 0;
  const showLabels = beads.length > 0 && beads.length <= 12;

  return (
    <div ref={wrap} className="relative w-full select-none" style={{ height: H }}>
      {width > 0 && (
        <svg width={width} height={H} className="block overflow-visible" aria-hidden>
          <g className="text-line-strong">
            <line x1={left} y1={Y - 16} x2={left} y2={Y + 16} stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
            <line x1={right} y1={Y - 16} x2={right} y2={Y + 16} stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
          </g>
          <path
            ref={path}
            fill="none"
            stroke={empty ? "var(--ink-3)" : "var(--ink-2)"}
            strokeWidth={empty ? 1.25 : 1.5}
            strokeDasharray={empty ? "3 5" : undefined}
            strokeLinecap="round"
          />
          {beads.map((b) => {
            const isHot = hot.has(b.token.id);
            const missing = b.token.status === "missing";
            return (
              <g
                key={b.token.id}
                ref={(el) => {
                  if (el) beadEls.current.set(b.token.id, el);
                  else beadEls.current.delete(b.token.id);
                }}
              >
                <g>
                  <circle r={isHot ? 7 : 6} fill={missing ? "var(--ground)" : isHot ? "var(--sting)" : "var(--honey)"} stroke={missing ? "var(--ink-3)" : "var(--ground)"} strokeWidth={missing ? 1.5 : 2.5} strokeDasharray={missing ? "2 2.4" : undefined} />
                  {isHot && <circle r={11} fill="none" stroke="var(--sting)" strokeOpacity={0.35} strokeWidth={1.25} />}
                </g>
                <circle className="halo" r={7} fill="none" stroke="var(--sting)" strokeWidth={2} opacity={0} />
                {showLabels && (
                  <text y={30} textAnchor="middle" className="fill-ink-3 text-[11px] font-medium" style={{ fontFamily: "var(--font-sans)" }}>
                    {kindDef(b.token.kind).short}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}

      {beads.map((b) => (
        <button
          key={b.token.id}
          type="button"
          className="absolute h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full focus-visible:outline-offset-0"
          style={{ left: b.x, top: Y }}
          aria-label={`${tokenName(b.token)} at ${b.token.path}`}
          onMouseEnter={() => {
            setHover(b);
            if (!gsap.isTweening(state.current)) pluck(b.x, 5, 0.9);
          }}
          onMouseLeave={() => setHover(null)}
          onFocus={() => setHover(b)}
          onBlur={() => setHover(null)}
          onClick={() => navigate({ to: "/tokens", search: { focus: b.token.id } })}
        />
      ))}

      {hover && (
        <div
          className="pointer-events-none absolute z-10 w-max max-w-[320px] -translate-x-1/2 rounded-md border border-line bg-surface px-3 py-2 shadow-pop"
          style={{ left: Math.min(Math.max(hover.x, 120), width - 120), top: Y + 40 }}
        >
          <p className="text-ui font-semibold">{tokenName(hover.token)}</p>
          <p className="font-mono text-[11px] text-ink-2">{tildify(hover.token.path)}</p>
        </div>
      )}
    </div>
  );
}
