import { useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import AnimatedIcon from "./AnimatedIcon";
import { XIcon } from "./animatedIcons";
import { useDialog } from "../hooks/useDialog";
import { btn } from "./ui";
export default function Drawer({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useDialog(open, ref, onClose, "a,button");
  // Rendered at the page level, not inside the header that holds its trigger: the header is a stacking context, and an
  // overlay inside it can only ever be as high as the header itself.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 bg-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.aside
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ x: 360 }}
            animate={{ x: 0 }}
            exit={{ x: 360 }}
            transition={{ duration: 0.18 }}
            className="absolute right-0 top-0 flex h-full w-full flex-col overflow-hidden bg-bg shadow-dialog md:w-[360px] md:rounded-l-3xl"
          >
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-border pl-5 pr-3">
              <h2 className="text-md font-medium text-text">{title}</h2>
              <button
                aria-label="Close"
                onClick={onClose}
                className={btn("secondary", "sm", true)}
              >
                <AnimatedIcon icon={XIcon} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{children}</div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
