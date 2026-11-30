"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useToast } from "@/components/ui";
import { mapAdminError } from "@/lib/admin-api";
import {
  ACTION_CONFLICT_CODES,
  ALREADY_PROCESSED_MESSAGE,
  adminBookingKeys,
  adminBookingsApi,
  adminPaymentsApi,
  type AdminAction,
} from "@/lib/admin-bookings";
import { ApiError } from "@/lib/api";
import type { ActionValues } from "./action-dialog";
import { ACTION_LABEL } from "./labels";

export type ActionTarget = { action: AdminAction; bookingId: number; paymentId: number | null };

const SUCCESS: Record<AdminAction, string> = {
  verify_payment: "Pembayaran diterima, pemesanan dikonfirmasi",
  reject_payment: "Bukti pembayaran ditolak",
  start: "Pemesanan ditandai berjalan",
  complete: "Pemesanan ditandai selesai",
  cancel: "Pemesanan dibatalkan",
  reject: "Pemesanan ditolak",
};

function run(target: ActionTarget, values: ActionValues): Promise<unknown> {
  const { action, bookingId, paymentId } = target;
  switch (action) {
    case "verify_payment":
      return adminPaymentsApi.verify(paymentId!);
    case "reject_payment":
      return adminPaymentsApi.reject(paymentId!, values.reason ?? "");
    case "start":
      return adminBookingsApi.start(bookingId, values.odometer ?? 0);
    case "complete":
      return adminBookingsApi.complete(bookingId, values.odometer ?? 0, values.notes ?? "");
    case "cancel":
      return adminBookingsApi.cancel(bookingId, values.reason ?? "");
    case "reject":
      return adminBookingsApi.reject(bookingId, values.reason ?? "");
  }
}

/**
 * Runs one admin action on a booking or payment. A 409 from another admin acting first closes
 * the dialog with a toast and reloads; other errors stay in the dialog.
 */
export function useBookingAction() {
  const client = useQueryClient();
  const toast = useToast();
  const [target, setTarget] = useState<ActionTarget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  // The dialog unmounts on close, so focus is returned to the button that opened it by hand.
  const trigger = useRef<HTMLElement | null>(null);

  function refresh(bookingId: number) {
    void client.invalidateQueries({ queryKey: adminBookingKeys.detail(bookingId) });
    void client.invalidateQueries({ queryKey: [adminBookingKeys.list] });
    void client.invalidateQueries({ queryKey: [adminBookingKeys.queue] });
    void client.invalidateQueries({ queryKey: adminBookingKeys.queueCount });
  }

  function close() {
    setTarget(null);
    setError(null);
    setFieldErrors({});
    const element = trigger.current;
    trigger.current = null;
    window.requestAnimationFrame(() => {
      if (element?.isConnected) {
        element.focus();
      }
    });
  }

  const mutation = useMutation({
    mutationFn: ({ current, values }: { current: ActionTarget; values: ActionValues }) =>
      run(current, values),
    onSuccess: (_data, { current }) => {
      toast.show({ tone: "success", title: SUCCESS[current.action] });
      refresh(current.bookingId);
      close();
    },
    onError: (failure, { current }) => {
      const code = failure instanceof ApiError ? failure.errors[0]?.code : undefined;
      if (
        failure instanceof ApiError &&
        failure.status === 409 &&
        code &&
        ACTION_CONFLICT_CODES.includes(code)
      ) {
        toast.show({ tone: "error", title: ALREADY_PROCESSED_MESSAGE });
        refresh(current.bookingId);
        close();
        return;
      }
      const mapped = mapAdminError(failure);
      if (mapped.kind === "fields") {
        setFieldErrors(mapped.fields);
        setError(null);
        return;
      }
      setFieldErrors({});
      setError(mapped.message);
    },
  });

  return {
    target,
    open: (next: ActionTarget) => {
      trigger.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setError(null);
      setFieldErrors({});
      setTarget(next);
    },
    close,
    submit: (values: ActionValues) => target && mutation.mutate({ current: target, values }),
    loading: mutation.isPending,
    error,
    fieldErrors,
    label: (action: AdminAction) => ACTION_LABEL[action],
  };
}
