import { FileText } from "lucide-react";
import { adminProofUrl, type AdminPayment } from "@/lib/admin-bookings";

/** Proof preview: images inline (opens full size in a new tab), PDFs as a download link. */
export function PaymentProof({
  payment,
  label,
}: {
  payment: Pick<AdminPayment, "id" | "attempt_no" | "proof_mime">;
  label: string;
}) {
  const url = adminProofUrl(payment.id);
  if (payment.proof_mime === "application/pdf") {
    return (
      <a
        href={url}
        download
        className="text-body-sm text-accent hover:text-accent-hover focus-visible:focus-ring inline-flex items-center gap-2 self-start rounded-sm font-semibold underline"
      >
        <FileText aria-hidden="true" strokeWidth={1.75} className="size-4" />
        Unduh bukti PDF (percobaan {payment.attempt_no})
      </a>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener"
      className="focus-visible:focus-ring block self-start rounded-md"
    >
      {/* Private, session-authenticated file: next/image cannot optimise it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={label}
        loading="lazy"
        className="border-border bg-surface-muted h-48 w-64 max-w-full rounded-md border object-contain"
      />
    </a>
  );
}
