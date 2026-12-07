import { useUi } from "../state/ui";

/**
 * Drag handle that resizes a neighbouring pane. While dragging, the pane's
 * style is changed directly (once per animation frame) and React state is
 * updated only on release, so the workspace doesn't re-render per mouse move.
 * `sign` is +1 when dragging right/down grows the pane.
 */
export function Splitter({
  axis,
  target,
  sign,
  min,
  max,
  onResize,
}: {
  axis: "x" | "y";
  target: React.RefObject<HTMLElement | null>;
  sign: 1 | -1;
  min: number;
  max: () => number;
  onResize: (px: number) => void;
}) {
  function onPointerDown(e: React.PointerEvent) {
    const el = target.current;
    if (!el || e.button !== 0) return;
    e.preventDefault();
    // Keep receiving moves even when the pointer passes over a native browser view.
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const prop = axis === "x" ? "width" : "height";
    const start = axis === "x" ? e.clientX : e.clientY;
    const startSize = axis === "x" ? el.offsetWidth : el.offsetHeight;
    let size = startSize;
    let frame = 0;
    useUi.getState().setDragging(true);
    document.body.classList.add(axis === "x" ? "resizing-x" : "resizing-y");

    const move = (ev: PointerEvent) => {
      const pos = axis === "x" ? ev.clientX : ev.clientY;
      size = Math.max(min, Math.min(max(), startSize + sign * (pos - start)));
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          el.style[prop] = `${size}px`;
        });
      }
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      cancelAnimationFrame(frame);
      el.style[prop] = `${size}px`;
      document.body.classList.remove("resizing-x", "resizing-y");
      useUi.getState().setDragging(false);
      onResize(size);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  return <div className={`splitter splitter-${axis}`} onPointerDown={onPointerDown} />;
}
