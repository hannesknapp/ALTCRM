export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
      <rect width="64" height="64" rx="14" fill="#0b0c0a" />
      <path d="M9 16h12c8 0 13 5 13 13s-5 13-13 13h-5v8H9V16zm7 7v12h5c4 0 6-2 6-6s-2-6-6-6h-5z" fill="#f3f0e7" />
      <path d="M38 16h10c7 0 11 3 11 9 0 4-2 6-4 7 3 1 5 4 5 8 0 7-4 10-12 10H38V16zm7 7v6h3c3 0 4-1 4-3s-1-3-4-3h-3zm0 13v7h3c3 0 5-1 5-3s-2-4-5-4h-3z" fill="#d5ff45" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-baseline gap-1 font-display text-[15px] font-semibold leading-none">
      playbrief<span className="text-accent-ink">.</span>
      <span className="ml-0.5 rounded bg-fg px-1 py-0.5 text-[9.5px] font-bold tracking-wider text-bg">HQ</span>
    </span>
  );
}
