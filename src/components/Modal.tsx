import { useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import AnimatedIcon from "./AnimatedIcon";
import { XIcon } from "./animatedIcons";
import { useDialog } from "../hooks/useDialog";
import { btn } from "./ui";
/** Footer bar for dialogs: hairline divider, actions right, sticky on the full-screen mobile sheet. */
export const ModalFooter = ({ children }: { children: React.ReactNode }) => (
  <div className="-mx-6 -mb-6 mt-6 flex justify-end gap-2 border-t border-border bg-bg px-6 py-4 max-sm:sticky max-sm:bottom-0">
    {children}
  </div>
);
export default function Modal({
  open,
  title,
  onClose,
  children,
  dismissible = true,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** False for a moment that must not be skipped (a request in flight, a countdown): no close button, Escape or backdrop click. */
  dismissible?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = dismissible ? onClose : () => {};
  useDialog(open, ref, close, "input:not([readonly]),textarea,select");
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 grid bg-scrim sm:place-items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && close()}
        >
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: 8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 8, opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="flex h-full w-full flex-col overflow-hidden bg-bg shadow-dialog sm:h-auto sm:max-h-full sm:max-w-[460px] sm:rounded-4xl"
          >
            <div className="flex items-center justify-between gap-3 px-6 pb-2 pt-5">
              <h2 className="text-md font-medium text-text">{title}</h2>
              {dismissible && (
                <button
                  aria-label="Close"
                  onClick={onClose}
                  className={btn("secondary", "sm", true)}
                >
                  <AnimatedIcon icon={XIcon} />
                </button>
              )}
            </div>
            {/* Still scrolls when the viewport is short; the bar itself is hidden. Content swapping inside (opacity + a few px of
                travel, footer flush with the bottom edge) makes the box overflow for a few frames, which is what used to flash a scrollbar. */}
            <div className="flex-1 overflow-y-auto px-6 pb-6 pt-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {children}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
