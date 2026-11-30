import { BOOKING_STATUS_BADGE } from "@/components/ui";
import type { BookingStatus, MyBooking } from "@/lib/bookings";
import { cn } from "@/lib/cn";
import { formatDateTimeWib } from "@/lib/format";

/** Steps of a booking that goes as planned; later ones are shown greyed while not final. */
const HAPPY_PATH: BookingStatus[] = [
  "pending_payment",
  "pending_verification",
  "confirmed",
  "ongoing",
  "completed",
];

const FINAL: BookingStatus[] = ["completed", "cancelled", "rejected", "expired"];

type Step = { status: BookingStatus; at: string | null; state: "done" | "current" | "upcoming" };

export function timelineSteps(booking: Pick<MyBooking, "status" | "timeline">): Step[] {
  const past: Step[] = booking.timeline.map((entry, index) => ({
    status: entry.to_status,
    at: entry.at,
    state: index === booking.timeline.length - 1 ? "current" : "done",
  }));
  if (past.length === 0) {
    past.push({ status: booking.status, at: null, state: "current" });
  }
  if (FINAL.includes(booking.status)) {
    return past;
  }
  // Not final: the remaining steps of the happy path come after the current status.
  const position = HAPPY_PATH.indexOf(booking.status);
  const upcoming: Step[] = HAPPY_PATH.slice(position + 1).map((status) => ({
    status,
    at: null,
    state: "upcoming",
  }));
  return [...past, ...upcoming];
}

/** Vertical status timeline: done = navy, current = accent with a ring, upcoming = outline. */
export function StatusTimeline({
  booking,
}: {
  booking: Pick<MyBooking, "status" | "status_reason" | "timeline">;
}) {
  const steps = timelineSteps(booking);
  const showReason =
    booking.status_reason &&
    (booking.status === "cancelled" ||
      booking.status === "rejected" ||
      booking.status === "expired");

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col" aria-label="Riwayat status pemesanan">
        {steps.map((step, index) => (
          <li
            key={`${step.status}-${index}`}
            aria-current={step.state === "current" ? "step" : undefined}
            className="relative flex gap-3 pb-5 last:pb-0"
          >
            {index < steps.length - 1 ? (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-4 left-1.5 h-full w-0.5 -translate-x-1/2",
                  step.state === "upcoming" ? "bg-border" : "bg-navy-900",
                )}
              />
            ) : null}
            <span
              aria-hidden="true"
              className={cn(
                "relative mt-1 size-3 shrink-0 rounded-full",
                step.state === "done" && "bg-navy-900",
                step.state === "current" && "bg-accent ring-accent-tint ring-4",
                step.state === "upcoming" && "border-border-strong bg-surface border-2",
              )}
            />
            <div className="flex flex-col">
              <span
                className={cn(
                  "text-body-sm font-semibold",
                  step.state === "upcoming" ? "text-text-subtle" : "text-text",
                )}
              >
                {BOOKING_STATUS_BADGE[step.status].label}
                {step.state === "upcoming" ? <span className="sr-only"> (belum)</span> : null}
              </span>
              {step.at ? (
                <span className="text-caption text-text-subtle">{formatDateTimeWib(step.at)}</span>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {showReason ? (
        <div className="bg-danger-bg text-danger text-body-sm rounded-md px-4 py-3">
          <span className="font-semibold">Alasan:</span> {booking.status_reason}
        </div>
      ) : null}
    </div>
  );
}
