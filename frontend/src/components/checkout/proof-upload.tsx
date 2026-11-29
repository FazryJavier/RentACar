"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormAlert } from "@/components/auth/form-alert";
import type { FormAlert as FormAlertValue } from "@/components/auth/use-api-form";
import { Button, Field, FileDropzone } from "@/components/ui";
import { ApiError } from "@/lib/api";
import {
  bookingKeys,
  PROOF_MAX_BYTES,
  PROOF_TYPES,
  uploadProof,
  type MyBooking,
} from "@/lib/bookings";

/** Upload card for the transfer proof; the server checks type and size from the content again. */
export function ProofUpload({ booking }: { booking: MyBooking }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [alert, setAlert] = useState<FormAlertValue>(null);
  const key = bookingKeys.mine(booking.code);

  const mutation = useMutation({
    mutationFn: (proof: File) => uploadProof(booking.code, proof),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
    onError: (error) => {
      const code = error instanceof ApiError ? error.errors[0]?.code : null;
      if (
        code === "payment_deadline_passed" ||
        code === "invalid_status_transition" ||
        code === "payment_already_pending"
      ) {
        // The booking changed on the server (expired or already paid): show its current state.
        void queryClient.invalidateQueries({ queryKey: key });
        return;
      }
      if (error instanceof ApiError && error.status === 429) {
        setAlert({
          tone: "warning",
          message: `Terlalu banyak unggahan. Coba lagi dalam ${error.retryAfter ?? 60} detik.`,
        });
        return;
      }
      setAlert({
        tone: "danger",
        message:
          error instanceof ApiError
            ? error.message
            : "Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.",
      });
    },
  });

  return (
    <section
      aria-labelledby="upload-title"
      className="bg-surface flex flex-col gap-4 rounded-lg p-6 shadow-md"
    >
      <h2 id="upload-title" className="text-h4 text-text">
        Unggah bukti transfer
      </h2>
      <FormAlert alert={alert} />
      <Field label="File bukti transfer" help="JPG, PNG, PDF · maks 2 MB" required>
        <FileDropzone
          accept={PROOF_TYPES}
          maxSize={PROOF_MAX_BYTES}
          typeLabel="JPG, PNG, atau PDF"
          disabled={mutation.isPending}
          onFileChange={(chosen) => {
            setFile(chosen);
            setAlert(null);
          }}
        />
      </Field>
      <Button
        size="lg"
        className="self-start"
        loading={mutation.isPending}
        disabled={!file || mutation.isPending}
        onClick={() => file && mutation.mutate(file)}
      >
        Kirim Bukti
      </Button>
    </section>
  );
}
