"use client";

import { useEffect, useRef, useState } from "react";

/* Drag players around the squad picker with a finger or a mouse. Pointer events, so it works on phones
 * (the browser's own drag and drop doesn't). Anything with data-drop="…" is a place to drop. A short
 * press without moving is still a tap, so the tap buttons keep working. */
export type DragState = { pid: string; label: string; x: number; y: number; over: string | null } | null;

function scrollParent(el: Element | null): HTMLElement | null {
  for (let n = el?.parentElement ?? null; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n;
  }
  return document.scrollingElement as HTMLElement | null;
}

export function useDragPlayers(onDrop: (pid: string, target: string) => void) {
  const [drag, setDrag] = useState<DragState>(null);
  const start = useRef<{ pid: string; label: string; x: number; y: number; el: Element; id: number } | null>(null);
  const live = useRef(false);
  const justDragged = useRef(false);
  const scroller = useRef<HTMLElement | null>(null);
  const edge = useRef(0);
  const drop = useRef(onDrop);
  drop.current = onDrop;

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (live.current && edge.current && scroller.current) scroller.current.scrollTop += edge.current;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const targetAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest("[data-drop]") as HTMLElement | null)?.dataset.drop ?? null;
    const move = (e: PointerEvent) => {
      const s = start.current;
      if (!s || e.pointerId !== s.id) return;
      if (!live.current) {
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < 8) return;
        live.current = true;
        scroller.current = scrollParent(s.el);
        navigator.vibrate?.(10);
      }
      e.preventDefault();
      // Near the top or bottom of the screen: scroll, so you can reach the pitch from the list on a phone.
      const h = window.innerHeight;
      edge.current = e.clientY < 70 ? -12 : e.clientY > h - 70 ? 12 : 0;
      setDrag({ pid: s.pid, label: s.label, x: e.clientX, y: e.clientY, over: targetAt(e.clientX, e.clientY) });
    };
    const up = (e: PointerEvent) => {
      const s = start.current;
      if (!s || e.pointerId !== s.id) return;
      start.current = null;
      edge.current = 0;
      if (live.current) {
        live.current = false;
        justDragged.current = true;
        setTimeout(() => (justDragged.current = false), 50);
        const t = targetAt(e.clientX, e.clientY);
        setDrag(null);
        if (t) drop.current(s.pid, t);
      }
    };
    const cancel = () => {
      start.current = null;
      live.current = false;
      edge.current = 0;
      setDrag(null);
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
  }, []);

  /** Spread onto anything that can be picked up. */
  const handle = (pid: string, label: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      start.current = { pid, label, x: e.clientX, y: e.clientY, el: e.currentTarget, id: e.pointerId };
    },
    // Stops the page scrolling instead of dragging on touch screens.
    style: { touchAction: "none" as const },
  });
  /** True straight after a drag ends, so the click that follows it is ignored. */
  const wasDrag = () => justDragged.current;
  return { drag, handle, wasDrag };
}
