<?php

namespace App\Http\Resources\Admin\Bookings;

use App\Domain\Booking\Admin\BookingFlags;
use App\Domain\Booking\BookingStateMachine;
use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Enums\PaymentStatus;
use App\Http\Resources\Customer\BookingResource;
use App\Models\Admin;
use App\Models\Booking;
use App\Models\BookingStatusHistory;
use App\Models\Customer;
use App\Models\Payment;

/** Admin views of bookings and payment proofs (never the proof file path). */
final class AdminBookingPresenter
{
    /** @return array<int|string, mixed> */
    public static function relations(): array
    {
        return [
            // Deleted customers and admins still own their bookings and actions.
            'customer' => fn ($query) => $query->withTrashed(),
            'car' => fn ($query) => $query->withTrashed(),
            'car.brand',
            'branch',
            'payments.reviewedBy' => fn ($query) => $query->withTrashed(),
            'statusHistories',
        ];
    }

    /** @return array<string, mixed> */
    public static function listItem(Booking $booking): array
    {
        return [
            'id' => $booking->id,
            'code' => $booking->code,
            'status' => $booking->status->value,
            'flags' => BookingFlags::of($booking),
            'customer' => ['name' => $booking->customer->name],
            'car' => self::car($booking),
            'branch' => ['id' => $booking->branch->id, 'name' => $booking->branch->name],
            'pickup_at' => $booking->pickup_at->toIso8601ZuluString(),
            'return_at' => $booking->return_at->toIso8601ZuluString(),
            'total_amount' => $booking->total_amount,
            'created_at' => $booking->created_at->toIso8601ZuluString(),
        ];
    }

    /** @return array<string, mixed> */
    public static function detail(Booking $booking): array
    {
        $booking->loadMissing(self::relations());
        $history = $booking->statusHistories->sortBy([['created_at', 'asc'], ['id', 'asc']])->values();
        $names = self::actorNames($history->all());

        return [
            ...self::listItem($booking),
            'status_reason' => $booking->status_reason,
            'version' => $booking->version,
            'customer' => [
                'id' => $booking->customer->id,
                'name' => $booking->customer->name,
                'email' => $booking->customer->email,
                'phone' => $booking->customer->phone,
            ],
            'renter' => [
                'name' => $booking->renter_name,
                'phone' => $booking->renter_phone,
                'license_number_masked' => BookingResource::mask($booking->renter_license_number),
            ],
            'car' => [...self::car($booking), 'slug' => $booking->car->slug],
            'actual_pickup_at' => $booking->actual_pickup_at?->toIso8601ZuluString(),
            'actual_return_at' => $booking->actual_return_at?->toIso8601ZuluString(),
            'odometer_start' => $booking->odometer_start,
            'odometer_end' => $booking->odometer_end,
            'return_condition_notes' => $booking->return_condition_notes,
            'notes' => $booking->notes,
            'price' => [
                'daily_price' => $booking->daily_price,
                'rental_days' => $booking->rental_days,
                'rental_subtotal' => $booking->rental_subtotal,
                'deposit' => $booking->deposit,
                'total_amount' => $booking->total_amount,
            ],
            'payment_deadline' => $booking->payment_deadline?->toIso8601ZuluString(),
            'payment_attempts' => $booking->payment_attempts,
            'payments' => $booking->payments->sortBy('attempt_no')->values()
                ->map(fn (Payment $payment): array => self::payment($payment))->all(),
            'timeline' => $history->map(fn (BookingStatusHistory $entry): array => [
                'from_status' => $entry->from_status?->value,
                'to_status' => $entry->to_status->value,
                'actor_type' => $entry->actor_type->value,
                'actor_name' => $names[$entry->actor_type->value][$entry->actor_id] ?? null,
                'reason' => $entry->reason,
                'at' => $entry->created_at->toIso8601ZuluString(),
            ])->all(),
            'allowed_actions' => self::allowedActions($booking),
        ];
    }

    /** @return array<string, mixed> */
    public static function payment(Payment $payment): array
    {
        return [
            'id' => $payment->id,
            'attempt_no' => $payment->attempt_no,
            'status' => $payment->status->value,
            'amount' => $payment->amount,
            'proof_mime' => $payment->proof_mime,
            'uploaded_at' => $payment->created_at->toIso8601ZuluString(),
            'reviewed_at' => $payment->reviewed_at?->toIso8601ZuluString(),
            'reviewed_by' => $payment->reviewedBy !== null ? ['name' => $payment->reviewedBy->name] : null,
            'reject_reason' => $payment->reject_reason,
        ];
    }

    /**
     * A pending proof in the verification queue.
     *
     * @return array<string, mixed>
     */
    public static function queueItem(Payment $payment): array
    {
        $booking = $payment->booking;

        return [
            'id' => $payment->id,
            'attempt_no' => $payment->attempt_no,
            'amount' => $payment->amount,
            'proof_mime' => $payment->proof_mime,
            'uploaded_at' => $payment->created_at->toIso8601ZuluString(),
            'booking' => [
                'id' => $booking->id,
                'code' => $booking->code,
                'total_amount' => $booking->total_amount,
                'pickup_at' => $booking->pickup_at->toIso8601ZuluString(),
            ],
            'customer' => ['name' => $booking->customer->name],
            'car' => ['name' => self::car($booking)['name'], 'plate_number' => $booking->car->plate_number],
        ];
    }

    /** @return list<string> */
    public static function allowedActions(Booking $booking): array
    {
        $states = app(BookingStateMachine::class);
        $actions = [];
        $pendingProof = $booking->payments->contains('status', PaymentStatus::Pending);

        if ($booking->status === BookingStatus::PendingVerification && $pendingProof) {
            $actions[] = 'verify_payment';
            $actions[] = 'reject_payment';
        }
        foreach ([
            'start' => BookingStatus::Ongoing,
            'complete' => BookingStatus::Completed,
            'cancel' => BookingStatus::Cancelled,
            'reject' => BookingStatus::Rejected,
        ] as $action => $to) {
            if ($states->can($booking->status, $to, ActorType::Admin)) {
                $actions[] = $action;
            }
        }

        return $actions;
    }

    /** @return array{id: int, name: string, plate_number: string} */
    private static function car(Booking $booking): array
    {
        $car = $booking->car;

        return [
            'id' => $car->id,
            'name' => "{$car->brand->name} {$car->model_name} {$car->year}",
            'plate_number' => $car->plate_number,
        ];
    }

    /**
     * Names of the admins and customers in a timeline, two queries in total.
     *
     * @param  list<BookingStatusHistory>  $history
     * @return array<string, array<int, string>>
     */
    private static function actorNames(array $history): array
    {
        $ids = ['admin' => [], 'customer' => []];
        foreach ($history as $entry) {
            if ($entry->actor_id !== null && isset($ids[$entry->actor_type->value])) {
                $ids[$entry->actor_type->value][] = $entry->actor_id;
            }
        }

        return [
            'admin' => $ids['admin'] === [] ? [] : Admin::query()->withTrashed()->whereIn('id', $ids['admin'])->pluck('name', 'id')->all(),
            'customer' => $ids['customer'] === [] ? [] : Customer::query()->withTrashed()->whereIn('id', $ids['customer'])->pluck('name', 'id')->all(),
        ];
    }
}
