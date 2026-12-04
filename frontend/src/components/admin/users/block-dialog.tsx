"use client";

import { useState, type FormEvent } from "react";
import { FormAlert } from "@/components/auth/form-alert";
import { Button, Dialog, DialogContent, DialogFooter, Field, Textarea } from "@/components/ui";

export const REASON_MESSAGE = "Alasan wajib diisi (5–300 karakter)";

/** Asks for the block reason (5–300 characters); nothing is sent until it is valid. */
export function BlockDialog({
  open,
  name,
  loading,
  error,
  onConfirm,
  onOpenChange,
}: {
  open: boolean;
  name: string;
  loading: boolean;
  error: string | null;
  onConfirm: (reason: string) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [reason, setReason] = useState("");
  const [invalid, setInvalid] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = reason.trim();
    if (text.length < 5 || text.length > 300) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onConfirm(text);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setReason("");
          setInvalid(false);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent
        title="Blokir pelanggan?"
        description={`${name} akan keluar dari semua sesi dan tidak bisa masuk atau memesan sampai diaktifkan kembali.`}
      >
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          {error ? <FormAlert alert={{ tone: "danger", message: error }} /> : null}
          <Field
            label="Alasan"
            help="5–300 karakter, hanya terlihat oleh admin."
            error={invalid ? REASON_MESSAGE : undefined}
            required
          >
            <Textarea
              size="sm"
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button variant="secondary" type="button" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button variant="danger" type="submit" loading={loading}>
              Blokir
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
