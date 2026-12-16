/** A label to place, centered on `x`, `y`, as wide and tall as `width` and `height` at full size; all in pixels. */
export type Label = { x: number; y: number; width: number; height: number };
/** Where a label went: its size as a share of full size, and its offset from where it wanted to be, in pixels. */
export type Placement = { scale: number; dy: number };

/** Sizes tried in turn when a label doesn't fit, then offsets up and down at each size, in label heights. */
const SCALES = [1, 0.85, 0.72, 0.6];
const SHIFT = 1.25;
const TRIES = [
  ...SCALES.map(scale => ({ scale, shift: 0 })),
  ...SCALES.flatMap(scale => [-SHIFT, SHIFT].map(shift => ({ scale, shift }))),
];

/**
 * Places labels in order without overlapping, at least `gapX` apart side by side and `gapY` one above the other: each
 * at full size where it can, else smaller, else a little above or below. Null for a label that fits nowhere, which is
 * better left out than drawn over another.
 */
export function placeLabels(labels: Label[], gapX: number, gapY: number): (Placement | null)[] {
  const placed: { left: number; top: number; right: number; bottom: number }[] = [];
  return labels.map(l => {
    for (const { scale, shift } of TRIES) {
      const [w, h] = [l.width * scale, l.height * scale];
      const dy = shift * h;
      const box = { left: l.x - w / 2, right: l.x + w / 2, top: l.y + dy - h / 2, bottom: l.y + dy + h / 2 };
      const clear = placed.every(
        p =>
          box.right + gapX <= p.left ||
          box.left - gapX >= p.right ||
          box.bottom + gapY <= p.top ||
          box.top - gapY >= p.bottom,
      );
      if (clear) {
        placed.push(box);
        return { scale, dy };
      }
    }
    return null;
  });
}

let context: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();

const canvasFont = (font: string) => `700 100px ${font}`;

/** Loads the bold `font` that `textWidth` measures; until then it measures a fallback font. */
export const loadLabelFont = async (font: string) => {
  await document.fonts?.load(canvasFont(font));
};

/**
 * The width of `text` in pixels at `fontSize`, in bold `font`, in capitals and spaced by `spacing` em. Measured in a
 * fallback font until `loadLabelFont` is done, and only remembered after.
 */
export function textWidth(text: string, fontSize: number, font: string, spacing: number) {
  const key = `${font}|${text}`;
  let at100 = widths.get(key);
  if (at100 === undefined) {
    context ??= typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
    const upper = text.toUpperCase();
    if (context) {
      context.font = canvasFont(font);
      at100 = context.measureText(upper).width + spacing * 100 * upper.length;
      if (document.fonts?.check(canvasFont(font))) widths.set(key, at100);
    } else {
      at100 = (0.75 + spacing) * 100 * upper.length;
    }
  }
  return (at100 * fontSize) / 100;
}
