<?php

use App\Enums\BookingStatus;
use App\Models\Booking;
use App\Models\BookingStatusHistory;
use App\Models\Branch;
use App\Models\Car;
use Carbon\CarbonImmutable;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\Browser;

uses(RefreshDatabase::class);

beforeEach(function () {
    // 1 Dec 2026 08:00 WIB.
    $this->travelTo(CarbonImmutable::parse('2026-12-01T01:00:00Z'));
    $this->branch = Branch::factory()->create(['slug' => 'jakarta', 'opening_time' => '07:00', 'closing_time' => '21:00']);
    $this->car = Car::factory()->create(['slug' => 'toyota-uji', 'branch_id' => $this->branch->id]);
});

function overdueTestBooking(Car $car, string $pickupUtc, DateTimeInterface $deadline, BookingStatus $status = BookingStatus::PendingPayment): Booking
{
    return Booking::factory()->forCar($car, CarbonImmutable::parse($pickupUtc), 2)->status($status)
        ->create(['payment_deadline' => $deadline]);
}

it('expires only overdue unpaid bookings, with a system history row', function () {
    $overdue = overdueTestBooking($this->car, '2026-12-03T02:00:00Z', now()->subMinute());
    $waiting = overdueTestBooking(Car::factory()->create(), '2026-12-03T02:00:00Z', now()->addHour());
    $verifying = overdueTestBooking(Car::factory()->create(), '2026-12-03T02:00:00Z', now()->subHour(), BookingStatus::PendingVerification);

    $this->artisan('bookings:expire')->expectsOutput('Expired 1 bookings.')->assertSuccessful();

    expect($overdue->fresh()->status)->toBe(BookingStatus::Expired)
        ->and($overdue->fresh()->status_reason)->toBe('Batas waktu pembayaran terlewat.')
        ->and($waiting->fresh()->status)->toBe(BookingStatus::PendingPayment)
        ->and($verifying->fresh()->status)->toBe(BookingStatus::PendingVerification);

    $history = BookingStatusHistory::query()->where('booking_id', $overdue->id)->latest('id')->first();
    expect($history->actor_type->value)->toBe('system')->and($history->actor_id)->toBeNull();
});

it('is idempotent', function () {
    overdueTestBooking($this->car, '2026-12-03T02:00:00Z', now()->subMinute());

    $this->artisan('bookings:expire')->expectsOutput('Expired 1 bookings.');
    $this->artisan('bookings:expire')->expectsOutput('Expired 0 bookings.');
});

it('frees the car schedule for a new booking', function () {
    overdueTestBooking($this->car, '2026-12-03T02:00:00Z', now()->addMinutes(30));
    $query = http_build_query(['branch' => 'jakarta', 'pickup_at' => '2026-12-03T09:00:00+07:00', 'return_at' => '2026-12-05T09:00:00+07:00']);
    $browser = new Browser($this);
    $browser->get("/api/v1/public/cars/toyota-uji/availability?{$query}")->assertJsonPath('data.available', false);

    $this->travel(31)->minutes();
    $this->artisan('bookings:expire')->assertSuccessful();

    $browser->get("/api/v1/public/cars/toyota-uji/availability?{$query}")->assertJsonPath('data.available', true);
    // The window is free for a new holding booking (the exclusion constraint agrees).
    Booking::factory()->forCar($this->car, CarbonImmutable::parse('2026-12-03T02:00:00Z'), 2)
        ->status(BookingStatus::Confirmed)->create();
    expect(Booking::query()->where('car_id', $this->car->id)->count())->toBe(2);
});

it('runs every minute without overlapping', function () {
    $event = collect(app(Schedule::class)->events())
        ->first(fn ($event) => str_contains((string) $event->command, 'bookings:expire'));

    expect($event)->not->toBeNull()
        ->and($event->expression)->toBe('* * * * *')
        ->and($event->withoutOverlapping)->toBeTrue();
});
