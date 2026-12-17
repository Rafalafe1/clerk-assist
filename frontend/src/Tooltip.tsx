// Accessible tooltip (WCAG 1.4.13 content on hover or focus): opens on hover and keyboard focus,
// stays open while the pointer is over it, closes on Escape without moving focus, and is linked to
// its trigger with aria-describedby. Built on Floating UI.
import {
  autoUpdate,
  flip,
  FloatingPortal,
  offset,
  safePolygon,
  shift,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useRole,
} from "@floating-ui/react";
import { cloneElement, useState, type ReactElement, type ReactNode } from "react";

export function Tooltip({ content, children }: { content: ReactNode; children: ReactElement<Record<string, unknown>> }) {
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: "top",
    whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip(), shift({ padding: 8 })],
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useHover(context, { move: false, delay: { open: 150, close: 100 }, handleClose: safePolygon() }),
    useFocus(context),
    useDismiss(context),
    useRole(context, { role: "tooltip" }),
  ]);
  return (
    <>
      {cloneElement(children, getReferenceProps({ ref: refs.setReference, ...children.props }))}
      {open && (
        <FloatingPortal>
          <div ref={refs.setFloating} style={floatingStyles} className="tooltip" {...getFloatingProps()}>
            {content}
          </div>
        </FloatingPortal>
      )}
    </>
  );
}

/** A small "?" button that explains a term. Use beside text that is not itself focusable. */
export function InfoTip({ about, children }: { about: string; children: ReactNode }) {
  return (
    <Tooltip content={children}>
      <button type="button" className="info-tip" aria-label={`About ${about}`}>
        ?
      </button>
    </Tooltip>
  );
}
