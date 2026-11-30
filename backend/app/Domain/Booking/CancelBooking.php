<?php

namespace App\Domain\Booking;

use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Models\Booking;
use App\Models\Customer;
use Illuminate\Support\Facades\DB;

/**
 * The owner cancels a booking that is still waiting for payment or verification. A cancelled
 * booking no longer holds the car's schedule. Another customer's booking is not found (404).
 */
final class CancelBooking
{
    public const DEFAULT_REASON = 'Dibatalkan oleh pelanggan.';

    public function __construct(private readonly BookingStateMachine $states) {}

    public function handle(Customer $customer, string $code, ?string $reason): Booking
    {
        return DB::transaction(function () use ($customer, $code, $reason): Booking {
            $booking = Booking::query()
                ->where('customer_id', $customer->id)
                ->where('code', $code)
                ->lockForUpdate()
                ->firstOrFail();

            $reason = $reason !== null && trim($reason) !== '' ? trim($reason) : self::DEFAULT_REASON;
            $this->states->transition($booking, BookingStatus::Cancelled, ActorType::Customer, $customer->id, $reason);

            return $booking;
        });
    }
}
