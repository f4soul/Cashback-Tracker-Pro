import React, {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Dialog } from "@headlessui/react";
import { ArrowUp, X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { createPortal } from "react-dom";
import { clsx } from "clsx";
import { registerModal } from "../../utils/scrollLock";
import { useModalScrollLock } from "../../hooks/useModalScrollLock";
import {
  ModalScrollContext,
  ModalScrollContextValue,
} from "../../hooks/useModalScroll";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  headerContent?: React.ReactNode;
  children: React.ReactNode;
  /**
   * Режим адаптивного позиционирования:
   * - "form" (по умолчанию): мобильные = Bottom Sheet (items-end), с sm (640px+) = по центру (sm:items-center)
   * - "view": все сенсорные устройства (телефоны и планшеты) = Bottom Sheet (items-end),
   *           устройства с мышью/трекпадом = по центру (pointer-fine:items-center)
   * - "sheet": Bottom Sheet на всех устройствах
   */
  adaptiveMode?: "form" | "view" | "sheet";
  isBottomSheet?: boolean;
  isFixedHeight?: boolean;
  size?: "default" | "wide";
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  headerContent,
  children,
  adaptiveMode,
  isBottomSheet = false,
  isFixedHeight = false,
  size = "default",
}) => {
  const modalId = useId();
  const onCloseRef = useRef(onClose);
  const modalPanelRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isScrollingToTopRef = useRef(false);
  const [isScrolledDown, setIsScrolledDown] = useState(false);
  const [scrollBadgeCount, setScrollBadgeCount] = useState(0);

  useModalScrollLock(isOpen, modalPanelRef);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    return registerModal(modalId, () => {
      onCloseRef.current();
    });
  }, [isOpen, modalId]);

  const setScrollContainerNode = useCallback((node: HTMLDivElement | null) => {
    scrollContainerRef.current = node;
    if (!node) {
      isScrollingToTopRef.current = false;
      setIsScrolledDown(false);
      setScrollBadgeCount(0);
    }
  }, []);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const scrollTop = e.currentTarget.scrollTop;
    if (scrollTop <= 2) {
      isScrollingToTopRef.current = false;
    }
    const nextScrolled = scrollTop > 140;
    setIsScrolledDown((prev) => (prev !== nextScrolled ? nextScrolled : prev));
  }, []);

  const handleUserScrollStart = useCallback(() => {
    isScrollingToTopRef.current = false;
  }, []);

  const scrollToTop = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    isScrollingToTopRef.current = true;
    el.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const scrollContextValue = useMemo<ModalScrollContextValue>(
    () => ({
      isScrolledDown,
      scrollToTop,
      setScrollBadgeCount,
      scrollContainerRef,
      isScrollingToTopRef,
    }),
    [isScrolledDown, scrollToTop],
  );

  // По умолчанию просмотр данных (isBottomSheet=true) использует pointer-fine:items-center,
  // а формы ввода — sm:items-center.
  const resolvedMode = adaptiveMode ?? (isBottomSheet ? "view" : "form");

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <Dialog
          static
          __demoMode
          as="div"
          className="relative z-[70]"
          open={isOpen}
          onClose={onClose}
        >
          {/* Матовый глубокий бэкдроп без тяжёлого полноэкранного backdrop-blur */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{
              opacity: 0,
              transition: { duration: 0.18, ease: "easeInOut" },
            }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="fixed inset-0 md:left-[280px] bg-slate-950/60 dark:bg-[#02040A]/90"
            aria-hidden="true"
            onClick={onClose}
          />

          {/* Внешний позиционирующий контейнер БЕЗ overflow-y-auto (скролл строго внутри карточки) */}
          <div
            className={clsx(
              "fixed inset-0 md:left-[280px] flex justify-center pointer-events-none",
              resolvedMode === "view" &&
                "items-end sm:pointer-fine:items-center p-0 sm:pointer-fine:p-4",
              resolvedMode === "form" &&
                "items-end sm:items-center p-0 sm:p-4",
              resolvedMode === "sheet" &&
                "items-end p-0 md:px-4 md:pt-4 md:pb-0",
            )}
          >
            {/* Единый монолитный анимируемый блок с пружинной физикой.
                Отступление от AGENTS.md (п.5): исключён дробный scale (0.98 -> 1) и постоянный will-change-transform,
                так как при пружинной анимации дробное масштабирование заставляет GPU растеризовать текст в текстуру
                и перерисовывать глифы в конце анимации («эффект плавления шрифтов»). */}
            <Dialog.Panel as={Fragment}>
              <motion.div
                ref={modalPanelRef}
                initial={{ opacity: 0, y: 48 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  y: 32,
                  transition: { duration: 0.18, ease: "easeInOut" },
                }}
                transition={{
                  type: "spring",
                  stiffness: 380,
                  damping: 32,
                  mass: 0.8,
                }}
                className={clsx(
                  "relative w-full flex flex-col overflow-hidden pointer-events-auto bg-white dark:bg-[var(--surface-2)] [backface-visibility:hidden] antialiased border-[var(--border-hairline)]",
                  size === "wide" ? "md:max-w-[640px]" : "md:max-w-[500px]",
                  resolvedMode === "view" &&
                    clsx(
                      "rounded-t-modal rounded-b-none sm:pointer-fine:rounded-modal border-t sm:pointer-fine:border shadow-[var(--elevation-highlight),0_-10px_40px_rgba(0,0,0,0.12)] dark:shadow-[var(--elevation-highlight),0_-10px_40px_rgba(0,0,0,0.45)] sm:pointer-fine:shadow-[var(--elevation-highlight),0_20px_60px_rgba(0,0,0,0.15)] dark:sm:pointer-fine:shadow-[var(--elevation-highlight),0_20px_60px_rgba(0,0,0,0.5)]",
                      isFixedHeight
                        ? "h-[88dvh] sm:pointer-fine:h-[82vh]"
                        : "max-h-[90dvh] sm:pointer-fine:max-h-[85vh]",
                    ),
                  resolvedMode === "form" &&
                    clsx(
                      "rounded-t-modal rounded-b-none sm:rounded-modal border-t sm:border shadow-[var(--elevation-highlight),0_-10px_40px_rgba(0,0,0,0.12)] dark:shadow-[var(--elevation-highlight),0_-10px_40px_rgba(0,0,0,0.45)] sm:shadow-[var(--elevation-highlight),0_20px_60px_rgba(0,0,0,0.15)] dark:sm:shadow-[var(--elevation-highlight),0_20px_60px_rgba(0,0,0,0.5)]",
                      isFixedHeight
                        ? "h-[90dvh] sm:h-[85vh]"
                        : "max-h-[90dvh] sm:max-h-[85vh]",
                    ),
                  resolvedMode === "sheet" &&
                    clsx(
                      "rounded-t-modal rounded-b-none border-t md:border-x shadow-[var(--elevation-highlight),0_-10px_40px_rgba(0,0,0,0.12)] dark:shadow-[var(--elevation-highlight),0_-10px_40px_rgba(0,0,0,0.45)]",
                      isFixedHeight ? "h-[90dvh]" : "max-h-[90dvh]",
                    ),
                )}
              >
                <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-5 sm:py-3.5 border-b border-[var(--border-hairline)] bg-transparent shrink-0">
                  <Dialog.Title
                    as="h3"
                    className="text-base sm:text-lg font-bold text-[var(--text-primary)] tracking-tight truncate"
                  >
                    {title}
                  </Dialog.Title>
                  <div className="flex items-center gap-2 shrink-0">
                    <AnimatePresence initial={false}>
                      {isScrolledDown && (
                        <motion.button
                          key="modal-scroll-top"
                          type="button"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.15, ease: "easeOut" }}
                          onClick={scrollToTop}
                          className="h-8 px-3 rounded-full bg-[var(--fill)] hover:bg-[var(--fill-hover)] border border-[var(--border-hairline)] text-[12px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-[background-color,color,border-color,transform] active:scale-95 cursor-pointer"
                          title="Прокрутить в начало окна"
                        >
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                          <span className="leading-none">Наверх</span>
                          {scrollBadgeCount > 0 && (
                            <>
                              <span
                                className="w-px h-3 bg-[var(--border-strong)] shrink-0"
                                aria-hidden="true"
                              />
                              <span className="leading-none font-bold tabular-nums text-[var(--accent-color)]">
                                {scrollBadgeCount}
                              </span>
                            </>
                          )}
                        </motion.button>
                      )}
                    </AnimatePresence>
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-8 h-8 -mr-1 rounded-full bg-[var(--fill)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--fill-hover)] transition-[background-color,color,transform] cursor-pointer active:scale-95 shrink-0"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                {headerContent}
                <ModalScrollContext.Provider value={scrollContextValue}>
                  <div
                    ref={setScrollContainerNode}
                    onScroll={handleScroll}
                    onWheel={handleUserScrollStart}
                    onTouchStart={handleUserScrollStart}
                    className="px-3 pt-3 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)+0.5rem))] sm:px-4 sm:pt-4 sm:pb-[max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))] overflow-y-auto overscroll-contain [overflow-anchor:none] w-full flex-1 min-h-0 scrollbar-hide flex flex-col"
                  >
                    {children}
                  </div>
                </ModalScrollContext.Provider>
              </motion.div>
            </Dialog.Panel>
          </div>
        </Dialog>
      )}
    </AnimatePresence>,
    document.body,
  );
};


