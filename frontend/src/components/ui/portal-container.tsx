"use client";

import { createContext, useContext } from "react";

/**
 * Element that floating content (select lists, popovers) portals into. An overlay such as a side
 * sheet provides its own element so the list stacks above the overlay instead of under it.
 */
export const PortalContainerContext = createContext<HTMLElement | null>(null);

export function usePortalContainer(): HTMLElement | undefined {
  return useContext(PortalContainerContext) ?? undefined;
}
