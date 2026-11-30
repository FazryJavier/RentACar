"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormAlert } from "@/components/auth/form-alert";
import { Button, Dialog, DialogContent, DialogFooter, Field, Textarea } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { bookingKeys, cancelBooking, type MyBooking } from "@/lib/bookings";

/** Confirms a cancellation (optional reason, at most 300 characters). */
export function CancelBookingDialog({
  booking,
  open,
  onOpenChange,
}: {
  booking: MyBooking;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => cancelBooking(booking.code, reason),
    onSuccess: (updated) => {
      queryClient.setQueryData(bookingKeys.mine(booking.code), updated);
      void queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      onOpenChange(false);
    },
    onError: (failure) => {
      if (failure instanceof ApiError && failure.errors[0]?.code === "invalid_status_transition") {
        void queryClient.invalidateQueries({ queryKey: bookingKeys.mine(booking.code) });
      }
      setError(
        failure instanceof ApiError
          ? failure.message
          : "Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.",
      );
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent
        title="Batalkan pemesanan?"
        description={`Pemesanan ${booking.code} akan dibatalkan dan jadwal mobil dilepas. Tindakan ini tidak bisa diurungkan.`}
      >
        <div className="flex flex-col gap-4">
          {error ? <FormAlert alert={{ tone: "danger", message: error }} /> : null}
          <Field label="Alasan (opsional)" help="Maksimal 300 karakter">
            <Textarea
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Kembali
          </Button>
          <Button variant="danger" loading={mutation.isPending} onClick={() => mutation.mutate()}>
            Ya, batalkan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
