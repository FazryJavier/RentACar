<?php

namespace App\Domain\Booking;

use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Models\Booking;
use App\Models\Car;
use App\Models\Customer;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Unpaid bookings past their payment deadline become `expired` (with a `system` history row)
 * and stop holding the car's schedule. One implementation, several triggers: the scheduled
 * command, booking creation for the same car, and the owner reading or paying a booking.
 */
final class ExpireOverdueBookings
{
    public const REASON = 'Batas waktu pembayaran terlewat.';

    private const CHUNK = 100;

    public function __construct(private readonly BookingStateMachine $states) {}

    /** Call inside the caller's transaction, with the car row locked. */
    public function forCar(Car $car): int
    {
        $expired = 0;
        $this->overdue()->where('car_id', $car->id)->lockForUpdate()->get()
            ->each(function (Booking $booking) use (&$expired): void {
                $expired += $this->expire($booking) ? 1 : 0;
            });

        return $expired;
    }

    /** Call with the booking row locked; true when it was expired now. */
    public function one(Booking $booking): bool
    {
        return $this->isOverdue($booking) && $this->expire($booking);
    }

    /** Every overdue booking; rows locked by a checkout or an upload are left to that request. */
    public function all(): int
    {
        $total = 0;

        do {
            $count = DB::transaction(function (): int {
                $bookings = $this->overdue()
                    ->orderBy('payment_deadline')
                    ->limit(self::CHUNK)
                    ->lock('for update skip locked')
                    ->get();

                foreach ($bookings as $booking) {
                    $this->expire($booking);
                }

                return $bookings->count();
            });
            $total += $count;
        } while ($count === self::CHUNK);

        return $total;
    }

    /** The customer's overdue bookings (before showing their list); rows locked elsewhere are skipped. */
    public function forCustomer(Customer $customer): int
    {
        return DB::transaction(function () use ($customer): int {
            $bookings = $this->overdue()
                ->where('customer_id', $customer->id)
                ->lock('for update skip locked')
                ->get();
            foreach ($bookings as $booking) {
                $this->expire($booking);
            }

            return $bookings->count();
        });
    }

    public function isOverdue(Booking $booking): bool
    {
        return $booking->status === BookingStatus::PendingPayment
            && $booking->payment_deadline !== null
            && $booking->payment_deadline->lessThanOrEqualTo(now());
    }

    private function expire(Booking $booking): bool
    {
        if (! $this->isOverdue($booking)) {
            return false;
        }

        $this->states->transition($booking, BookingStatus::Expired, ActorType::System, null, self::REASON);

        return true;
    }

    /** @return Builder<Booking> */
    private function overdue()
    {
        return Booking::query()
            ->where('status', BookingStatus::PendingPayment->value)
            ->where('payment_deadline', '<=', now());
    }
}
