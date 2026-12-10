import { cn } from "@/lib/utils";

// MD Fashion Center brand assets: exact vector paths from the official logo (MD Fashion_Logo.pdf).

const MONOGRAM =
  "M423.186 504.243C422.930 512.518 420.829 520.741 416.980 528.074C402.880 554.942 369.076 563.946 341.088 556.932C327.247 553.462 314.228 546.132 304.924 535.203C299.134 528.403 294.394 520.683 289.804 513.203L289.754 513.123C289.324 512.413 277.104 491.613 271.404 481.903L271.404 539.903L261.904 539.903L261.904 450.393L270.474 450.393L270.984 451.393C272.214 453.813 276.384 462.013 278.384 466.013C284.004 477.203 297.924 502.403 302.184 510.023L306.974 502.193L338.654 450.393L352.364 450.393L352.364 539.633C350.074 539.353 347.834 538.943 345.704 538.403C342.754 537.653 340.074 536.773 337.624 535.743L337.624 470.293C337.624 470.293 308.205 518.516 307.468 519.723C309.585 523.392 313.310 527.920 318.724 532.873C318.724 532.873 325.576 539.355 334.294 543.043C359.601 553.748 393.132 546.613 406.919 521.442C414.047 508.427 414.828 492.119 408.976 478.482C397.395 451.492 364.542 439.660 336.945 441.639C354.511 439.367 372.917 441.491 388.671 449.587C404.425 457.684 417.246 472.098 421.581 489.272C422.814 494.156 423.342 499.209 423.186 504.243";

/** The MD monogram in Artisan Sand. Size it with a width class; the height follows. */
export function BrandMonogram({ className }: { className?: string }) {
  return (
    <svg viewBox="261.904 439.367 161.438 124.579" className={cn("h-auto w-8 shrink-0 fill-brand", className)} aria-hidden>
      <path d={MONOGRAM} />
    </svg>
  );
}

/**
 * Full lockup. Navy wordmark on light surfaces, all-sand on dark; CSS picks, so no theme flash.
 * Size it with a height class (fits a bar) or a width class (the other follows the artwork).
 */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={cn("flex", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, nothing to optimize */}
      <img src="/md-fashion-center-logo.svg" alt="MD Fashion Center" className="h-full max-h-full w-auto max-w-full dark:hidden" />
      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, nothing to optimize */}
      <img src="/md-fashion-center-logo-sand.svg" alt="MD Fashion Center" className="hidden h-full max-h-full w-auto max-w-full dark:block" />
    </span>
  );
}
