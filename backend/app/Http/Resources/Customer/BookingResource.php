<?php

namespace App\Http\Resources\Customer;

use App\Domain\Booking\BookingStateMachine;
use App\Domain\Booking\PaymentInstructions;
use App\Domain\Booking\SubmitPaymentProof;
use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Enums\PaymentStatus;
use App\Http\Resources\Public\PublicCarPresenter;
use App\Models\Booking;
use App\Models\BookingStatusHistory;
use App\Models\CarPhoto;
use App\Models\Payment;

/**
 * A booking as its owner sees it: no internal ids, file paths, plate numbers or location data;
 * license number masked.
 */
final class BookingResource
{
    /** @return array<string, mixed> */
    public static function make(Booking $booking): array
    {
        $booking->loadMissing(['car.brand', 'car.photos', 'branch', 'payments', 'statusHistories']);
        $payments = $booking->payments->sortBy('attempt_no')->values();
        $rejected = $payments->where('status', PaymentStatus::Rejected)->count();
        $car = $booking->car;
        $photo = $car->photos->first(fn (CarPhoto $photo): bool => $photo->isProcessed());
        $pending = $booking->status === BookingStatus::PendingPayment;

        return [
            'code' => $booking->code,
            'status' => $booking->status->value,
            'status_reason' => $booking->status_reason,
            'payment_deadline' => $booking->payment_deadline?->toIso8601ZuluString(),
            'created_at' => $booking->created_at->toIso8601ZuluString(),
            'car' => [
                'slug' => $car->slug,
                'name' => "{$car->brand->name} {$car->model_name} {$car->year}",
                'thumbnail' => $photo !== null ? PublicCarPresenter::image($photo, '960') : null,
            ],
            'branch' => ['slug' => $booking->branch->slug, 'name' => $booking->branch->name],
            'pickup_at' => $booking->pickup_at->toIso8601ZuluString(),
            'return_at' => $booking->return_at->toIso8601ZuluString(),
            'price' => [
                'daily_price' => $booking->daily_price,
                'rental_days' => $booking->rental_days,
                'rental_subtotal' => $booking->rental_subtotal,
                'deposit' => $booking->deposit,
                'total_amount' => $booking->total_amount,
            ],
            'renter' => [
                'name' => $booking->renter_name,
                'phone' => $booking->renter_phone,
                'license_number_masked' => self::mask($booking->renter_license_number),
            ],
            'notes' => $booking->notes,
            'payments' => $payments->map(fn (Payment $payment): array => [
                'attempt_no' => $payment->attempt_no,
                'status' => $payment->status->value,
                'uploaded_at' => $payment->created_at->toIso8601ZuluString(),
                'reviewed_at' => $payment->reviewed_at?->toIso8601ZuluString(),
                'reject_reason' => $payment->reject_reason,
                'proof_mime' => $payment->proof_mime,
            ])->all(),
            'max_attempts' => SubmitPaymentProof::MAX_ATTEMPTS,
            'attempts_left' => max(0, SubmitPaymentProof::MAX_ATTEMPTS - $rejected),
            'timeline' => $booking->statusHistories
                ->sortBy([['created_at', 'asc'], ['id', 'asc']])
                ->values()
                ->map(fn (BookingStatusHistory $entry): array => [
                    'from_status' => $entry->from_status?->value,
                    'to_status' => $entry->to_status->value,
                    'actor_type' => $entry->actor_type->value,
                    'reason' => $entry->reason,
                    'at' => $entry->created_at->toIso8601ZuluString(),
                ])->all(),
            'can_cancel' => app(BookingStateMachine::class)->can($booking->status, BookingStatus::Cancelled, ActorType::Customer),
            'payment_instructions' => $pending ? [
                ...app(PaymentInstructions::class)->account(),
                'amount' => $booking->total_amount,
                'is_simulation' => true,
            ] : null,
        ];
    }

    public static function mask(string $value): string
    {
        $visible = 4;

        return str_repeat('•', max(0, mb_strlen($value) - $visible)).mb_substr($value, -$visible);
    }
}
