import { type MouseEvent, type ReactNode, useEffect, useRef } from "react";

interface Props {
  open: boolean;
  onClose: () => void;
  /** When false, Esc and backdrop taps do not close the dialog. */
  dismissable?: boolean;
  className?: string;
  labelledBy: string;
  children: ReactNode;
}

export function Modal({ open, onClose, dismissable = true, className = "", labelledBy, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);

  useEffect(() => {
    const dialog = ref.current!;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const outside = (e: MouseEvent<HTMLDialogElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
  };

  return (
    <dialog
      ref={ref}
      className={`sheet ${className}`}
      aria-labelledby={labelledBy}
      onCancel={(e) => dismissable || e.preventDefault()}
      onClose={() => {
        // Browsers close on a second Esc even when the first was cancelled.
        if (!dismissable && open) ref.current?.showModal();
        else onClose();
      }}
      onPointerDown={(e) => (pressedOutside.current = e.target === e.currentTarget && outside(e))}
      onClick={(e) => dismissable && pressedOutside.current && outside(e) && onClose()}
    >
      {children}
    </dialog>
  );
}
