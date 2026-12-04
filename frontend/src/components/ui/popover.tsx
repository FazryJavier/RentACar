"use client";

import { Popover as PopoverPrimitive } from "radix-ui";
import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/cn";
import { usePortalContainer } from "./portal-container";

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;

export function PopoverContent({
  className,
  align = "start",
  sideOffset = 8,
  collisionPadding = 8,
  ...props
}: ComponentPropsWithRef<typeof PopoverPrimitive.Content>) {
  const container = usePortalContainer();
  return (
    <PopoverPrimitive.Portal container={container}>
      <PopoverPrimitive.Content
        {...props}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          "border-border bg-surface z-(--z-dropdown) rounded-lg border p-4 shadow-lg",
          // Short screens: stay inside the viewport and scroll instead of overflowing it.
          "max-h-(--radix-popover-content-available-height) overflow-y-auto",
          "motion-safe:data-[state=open]:animate-slide-in motion-reduce:data-[state=open]:animate-fade-in",
          className,
        )}
      />
    </PopoverPrimitive.Portal>
  );
}
