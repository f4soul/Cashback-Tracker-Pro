import { createContext, useContext } from "react";

export interface ModalScrollContextValue {
  isScrolledDown: boolean;
  scrollToTop: () => void;
  setScrollBadgeCount: (count: number) => void;
}

export const ModalScrollContext = createContext<ModalScrollContextValue>({
  isScrolledDown: false,
  scrollToTop: () => {},
  setScrollBadgeCount: () => {},
});

export const useModalScroll = (): ModalScrollContextValue =>
  useContext(ModalScrollContext);
