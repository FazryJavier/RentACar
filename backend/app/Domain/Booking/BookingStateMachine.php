<?php

namespace App\Domain\Booking;

use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Models\Booking;
use App\Models\BookingStatusHistory;

/**
 * The booking status transition table: who may move a booking from which status to which.
 * Every change goes through here so it is checked and recorded in the status history.
 * Callers hold a row lock on the booking (SELECT … FOR UPDATE).
 */
final class BookingStateMachine
{
    /**
     * From status (null = a new booking) => to status => actors allowed.
     *
     * @var array<string, array<string, list<ActorType>>>
     */
    private const TABLE = [
        'new' => [
            'pending_payment' => [ActorType::Customer, ActorType::Admin],
        ],
        'pending_payment' => [
            'pending_verification' => [ActorType::Customer],
            'expired' => [ActorType::System],
            'cancelled' => [ActorType::Customer, ActorType::Admin],
        ],
        'pending_verification' => [
            'confirmed' => [ActorType::Admin],
            'pending_payment' => [ActorType::Admin],
            'rejected' => [ActorType::Admin, ActorType::System],
            'cancelled' => [ActorType::Customer, ActorType::Admin],
        ],
        'confirmed' => [
            'ongoing' => [ActorType::Admin],
            'cancelled' => [ActorType::Admin],
        ],
        'ongoing' => [
            'completed' => [ActorType::Admin],
        ],
    ];

    public function can(?BookingStatus $from, BookingStatus $to, ActorType $actor): bool
    {
        $actors = self::TABLE[$from->value ?? 'new'][$to->value] ?? [];

        return in_array($actor, $actors, true);
    }

    /**
     * Moves the booking to `$to` and records it, or throws 409 invalid_status_transition.
     *
     * @param  array<string, mixed>  $attributes  Extra columns set with the status (e.g. payment_deadline).
     */
    public function transition(
        Booking $booking,
        BookingStatus $to,
        ActorType $actor,
        ?int $actorId,
        ?string $reason = null,
        array $attributes = [],
    ): void {
        $from = $booking->status;
        if (! $this->can($from, $to, $actor)) {
            throw BookingError::invalidTransition();
        }

        $booking->forceFill([
            ...$attributes,
            'status' => $to,
            'status_reason' => $reason ?? $booking->status_reason,
            'version' => $booking->version + 1,
        ])->save();

        $this->history($booking, $from, $to, $actor, $actorId, $reason);
    }

    /** Records the first status of a booking that was just inserted as `pending_payment`. */
    public function record(Booking $booking, ActorType $actor, ?int $actorId): void
    {
        if ($booking->status !== BookingStatus::PendingPayment || ! $this->can(null, $booking->status, $actor)) {
            throw BookingError::invalidTransition();
        }

        $this->history($booking, null, $booking->status, $actor, $actorId, null);
    }

    private function history(
        Booking $booking,
        ?BookingStatus $from,
        BookingStatus $to,
        ActorType $actor,
        ?int $actorId,
        ?string $reason,
    ): void {
        BookingStatusHistory::query()->create([
            'booking_id' => $booking->id,
            'from_status' => $from,
            'to_status' => $to,
            'actor_type' => $actor,
            'actor_id' => $actor === ActorType::System ? null : $actorId,
            'reason' => $reason,
        ]);
    }
}
