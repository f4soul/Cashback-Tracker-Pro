import React, { createContext, useContext } from "react";

export interface ModalScrollContextValue {
  isScrolledDown: boolean;
  scrollToTop: () => void;
  setScrollBadgeCount: (count: number) => void;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  isScrollingToTopRef: React.RefObject<boolean>;
}

const defaultScrollContainerRef: React.RefObject<HTMLDivElement | null> = {
  current: null,
};

const defaultIsScrollingToTopRef: React.RefObject<boolean> = {
  current: false,
};

export const ModalScrollContext = createContext<ModalScrollContextValue>({
  isScrolledDown: false,
  scrollToTop: () => {},
  setScrollBadgeCount: () => {},
  scrollContainerRef: defaultScrollContainerRef,
  isScrollingToTopRef: defaultIsScrollingToTopRef,
});

export const useModalScroll = (): ModalScrollContextValue =>
  useContext(ModalScrollContext);


