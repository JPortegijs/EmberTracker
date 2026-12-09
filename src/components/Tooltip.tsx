import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cx } from "../lib/cx";

const SHOW_DELAY_MS = 350;
/** A tooltip opened this soon after another closed shows at once, so moving along a row of icons stays quick. */
const WARM_MS = 300;
const GAP = 8;
const EDGE = 8;
const ARROW_INSET = 12;

/** `data-tip-title` holds a `title` taken off its element while that element is hovered. */
const SELECTOR = "[title], [data-tip], [data-tip-title]";

type Tip = { anchor: Element; text: string };
type Place = { left: number; top: number; arrow: number; below: boolean };

/** Moves the element's `title` aside so the native tooltip never shows, and returns the text to show. */
function take(el: Element) {
  const title = el.getAttribute("title");
  if (title !== null) {
    el.removeAttribute("title");
    el.setAttribute("data-tip-title", title);
  }
  return el.getAttribute("data-tip") || el.getAttribute("data-tip-title") || "";
}

/** Puts the `title` back, unless React set a newer one meanwhile. */
function give(el: Element) {
  const title = el.getAttribute("data-tip-title");
  el.removeAttribute("data-tip-title");
  if (title !== null && !el.hasAttribute("title")) el.setAttribute("title", title);
}

/**
 * The app's tooltip: shows for any element with a `title` (or a `data-tip`, for SVG and other cases where a native
 * title is unwanted). Mount once.
 */
export function Tooltip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current: Element | null = null;
    let shown = false;
    let timer = 0;
    let closedAt = -Infinity;

    const close = () => {
      clearTimeout(timer);
      if (current) give(current);
      if (shown) closedAt = performance.now();
      current = null;
      shown = false;
      setTip(null);
    };

    const open = (el: Element, delay: number) => {
      current = el;
      if (!take(el)) return;
      timer = window.setTimeout(() => {
        const text = take(el);
        if (!text || !el.isConnected) return;
        shown = true;
        setTip({ anchor: el, text });
      }, delay);
    };

    const anchorOf = (target: EventTarget | null) =>
      target instanceof Element ? target.closest(SELECTOR) : null;

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = anchorOf(e.target);
      if (el === current) {
        // React may have set the title again; take it before the native tooltip appears.
        if (el?.hasAttribute("title")) {
          const text = take(el);
          if (shown) setTip({ anchor: el, text });
        }
        return;
      }
      close();
      if (el) open(el, performance.now() - closedAt < WARM_MS ? 0 : SHOW_DELAY_MS);
    };

    const onOut = (e: PointerEvent) => {
      if (!e.relatedTarget) close();
    };

    const onFocusIn = (e: FocusEvent) => {
      const el = anchorOf(e.target);
      if (!el || el === current || !(e.target as Element).matches(":focus-visible")) return;
      close();
      open(el, 0);
    };

    const onFocusOut = (e: FocusEvent) => {
      if (current && !current.contains(e.relatedTarget as Node | null)) close();
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };

    const passive = { capture: true, passive: true } as const;
    document.addEventListener("pointerover", onOver, passive);
    document.addEventListener("pointerout", onOut, passive);
    document.addEventListener("pointerdown", close, passive);
    document.addEventListener("wheel", close, passive);
    document.addEventListener("scroll", close, passive);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerover", onOver, passive);
      document.removeEventListener("pointerout", onOut, passive);
      document.removeEventListener("pointerdown", close, passive);
      document.removeEventListener("wheel", close, passive);
      document.removeEventListener("scroll", close, passive);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", close);
      close();
    };
  }, []);

  useLayoutEffect(() => {
    if (!tip || !ref.current) {
      setPlace(null);
      return;
    }
    const a = tip.anchor.getBoundingClientRect();
    const { width, height } = ref.current.getBoundingClientRect();
    const below = a.top - GAP - height < EDGE;
    const center = a.left + a.width / 2;
    const left = Math.max(EDGE, Math.min(center - width / 2, window.innerWidth - width - EDGE));
    setPlace({
      left,
      top: below ? a.bottom + GAP : a.top - GAP - height,
      arrow: Math.max(ARROW_INSET, Math.min(center - left, width - ARROW_INSET)),
      below,
    });
  }, [tip]);

  if (!tip) return null;
  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      className={cx("tooltip", place?.below && "tooltip--below")}
      style={{
        left: place?.left ?? 0,
        top: place?.top ?? 0,
        visibility: place ? undefined : "hidden",
        ["--tooltip-arrow" as string]: `${place?.arrow ?? 0}px`,
      }}
    >
      {tip.text}
    </div>,
    document.body,
  );
}
