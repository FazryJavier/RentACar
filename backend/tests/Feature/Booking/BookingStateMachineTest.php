<?php

use App\Domain\Booking\BookingError;
use App\Domain\Booking\BookingStateMachine;
use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Models\Booking;
use App\Models\BookingStatusHistory;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

const SM_ALLOWED = [
    ['pending_payment', 'pending_verification', ['customer']],
    ['pending_payment', 'expired', ['system']],
    ['pending_payment', 'cancelled', ['customer', 'admin']],
    ['pending_verification', 'confirmed', ['admin']],
    ['pending_verification', 'pending_payment', ['admin']],
    ['pending_verification', 'rejected', ['admin', 'system']],
    ['pending_verification', 'cancelled', ['customer', 'admin']],
    ['confirmed', 'ongoing', ['admin']],
    ['confirmed', 'cancelled', ['admin']],
    ['ongoing', 'completed', ['admin']],
];

function smBooking(BookingStatus $status): Booking
{
    return Booking::factory()->status($status)->create([
        'payment_deadline' => $status === BookingStatus::PendingPayment ? CarbonImmutable::now()->addHour() : null,
    ]);
}

it('allows exactly the transitions of the table', function () {
    $machine = new BookingStateMachine;
    $allowed = collect(SM_ALLOWED)->mapWithKeys(fn (array $row) => ["{$row[0]}>{$row[1]}" => $row[2]]);

    foreach (BookingStatus::cases() as $from) {
        foreach (BookingStatus::cases() as $to) {
            foreach (ActorType::cases() as $actor) {
                $expected = in_array($actor->value, $allowed->get("{$from->value}>{$to->value}", []), true);
                expect($machine->can($from, $to, $actor))->toBe($expected, "{$from->value} → {$to->value} by {$actor->value}");
            }
        }
    }
    expect($machine->can(null, BookingStatus::PendingPayment, ActorType::Customer))->toBeTrue()
        ->and($machine->can(null, BookingStatus::PendingPayment, ActorType::System))->toBeFalse()
        ->and($machine->can(null, BookingStatus::Confirmed, ActorType::Admin))->toBeFalse();
});

it('keeps final statuses final', function () {
    $machine = new BookingStateMachine;
    foreach ([BookingStatus::Completed, BookingStatus::Cancelled, BookingStatus::Rejected, BookingStatus::Expired] as $final) {
        foreach (BookingStatus::cases() as $to) {
            foreach (ActorType::cases() as $actor) {
                expect($machine->can($final, $to, $actor))->toBeFalse();
            }
        }
    }
});

it('records the change, the reason and bumps the version', function () {
    $booking = smBooking(BookingStatus::PendingVerification);
    $version = $booking->version;

    app(BookingStateMachine::class)->transition($booking, BookingStatus::Cancelled, ActorType::Customer, $booking->customer_id, 'Ganti jadwal');

    $fresh = $booking->fresh();
    $history = BookingStatusHistory::query()->where('booking_id', $booking->id)->sole();
    expect($fresh->status)->toBe(BookingStatus::Cancelled)
        ->and($fresh->status_reason)->toBe('Ganti jadwal')
        ->and($fresh->version)->toBe($version + 1)
        ->and($history->from_status)->toBe(BookingStatus::PendingVerification)
        ->and($history->to_status)->toBe(BookingStatus::Cancelled)
        ->and($history->actor_type)->toBe(ActorType::Customer)
        ->and($history->actor_id)->toBe($booking->customer_id)
        ->and($history->reason)->toBe('Ganti jadwal');
});

it('never stores an actor id for the system', function () {
    $booking = smBooking(BookingStatus::PendingPayment);

    app(BookingStateMachine::class)->transition($booking, BookingStatus::Expired, ActorType::System, 99);

    expect(BookingStatusHistory::query()->sole()->actor_id)->toBeNull();
});

it('rejects a disallowed transition without changing anything', function (BookingStatus $from, BookingStatus $to, ActorType $actor) {
    $booking = smBooking($from);

    expect(fn () => app(BookingStateMachine::class)->transition($booking, $to, $actor, 1))
        ->toThrow(BookingError::class, 'Perubahan status tidak diizinkan.');
    expect($booking->fresh()->status)->toBe($from)
        ->and(BookingStatusHistory::query()->count())->toBe(0);
})->with([
    'customer cancels confirmed' => [BookingStatus::Confirmed, BookingStatus::Cancelled, ActorType::Customer],
    'customer confirms' => [BookingStatus::PendingVerification, BookingStatus::Confirmed, ActorType::Customer],
    'admin expires' => [BookingStatus::PendingPayment, BookingStatus::Expired, ActorType::Admin],
    'skip to completed' => [BookingStatus::Confirmed, BookingStatus::Completed, ActorType::Admin],
    'reopen expired' => [BookingStatus::Expired, BookingStatus::PendingPayment, ActorType::Admin],
]);

it('maps a disallowed transition to 409 invalid_status_transition', function () {
    $error = BookingError::invalidTransition();

    expect($error->apiStatus())->toBe(409)->and($error->errorCode())->toBe('invalid_status_transition');
});
