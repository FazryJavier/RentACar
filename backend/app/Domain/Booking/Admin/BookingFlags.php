<?php

namespace App\Domain\Booking\Admin;

use App\Enums\BookingStatus;
use App\Enums\PaymentStatus;
use App\Models\Booking;
use Illuminate\Database\Eloquent\Builder;

/**
 * Attention flags for admins: a confirmed booking not picked up 24 hours after pick-up time
 * ("Tidak datang"), a rental past its return time ("Terlambat"), and a proof waiting for review.
 */
final class BookingFlags
{
    public const NO_SHOW_HOURS = 24;

    public const FLAGS = ['needs_action', 'no_show', 'overdue', 'proof_pending'];

    /** @return array{no_show: bool, overdue: bool, proof_pending: bool} */
    public static function of(Booking $booking): array
    {
        $now = now();

        return [
            'no_show' => $booking->status === BookingStatus::Confirmed
                && $booking->pickup_at->addHours(self::NO_SHOW_HOURS)->lessThan($now),
            'overdue' => $booking->status === BookingStatus::Ongoing && $booking->return_at->lessThan($now),
            'proof_pending' => $booking->relationLoaded('payments')
                ? $booking->payments->contains('status', PaymentStatus::Pending)
                : $booking->payments()->where('status', PaymentStatus::Pending->value)->exists(),
        ];
    }

    /**
     * @param  Builder<Booking>  $query
     */
    public static function apply(Builder $query, string $flag): void
    {
        match ($flag) {
            'no_show' => self::noShow($query),
            'overdue' => self::overdue($query),
            'proof_pending' => self::proofPending($query),
            default => $query->where(function (Builder $any): void {
                $any->where(fn (Builder $q) => self::noShow($q))
                    ->orWhere(fn (Builder $q) => self::overdue($q))
                    ->orWhere(fn (Builder $q) => self::proofPending($q));
            }),
        };
    }

    /** @param Builder<Booking> $query */
    private static function noShow(Builder $query): void
    {
        $query->where('bookings.status', BookingStatus::Confirmed->value)
            ->where('bookings.pickup_at', '<', now()->subHours(self::NO_SHOW_HOURS));
    }

    /** @param Builder<Booking> $query */
    private static function overdue(Builder $query): void
    {
        $query->where('bookings.status', BookingStatus::Ongoing->value)
            ->where('bookings.return_at', '<', now());
    }

    /** @param Builder<Booking> $query */
    private static function proofPending(Builder $query): void
    {
        $query->whereExists(fn ($payments) => $payments->selectRaw('1')
            ->from('payments')
            ->whereColumn('payments.booking_id', 'bookings.id')
            ->where('payments.status', PaymentStatus::Pending->value));
    }
}
