import { useCallback, useEffect, useId, useRef, useState } from "react";
import { animate, motion, useMotionValue, useMotionTemplate, useTransform } from "motion/react";
import { ui, useUi } from "@/lib/store";
import { BRAND, PB_DOT, PB_PATH, PB_VIEWBOX } from "./Logo";
import { markIntroPlayed } from "./introGate";

/**
 * The intro that plays when someone opens HQ: the pb mark draws itself, fills with a scanner
 * sweep, the dot drops in with a bounce, the wordmark slides out, and the dot opens into the
 * app like a portal. About 3.5 seconds, once per browser session, skipped by any click or key.
 * Off for reduced motion, for automated browsers, and when turned off in Settings > Profile.
 */

export { introEnabled, setIntroEnabled } from "./introGate";

export const playIntro = () => ui.set({ intro: true });

// Timeline in seconds.
const T = {
  draw: 0,
  fill: 0.95,
  drop: 1.3,
  land: 1.68,
  word: 1.95,
  exit: 2.95,
};

type Phase = "draw" | "fill" | "drop" | "word" | "exit" | "skip";

export function Intro() {
  const playing = useUi((s) => s.intro);
  return playing ? <IntroOverlay /> : null;
}

function IntroOverlay() {
  const id = useId().replace(/:/g, "");
  const [phase, setPhase] = useState<Phase>("draw");
  const [landed, setLanded] = useState(false);
  const dotRef = useRef<SVGCircleElement>(null);
  const hole = useMotionValue(0);
  const cx = useMotionValue(0);
  const cy = useMotionValue(0);
  const ring = useTransform(hole, (h) => h * 2);
  const mask = useMotionTemplate`radial-gradient(circle at ${cx}px ${cy}px, transparent ${hole}px, #000 calc(${hole}px + 1px))`;
  const at = (p: Phase) => ["draw", "fill", "drop", "word", "exit"].indexOf(phase) >= ["draw", "fill", "drop", "word", "exit"].indexOf(p);

  const finish = useCallback(() => {
    markIntroPlayed();
    ui.set({ intro: false });
  }, []);

  // The timeline.
  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase((p) => (p === "draw" ? "fill" : p)), T.fill * 1000),
      setTimeout(() => setPhase((p) => (p === "fill" ? "drop" : p)), T.drop * 1000),
      setTimeout(() => setLanded(true), T.land * 1000),
      setTimeout(() => setPhase((p) => (p === "drop" ? "word" : p)), T.word * 1000),
      setTimeout(() => {
        // Measure the dot first, so the reveal and its ring start exactly there.
        const r = dotRef.current?.getBoundingClientRect();
        if (r) {
          cx.set(r.left + r.width / 2);
          cy.set(r.top + r.height / 2);
          hole.set(r.width / 2);
        }
        setPhase((p) => (p === "word" ? "exit" : p));
      }, T.exit * 1000),
      setTimeout(finish, 7000), // never stuck
    ];
    return () => timers.forEach(clearTimeout);
  }, [finish, cx, cy, hole]);

  // Exit: the dot becomes a window into the app and opens up to fill the screen.
  useEffect(() => {
    if (phase !== "exit") return;
    if (!hole.get()) return finish();
    const far = Math.hypot(innerWidth, innerHeight) + 40;
    const a = animate(hole, far, {
      duration: 0.75,
      ease: [0.76, 0, 0.24, 1],
      // Follow the dot in case the layout is still settling on a slow machine.
      onUpdate: () => {
        const r = dotRef.current?.getBoundingClientRect();
        if (r) {
          cx.set(r.left + r.width / 2);
          cy.set(r.top + r.height / 2);
        }
      },
      onComplete: finish,
    });
    return () => a.stop();
  }, [phase, cx, cy, hole, finish]);

  // Any click or key skips. Keys are kept from the app underneath while the intro runs.
  useEffect(() => {
    const skip = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      setPhase((p) => (p === "exit" || p === "skip" ? p : "skip"));
    };
    window.addEventListener("keydown", skip, true);
    window.addEventListener("pointerdown", skip, true);
    return () => {
      window.removeEventListener("keydown", skip, true);
      window.removeEventListener("pointerdown", skip, true);
    };
  }, []);

  const skipping = phase === "skip";
  const exiting = phase === "exit";

  return (
    <>
      <motion.div
        aria-hidden
        data-testid="intro"
        className="fixed inset-0 z-[200] flex cursor-pointer select-none items-center justify-center overflow-hidden"
        style={{
          background: BRAND.ink,
          ...(exiting ? { maskImage: mask, WebkitMaskImage: mask } : null),
        }}
        initial={{ opacity: 1 }}
        animate={{ opacity: skipping ? 0 : 1 }}
        transition={{ duration: 0.28, ease: "easeOut" }}
        onAnimationComplete={() => skipping && finish()}
      >
        <Backdrop landed={landed} />

        <motion.div animate={landed ? { x: [0, -9, 8, -5, 3, 0], y: [0, 6, -4, 2, 0] } : undefined} transition={{ duration: 0.36, ease: "easeOut" }}>
          <motion.div
            className="relative flex items-end [--m:min(12vw,12vh,96px)]"
            initial={{ scale: 2 }}
            animate={{ scale: at("word") ? 1 : 2 }}
            transition={{ type: "spring", stiffness: 140, damping: 22 }}
          >
            <svg
              viewBox={`0 0 ${PB_VIEWBOX.w} ${PB_VIEWBOX.h}`}
              style={{
                height: "var(--m)",
                width: `calc(var(--m) * ${PB_VIEWBOX.w / PB_VIEWBOX.h})`,
                overflow: "visible",
              }}
            >
              <defs>
                <clipPath id={`glyph-${id}`}>
                  <path d={PB_PATH} />
                </clipPath>
              </defs>

              {/* 1. The outline draws itself in lime. */}
              <motion.path
                d={PB_PATH}
                fill="none"
                stroke={BRAND.lime}
                strokeWidth={7}
                strokeLinejoin="round"
                initial={{ pathLength: 0, opacity: 1 }}
                animate={{ pathLength: 1, opacity: at("drop") ? 0 : 1 }}
                transition={{
                  pathLength: { duration: 1.05, ease: [0.65, 0, 0.35, 1] },
                  opacity: { duration: 0.4 },
                }}
              />

              {/* 2. It fills from the bottom with a scanner line at the front. */}
              <g clipPath={`url(#glyph-${id})`}>
                <motion.rect
                  x={0}
                  width={PB_VIEWBOX.w}
                  height={PB_VIEWBOX.h + 20}
                  fill={BRAND.paper}
                  initial={{ y: PB_VIEWBOX.h + 10 }}
                  animate={{ y: at("fill") ? -10 : PB_VIEWBOX.h + 10 }}
                  transition={{ duration: 0.55, ease: [0.5, 0, 0.2, 1] }}
                />
                <motion.rect
                  x={0}
                  width={PB_VIEWBOX.w}
                  height={14}
                  fill={BRAND.lime}
                  initial={{ y: PB_VIEWBOX.h + 10, opacity: 1 }}
                  animate={{
                    y: at("fill") ? -24 : PB_VIEWBOX.h + 10,
                    opacity: at("drop") ? 0 : 1,
                  }}
                  transition={{
                    y: { duration: 0.55, ease: [0.5, 0, 0.2, 1] },
                    opacity: { duration: 0.2 },
                  }}
                />
              </g>

              {/* 3. The dot drops in, squashes, bounces and sends out a shockwave and pixels. */}
              <motion.circle
                ref={dotRef}
                {...PB_DOT}
                fill={BRAND.lime}
                style={{
                  transformBox: "fill-box",
                  transformOrigin: "50% 100%",
                }}
                initial={{ y: -900, scaleX: 0.85, scaleY: 1.25, opacity: 0 }}
                animate={
                  at("drop")
                    ? {
                        y: [-900, 0, -70, 0],
                        scaleX: [0.85, 1.25, 0.95, 1],
                        scaleY: [1.25, 0.7, 1.08, 1],
                        opacity: 1,
                      }
                    : undefined
                }
                transition={{
                  duration: 0.75,
                  times: [0, 0.5, 0.75, 1],
                  ease: ["easeIn", "easeOut", "easeIn"],
                  opacity: { duration: 0.05 },
                }}
              />
              {landed ? <Impact /> : null}
            </svg>

            {/* 4. The wordmark slides out of the mark. */}
            <motion.div
              className="overflow-hidden whitespace-nowrap"
              initial={{ width: 0 }}
              animate={{ width: at("word") ? "auto" : 0 }}
              transition={{ type: "spring", stiffness: 140, damping: 22 }}
              style={{ marginBottom: "calc(var(--m) * 0.06)" }}
            >
              <div
                className="flex items-baseline pl-[calc(var(--m)*0.3)] font-display font-semibold leading-none tracking-[-0.056em]"
                style={{
                  fontSize: "calc(var(--m) * 0.74)",
                  color: BRAND.paper,
                }}
              >
                {"playbrief".split("").map((ch, i) => (
                  <motion.span
                    key={i}
                    initial={{ y: "70%", opacity: 0, filter: "blur(10px)" }}
                    animate={at("word") ? { y: "0%", opacity: 1, filter: "blur(0px)" } : undefined}
                    transition={{
                      delay: 0.12 + i * 0.035,
                      type: "spring",
                      stiffness: 260,
                      damping: 20,
                    }}
                    className="inline-block"
                  >
                    {ch}
                  </motion.span>
                ))}
                <motion.span
                  initial={{ scale: 0 }}
                  animate={at("word") ? { scale: 1 } : undefined}
                  transition={{
                    delay: 0.5,
                    type: "spring",
                    stiffness: 500,
                    damping: 14,
                  }}
                  className="inline-block"
                  style={{ color: BRAND.lime }}
                >
                  .
                </motion.span>
                <motion.span
                  initial={{ scale: 0.4, opacity: 0, rotate: -8 }}
                  animate={at("word") ? { scale: 1, opacity: 1, rotate: 0 } : undefined}
                  transition={{
                    delay: 0.62,
                    type: "spring",
                    stiffness: 420,
                    damping: 15,
                  }}
                  className="ml-[0.28em] self-center rounded-[0.14em] px-[0.18em] py-[0.08em] text-[0.42em] font-bold tracking-wider"
                  style={{ background: BRAND.lime, color: BRAND.ink }}
                >
                  HQ
                </motion.span>
              </div>
            </motion.div>
          </motion.div>
        </motion.div>

        <motion.p
          className="absolute bottom-[calc(28px+env(safe-area-inset-bottom))] text-[12px] tracking-wide"
          style={{ color: "rgb(253 251 247 / 0.35)" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: exiting ? 0 : 1 }}
          transition={{ delay: exiting ? 0 : 0.9, duration: 0.4 }}
        >
          Click anywhere to skip
        </motion.p>
      </motion.div>
      {exiting ? (
        <motion.div
          aria-hidden
          className="pointer-events-none fixed z-[201] rounded-full"
          style={{
            left: cx,
            top: cy,
            width: ring,
            height: ring,
            x: "-50%",
            y: "-50%",
            border: `2px solid ${BRAND.lime}`,
            boxShadow: `0 0 32px ${BRAND.lime}88, inset 0 0 32px ${BRAND.lime}55`,
          }}
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.75, ease: "easeIn" }}
        />
      ) : null}
    </>
  );
}

/** A faint lime grid and glow that wake up when the dot lands. */
function Backdrop({ landed }: { landed: boolean }) {
  return (
    <>
      <motion.div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `linear-gradient(${BRAND.lime}12 1px, transparent 1px), linear-gradient(90deg, ${BRAND.lime}12 1px, transparent 1px)`,
          backgroundSize: "56px 56px",
          backgroundPosition: "center",
          maskImage: "radial-gradient(ellipse at center, #000 0%, transparent 65%)",
          WebkitMaskImage: "radial-gradient(ellipse at center, #000 0%, transparent 65%)",
        }}
        initial={{ opacity: 0, scale: 1.15 }}
        animate={{ opacity: landed ? 1 : 0.35, scale: 1 }}
        transition={{ duration: 2.4, ease: "easeOut" }}
      />
      <motion.div
        className="pointer-events-none absolute left-1/2 top-1/2 size-[70vmin] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background: `radial-gradient(circle, ${BRAND.lime}26 0%, transparent 62%)`,
        }}
        initial={{ opacity: 0, scale: 0.6 }}
        animate={landed ? { opacity: [0, 1, 0.55], scale: [0.6, 1.15, 1] } : { opacity: 0.15, scale: 0.8 }}
        transition={{ duration: 1.1, ease: "easeOut" }}
      />
    </>
  );
}

/** Shockwave ring and pixel confetti where the dot lands. */
function Impact() {
  const delay = 0;
  const pixels = Array.from({ length: 14 }, (_, i) => {
    const angle = -Math.PI * (0.05 + (0.9 * i) / 13); // fan out upward and sideways
    const dist = 230 + ((i * 53) % 4) * 60;
    return {
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      size: 18 + ((i * 7) % 3) * 9,
      rot: (i % 2 ? 1 : -1) * (90 + i * 20),
    };
  });
  return (
    <g>
      <motion.circle
        cx={PB_DOT.cx}
        cy={PB_DOT.cy}
        fill="none"
        stroke={BRAND.lime}
        initial={{ r: PB_DOT.r, opacity: 0, strokeWidth: 14 }}
        animate={{
          r: [PB_DOT.r, PB_DOT.r * 5],
          opacity: [0.9, 0],
          strokeWidth: [14, 1],
        }}
        transition={{ delay, duration: 0.7, ease: "easeOut" }}
      />
      {pixels.map((p, i) => (
        <motion.rect
          key={i}
          x={PB_DOT.cx - p.size / 2}
          y={PB_DOT.cy + PB_DOT.r - p.size}
          width={p.size}
          height={p.size}
          fill={i % 3 === 0 ? BRAND.paper : BRAND.lime}
          style={{ transformBox: "fill-box", transformOrigin: "center" }}
          initial={{ x: 0, y: 0, opacity: 0, rotate: 0 }}
          animate={{ x: p.x, y: p.y, opacity: [1, 1, 0], rotate: p.rot }}
          transition={{
            delay,
            duration: 0.8,
            ease: [0.2, 0.7, 0.3, 1],
            opacity: { delay, duration: 0.8, times: [0, 0.6, 1] },
          }}
        />
      ))}
    </g>
  );
}
