<?php

namespace App\Domain\Booking\Admin;

use App\Domain\Admin\MasterData\MasterDataAudit;
use App\Domain\Booking\BookingError;
use App\Domain\Booking\BookingSettings;
use App\Domain\Booking\BookingStateMachine;
use App\Domain\Booking\PaymentError;
use App\Domain\Fleet\InspectionRecorder;
use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Enums\PaymentStatus;
use App\Exceptions\ApiValidationException;
use App\Models\Admin;
use App\Models\Booking;
use App\Models\Car;
use App\Models\Payment;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * What admins do with bookings and payment proofs. Every action locks the rows it changes,
 * goes through the state machine (status history), and is written to the audit log. Bookings
 * outside a Staf's branch are not found (404).
 */
final class AdminBookingActions
{
    public const MAX_REJECTED_PROOFS = 3;

    public const REJECTED_AFTER_LIMIT = 'Bukti pembayaran ditolak 3 kali.';

    public const START_LEAD_MINUTES = 60;

    public function __construct(
        private readonly BookingStateMachine $states,
        private readonly BookingSettings $settings,
        private readonly InspectionRecorder $inspections,
        private readonly MasterDataAudit $audit,
    ) {}

    public function verifyPayment(Request $request, Admin $admin, int $paymentId): Payment
    {
        return DB::transaction(function () use ($request, $admin, $paymentId): Payment {
            [$payment, $booking] = $this->lockPayment($admin, $paymentId);

            $payment->forceFill([
                'status' => PaymentStatus::Verified,
                'reviewed_by_admin_id' => $admin->id,
                'reviewed_at' => now(),
            ])->save();
            $this->states->transition($booking, BookingStatus::Confirmed, ActorType::Admin, $admin->id);

            $this->audit->record($request, $admin, 'payment', 'verified', $payment, [
                'status' => [PaymentStatus::Pending->value, PaymentStatus::Verified->value],
            ]);

            return $payment->setRelation('booking', $booking);
        });
    }

    public function rejectPayment(Request $request, Admin $admin, int $paymentId, string $reason): Payment
    {
        return DB::transaction(function () use ($request, $admin, $paymentId, $reason): Payment {
            [$payment, $booking] = $this->lockPayment($admin, $paymentId);

            $payment->forceFill([
                'status' => PaymentStatus::Rejected,
                'reviewed_by_admin_id' => $admin->id,
                'reviewed_at' => now(),
                'reject_reason' => $reason,
            ])->save();

            $attempts = min(self::MAX_REJECTED_PROOFS, $booking->payment_attempts + 1);
            if ($attempts >= self::MAX_REJECTED_PROOFS) {
                $this->states->transition(
                    $booking,
                    BookingStatus::Rejected,
                    ActorType::System,
                    null,
                    self::REJECTED_AFTER_LIMIT,
                    ['payment_attempts' => $attempts],
                );
            } else {
                $this->states->transition($booking, BookingStatus::PendingPayment, ActorType::Admin, $admin->id, $reason, [
                    'payment_attempts' => $attempts,
                    'payment_deadline' => now()->addMinutes($this->settings->paymentWindowMinutes()),
                ]);
            }

            $this->audit->record($request, $admin, 'payment', 'rejected', $payment, [
                'status' => [PaymentStatus::Pending->value, PaymentStatus::Rejected->value],
                'reject_reason' => [null, $reason],
            ]);

            return $payment->setRelation('booking', $booking);
        });
    }

    public function start(Request $request, Admin $admin, int $bookingId, int $odometer): Booking
    {
        return DB::transaction(function () use ($request, $admin, $bookingId, $odometer): Booking {
            $booking = $this->lockBooking($admin, $bookingId);
            if (! $this->states->can($booking->status, BookingStatus::Ongoing, ActorType::Admin)) {
                throw BookingError::invalidTransition();
            }
            if (now()->lessThan($booking->pickup_at->subMinutes(self::START_LEAD_MINUTES))) {
                throw BookingError::tooEarly();
            }

            $from = $booking->status;
            $this->states->transition($booking, BookingStatus::Ongoing, ActorType::Admin, $admin->id, null, [
                'odometer_start' => $odometer,
                'actual_pickup_at' => now(),
            ]);
            $this->auditStatus($request, $admin, $booking, 'started', $from, ['odometer_start' => [null, $odometer]]);

            return $booking;
        });
    }

    public function complete(Request $request, Admin $admin, int $bookingId, int $odometer, string $notes): Booking
    {
        return DB::transaction(function () use ($request, $admin, $bookingId, $odometer, $notes): Booking {
            $booking = $this->lockBooking($admin, $bookingId);
            if (! $this->states->can($booking->status, BookingStatus::Completed, ActorType::Admin)) {
                throw BookingError::invalidTransition();
            }
            if ($booking->odometer_start !== null && $odometer < $booking->odometer_start) {
                throw ApiValidationException::single('odometer_end', 'too_low', 'Kilometer akhir tidak boleh lebih kecil dari kilometer awal');
            }

            $from = $booking->status;
            $now = CarbonImmutable::now();
            $this->states->transition($booking, BookingStatus::Completed, ActorType::Admin, $admin->id, null, [
                'odometer_end' => $odometer,
                'actual_return_at' => $now,
                'return_condition_notes' => $notes,
            ]);

            $car = Car::query()->whereKey($booking->car_id)->lockForUpdate()->firstOrFail();
            $this->inspections->record($car, $admin, $now, $odometer, $notes);
            Car::query()->whereKey($car->id)->increment('completed_bookings_count');

            $this->auditStatus($request, $admin, $booking, 'completed', $from, ['odometer_end' => [null, $odometer]]);

            return $booking;
        });
    }

    public function cancel(Request $request, Admin $admin, int $bookingId, string $reason): Booking
    {
        return DB::transaction(function () use ($request, $admin, $bookingId, $reason): Booking {
            $booking = $this->lockBooking($admin, $bookingId);
            $from = $booking->status;
            $this->states->transition($booking, BookingStatus::Cancelled, ActorType::Admin, $admin->id, $reason);
            $this->auditStatus($request, $admin, $booking, 'cancelled', $from, ['status_reason' => [null, $reason]]);

            return $booking;
        });
    }

    /** Rejects the whole booking (final); a proof still waiting is rejected with the same reason. */
    public function reject(Request $request, Admin $admin, int $bookingId, string $reason): Booking
    {
        return DB::transaction(function () use ($request, $admin, $bookingId, $reason): Booking {
            $booking = $this->lockBooking($admin, $bookingId);
            $from = $booking->status;
            $this->states->transition($booking, BookingStatus::Rejected, ActorType::Admin, $admin->id, $reason);

            Payment::query()
                ->where('booking_id', $booking->id)
                ->where('status', PaymentStatus::Pending->value)
                ->update([
                    'status' => PaymentStatus::Rejected->value,
                    'reviewed_by_admin_id' => $admin->id,
                    'reviewed_at' => now(),
                    'reject_reason' => $reason,
                    'updated_at' => now(),
                ]);

            $this->auditStatus($request, $admin, $booking, 'rejected', $from, ['status_reason' => [null, $reason]]);

            return $booking;
        });
    }

    public function revealLicense(Request $request, Admin $admin, int $bookingId): string
    {
        $booking = Booking::findVisibleOrFail($bookingId, $admin);
        $this->audit->record($request, $admin, 'booking', 'license_revealed', $booking);

        return $booking->renter_license_number;
    }

    private function lockBooking(Admin $admin, int $bookingId): Booking
    {
        /** @var Booking $booking */
        $booking = Booking::query()->visibleTo($admin)->whereKey($bookingId)->lockForUpdate()->firstOrFail();

        return $booking;
    }

    /** @return array{0: Payment, 1: Booking} */
    private function lockPayment(Admin $admin, int $paymentId): array
    {
        $bookingId = Payment::query()->whereKey($paymentId)->value('booking_id');
        // Lock order: booking, then payment (same as the customer upload).
        $booking = $this->lockBooking($admin, (int) ($bookingId ?? 0));
        $payment = Payment::query()->whereKey($paymentId)->lockForUpdate()->firstOrFail();

        if ($payment->status !== PaymentStatus::Pending || $booking->status !== BookingStatus::PendingVerification) {
            throw PaymentError::alreadyProcessed();
        }

        return [$payment, $booking];
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $changes */
    private function auditStatus(Request $request, Admin $admin, Booking $booking, string $action, BookingStatus $from, array $changes = []): void
    {
        $this->audit->record($request, $admin, 'booking', $action, $booking, [
            'status' => [$from->value, $booking->status->value],
            ...$changes,
        ]);
    }
}
