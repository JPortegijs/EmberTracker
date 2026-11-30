import { cx } from "../lib/cx";

function Art({ className }: { className?: string }) {
  return (
    <svg className={cx("contours__art", className)} viewBox="0 0 760 420">
      <path d="M420 60c80-30 190-10 230 50s10 140-70 170-200 20-250-30-10-160 90-190z" />
      <path d="M440 90c60-20 150-5 180 40s5 110-55 130-160 15-195-25-5-125 70-145z" />
      <path d="M465 120c40-12 105 0 125 30s0 75-40 88-110 10-132-18 0-85 47-100z" />
      <path d="M490 148c22-6 60 2 70 18s0 42-24 48-60 4-70-10 2-48 24-56z" />
      <path d="M120 380c90-60 220-70 300-30s170 70 300 10" />
      <path d="M100 410c100-55 240-60 320-25s180 65 320 10" />
      <path d="M170 20c40 40 30 100-20 130" />
    </svg>
  );
}

/**
 * Faint map contour lines behind a panel's content: in the top-right corner, or with `mirrored` also turned around in
 * the bottom-left one. The parent must be positioned.
 */
export function Contours({ mirrored }: { mirrored?: boolean }) {
  return (
    <div className={cx("contours", mirrored && "contours--mirrored")} aria-hidden="true">
      <Art />
      {mirrored && <Art className="contours__art--turned" />}
    </div>
  );
}
