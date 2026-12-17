import { cn } from "@/lib/utils";

/**
 * The playbrief mark: the linked "pb" with the lime dot, traced from the icon on play-brief.com.
 * Coordinates are in a 661 x 514 box; the dot is a separate circle so it can be colored and
 * animated on its own (see Intro.tsx).
 */
export const PB_VIEWBOX = { w: 661, h: 514 };
export const PB_DOT = { cx: 606.5, cy: 359.5, r: 53.5 };
export const PB_PATH =
  "M270.9 2L275 1.4L331 1.8L338 3.5L343 5.8L348 9.7L351.4 14L354.4 21L355.5 28L355.5 127L356 128.1L375 121.7L397 117.7L419 117L444 119.9L453 121.8L466 125.7L484.8 134L493 138.7L504.9 147L520 160.8L530.3 173L541.5 191L547.4 203L551.3 213L556.2 230L559.4 249L560.3 269L559.2 284L555.3 305L551.3 318L544.2 335L537.4 347L528.4 360L516.1 374L507 382.3L494 392L482 399.3L470 405.1L453 411.3L430 416.2L411 417.6L391 417.4L371 415.2L361 413.1L339 406.1L326 400.2L314 393.1L302 384.1L294 377.1L279.7 361L269.5 346L261.5 331L217.4 231L212.2 223L204.8 215L200 210.9L193 206.5L185 202.8L177 200.5L166 198.9L158 198.6L148 199.5L139 201.6L124 207.5L117 211.5L109 217.6L101.5 225L96.7 231L92.7 237L87.7 247L83.6 263L83.6 281L84.9 288L88.7 300L91.6 306L96.6 314L101.5 320L111 328.3L119 333.2L126 336.3L133 338.4L144 340.1L152 340.3L161 339.3L169 337.5L178 334.1L187 329.3L196 323.2L203 317L211.2 308L217.1 300L223 289.7L225.1 293L247.6 343L255.7 357L261.9 366L261.7 367L258 370.5L241.5 384L229 392.2L216 399.3L200 406.1L187.9 410L174 413.2L163 414.6L153 415.4L140 415.3L123 413.2L106 408.3L88 399.5L87 399.9L86.9 511L86.1 512L3 512.2L2 512.1L1.3 511L1.3 267L2.5 252L4.9 238L10.6 220L17.5 205L23.8 194L36.8 176L48 163.8L63 150.8L79 139.8L98 129.9L118 122.7L136 118.8L157 116.8L178 117.6L194 119.9L212 124.8L226.8 131L243 141L251 147.4L264.1 161L274.3 174L289.4 196L298.1 212L334.7 293L341.9 306L348.8 315L355.1 321L364 327.5L374 332.4L383 335.4L392 337.2L406 337.8L421 335.4L434 330.4L441 326.3L449 320.3L457 312L465.3 300L468.2 294L471.2 285L473.3 274L473.3 260L470.1 245L465.3 234L457 222.1L447 212.6L435 205.5L425 201.6L410 198.8L399 198.6L386 200.7L374 204.7L361 211.6L350 219.7L337 232.6L330 241.5L329 241L309.2 197L299.3 180L282.3 157L274 147.3L263.7 137L263.5 12L265.6 6L268 3.5Z";

export const BRAND = { ink: "#0c0d0a", paper: "#fdfbf7", lime: "#d5ff45" };

/** The bare mark in the current text color with the lime dot. `size` is the height. */
export function Mark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      height={size}
      width={(size * PB_VIEWBOX.w) / PB_VIEWBOX.h}
      viewBox={`0 0 ${PB_VIEWBOX.w} ${PB_VIEWBOX.h}`}
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <path d={PB_PATH} fill="currentColor" />
      <circle {...PB_DOT} fill={BRAND.lime} />
    </svg>
  );
}

/** The app icon: the mark on an ink tile, like the favicon. */
export function Logo({ size = 22 }: { size?: number }) {
  const s = 640 / PB_VIEWBOX.w; // the mark fills 64% of the tile
  const x = (1000 - PB_VIEWBOX.w * s) / 2;
  const y = (1000 - PB_VIEWBOX.h * s) / 2;
  return (
    <svg width={size} height={size} viewBox="0 0 1000 1000" aria-hidden="true" className="shrink-0">
      <rect width="1000" height="1000" rx="230" fill={BRAND.ink} />
      <g transform={`translate(${x} ${y}) scale(${s})`}>
        <path d={PB_PATH} fill={BRAND.paper} />
        <circle {...PB_DOT} fill={BRAND.lime} />
      </g>
    </svg>
  );
}

/** "playbrief." set like on play-brief.com, with the HQ tag. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-baseline font-display text-[16px] font-semibold leading-none tracking-[-0.056em]", className)}>
      playbrief<span className="text-accent-ink">.</span>
      <span className="ml-1.5 self-center rounded bg-fg px-1 py-0.5 text-[9.5px] font-bold tracking-wider text-bg">HQ</span>
    </span>
  );
}
