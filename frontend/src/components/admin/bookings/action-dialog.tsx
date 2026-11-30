"use client";

import { useState, type FormEvent } from "react";
import { FormAlert } from "@/components/auth/form-alert";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  Field,
  Input,
  Textarea,
} from "@/components/ui";
import type { AdminAction } from "@/lib/admin-bookings";
import { ACTION_LABEL, REASON_MESSAGE, validReason } from "./labels";

export type ActionValues = { reason?: string; odometer?: number; notes?: string };

const COPY: Record<
  AdminAction,
  { title: string; description: string; confirm: string; danger?: boolean }
> = {
  verify_payment: {
    title: "Terima bukti pembayaran?",
    description: "Pemesanan akan dikonfirmasi dan jadwal mobil terkunci untuk pelanggan ini.",
    confirm: "Terima",
  },
  reject_payment: {
    title: "Tolak bukti pembayaran?",
    description:
      "Pelanggan bisa mengunggah ulang dengan batas waktu baru. Penolakan ke-3 menolak pemesanan.",
    confirm: "Tolak bukti",
    danger: true,
  },
  start: {
    title: "Tandai pemesanan berjalan?",
    description: "Isi kilometer awal saat mobil diserahkan ke penyewa.",
    confirm: "Tandai Berjalan",
  },
  complete: {
    title: "Tandai pemesanan selesai?",
    description: "Isi kilometer akhir dan catatan kondisi saat mobil kembali.",
    confirm: "Tandai Selesai",
  },
  cancel: {
    title: "Batalkan pemesanan?",
    description: "Jadwal mobil akan dilepas. Tindakan ini tidak bisa diurungkan.",
    confirm: "Batalkan",
    danger: true,
  },
  reject: {
    title: "Tolak pemesanan?",
    description: "Pemesanan ditolak (final) dan jadwal mobil dilepas.",
    confirm: "Tolak pemesanan",
    danger: true,
  },
};

const NEEDS_REASON: AdminAction[] = ["reject_payment", "cancel", "reject"];

/** Confirmation dialog for one admin action, with the fields that action needs. */
export function ActionDialog({
  action,
  carId,
  odometerStart,
  loading,
  error,
  fieldErrors,
  onSubmit,
  onClose,
}: {
  action: AdminAction | null;
  carId: number;
  odometerStart: number | null;
  loading: boolean;
  error: string | null;
  fieldErrors: Record<string, string>;
  onSubmit: (values: ActionValues) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [odometer, setOdometer] = useState("");
  const [notes, setNotes] = useState("");
  const [local, setLocal] = useState<Record<string, string>>({});

  if (!action) {
    return null;
  }
  const copy = COPY[action];
  const errors = { ...fieldErrors, ...local };

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!action) {
      return;
    }
    const next: Record<string, string> = {};
    if (NEEDS_REASON.includes(action) && !validReason(reason)) {
      next.reason = REASON_MESSAGE;
    }
    const km = Number(odometer);
    if (
      (action === "start" || action === "complete") &&
      (odometer === "" || !Number.isInteger(km) || km < 0)
    ) {
      next[action === "start" ? "odometer_start" : "odometer_end"] =
        "Isi kilometer berupa angka bulat";
    }
    if (action === "complete" && odometerStart !== null && km < odometerStart) {
      next.odometer_end = "Kilometer akhir tidak boleh lebih kecil dari kilometer awal";
    }
    if (action === "complete" && notes.trim() === "") {
      next.condition_notes = "Catatan kondisi wajib diisi";
    }
    setLocal(next);
    if (Object.keys(next).length > 0) {
      return;
    }
    onSubmit({ reason: reason.trim(), odometer: km, notes: notes.trim() });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={copy.title} description={copy.description}>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          {error ? <FormAlert alert={{ tone: "danger", message: error }} /> : null}
          {NEEDS_REASON.includes(action) ? (
            <Field
              label="Alasan"
              help="5–300 karakter, terlihat oleh pelanggan"
              error={errors.reason}
              required
            >
              <Textarea
                rows={3}
                maxLength={300}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          ) : null}
          {action === "start" ? (
            <Field label="Kilometer awal" error={errors.odometer_start} required>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={odometer}
                onChange={(event) => setOdometer(event.target.value)}
              />
            </Field>
          ) : null}
          {action === "complete" ? (
            <>
              <Field
                label="Kilometer akhir"
                help={odometerStart !== null ? `Kilometer awal: ${odometerStart}` : undefined}
                error={errors.odometer_end}
                required
              >
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={odometer}
                  onChange={(event) => setOdometer(event.target.value)}
                />
              </Field>
              <Field
                label="Catatan kondisi"
                help="Maksimal 2000 karakter"
                error={errors.condition_notes}
                required
              >
                <Textarea
                  rows={4}
                  maxLength={2000}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                />
              </Field>
              <a
                href={`/admin/mobil/${carId}?tab=model`}
                target="_blank"
                rel="noopener"
                className="text-body-sm text-accent hover:text-accent-hover focus-visible:focus-ring self-start rounded-sm font-semibold underline"
              >
                + Tambah penanda kondisi (tab baru)
              </a>
            </>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              Kembali
            </Button>
            <Button type="submit" variant={copy.danger ? "danger" : "primary"} loading={loading}>
              {copy.confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export { ACTION_LABEL };
