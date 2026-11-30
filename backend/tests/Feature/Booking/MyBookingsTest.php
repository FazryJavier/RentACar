<?php

use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Models\Booking;
use App\Models\BookingStatusHistory;
use App\Models\Branch;
use App\Models\Car;
use App\Models\Customer;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\Browser;
use Tests\TestCase;

uses(RefreshDatabase::class);

beforeEach(function () {
    // 1 Dec 2026 08:00 WIB.
    $this->travelTo(CarbonImmutable::parse('2026-12-01T01:00:00Z'));
    $this->branch = Branch::factory()->create(['slug' => 'jakarta', 'opening_time' => '07:00', 'closing_time' => '21:00']);
    $this->customer = Customer::factory()->create(['email' => 'budi@example.test', 'password' => 'rahasia123']);
    $this->browser = new Browser($this);
    $this->browser->post('/api/v1/auth/login', ['email' => 'budi@example.test', 'password' => 'rahasia123'])->assertOk();
});

/** A booking of the signed-in customer on its own car, `$daysAhead` days from 3 Dec. */
function myTestBooking(BookingStatus $status, int $daysAhead = 0, ?Customer $customer = null, array $extra = []): Booking
{
    $car = Car::factory()->create(['branch_id' => test()->branch->id]);

    return Booking::factory()
        ->forCar($car, CarbonImmutable::parse('2026-12-03T02:00:00Z')->addDays($daysAhead), 2)
        ->status($status)
        ->create([
            'customer_id' => ($customer ?? test()->customer)->id,
            'payment_deadline' => $status === BookingStatus::PendingPayment ? now()->addHours(2) : null,
            ...$extra,
        ]);
}

function otherTestCustomerBrowser(TestCase $test): Browser
{
    Customer::factory()->create(['email' => 'ani@example.test', 'password' => 'rahasia123']);
    $browser = new Browser($test);
    $browser->post('/api/v1/auth/login', ['email' => 'ani@example.test', 'password' => 'rahasia123'])->assertOk();

    return $browser;
}

describe('list', function () {
    it('shows only the customer\'s bookings by group, newest first', function () {
        $older = myTestBooking(BookingStatus::Confirmed, 0, extra: ['created_at' => now()->subDay()]);
        $newer = myTestBooking(BookingStatus::PendingPayment, 5);
        $done = myTestBooking(BookingStatus::Completed, 10);
        $cancelled = myTestBooking(BookingStatus::Cancelled, 15);
        myTestBooking(BookingStatus::Confirmed, 20, Customer::factory()->create());

        $active = $this->browser->get('/api/v1/me/bookings')->assertOk()->assertJsonPath('meta.total', 2);
        expect($active->json('data.*.code'))->toBe([$newer->code, $older->code])
            ->and(array_keys($active->json('data.0')))->toBe([
                'code', 'status', 'car', 'branch', 'pickup_at', 'return_at', 'total_amount', 'payment_deadline', 'created_at',
            ]);

        expect($this->browser->get('/api/v1/me/bookings?filter[group]=history')->json('data.*.code'))->toBe([$done->code])
            ->and($this->browser->get('/api/v1/me/bookings?filter[group]=cancelled')->json('data.*.code'))->toBe([$cancelled->code]);
    });

    it('paginates by 12', function () {
        foreach (range(0, 12) as $i) {
            myTestBooking(BookingStatus::Confirmed, $i * 3);
        }

        $this->browser->get('/api/v1/me/bookings')
            ->assertOk()
            ->assertJsonCount(12, 'data')
            ->assertJsonPath('meta.total', 13)
            ->assertJsonPath('meta.total_pages', 2);
    });

    it('moves an overdue unpaid booking to history before listing', function () {
        $booking = myTestBooking(BookingStatus::PendingPayment);
        $booking->forceFill(['payment_deadline' => now()->subMinute()])->save();

        expect($this->browser->get('/api/v1/me/bookings')->json('data'))->toBe([])
            ->and($this->browser->get('/api/v1/me/bookings?filter[group]=history')->json('data.0.status'))->toBe('expired');
    });

    it('rejects an unknown group and requires a session', function () {
        $this->browser->get('/api/v1/me/bookings?filter[group]=semua')
            ->assertUnprocessable()
            ->assertJsonPath('errors.0.field', 'filter.group');

        (new Browser($this))->get('/api/v1/me/bookings')->assertUnauthorized();
    });
});

describe('detail', function () {
    it('includes the timeline and whether the customer may cancel', function () {
        $booking = myTestBooking(BookingStatus::PendingVerification);
        BookingStatusHistory::query()->create(['booking_id' => $booking->id, 'from_status' => null, 'to_status' => BookingStatus::PendingPayment, 'actor_type' => ActorType::Customer, 'actor_id' => $this->customer->id]);
        $this->travel(5)->minutes();
        BookingStatusHistory::query()->create(['booking_id' => $booking->id, 'from_status' => BookingStatus::PendingPayment, 'to_status' => BookingStatus::PendingVerification, 'actor_type' => ActorType::Customer, 'actor_id' => $this->customer->id]);

        $this->browser->get("/api/v1/me/bookings/{$booking->code}")
            ->assertOk()
            ->assertJsonPath('data.can_cancel', true)
            ->assertJsonPath('data.timeline', [
                ['from_status' => null, 'to_status' => 'pending_payment', 'actor_type' => 'customer', 'reason' => null, 'at' => '2026-12-01T01:00:00Z'],
                ['from_status' => 'pending_payment', 'to_status' => 'pending_verification', 'actor_type' => 'customer', 'reason' => null, 'at' => '2026-12-01T01:05:00Z'],
            ]);

        $confirmed = myTestBooking(BookingStatus::Confirmed, 5);
        $this->browser->get("/api/v1/me/bookings/{$confirmed->code}")->assertJsonPath('data.can_cancel', false);
    });

    it('never exposes plate numbers, GPS or internal ids', function () {
        $booking = myTestBooking(BookingStatus::Confirmed);
        $plate = $booking->car->plate_number;

        $json = $this->browser->get("/api/v1/me/bookings/{$booking->code}")->assertOk()->getContent();
        $data = json_decode($json, true)['data'];

        expect($json)->not->toContain($plate)
            ->and(strtolower($json))->not->toContain('latitude')->not->toContain('longitude')->not->toContain('gps')->not->toContain('position')
            ->and($data)->not->toHaveKey('id')->not->toHaveKey('customer_id')->not->toHaveKey('car_id')
            ->and(collect($data['timeline'])->every(fn (array $entry) => ! array_key_exists('actor_id', $entry)))->toBeTrue();
    });
});

describe('cancel', function () {
    it('cancels a booking waiting for payment and frees the schedule', function () {
        $booking = myTestBooking(BookingStatus::PendingPayment);

        $this->browser->json('POST', "/api/v1/me/bookings/{$booking->code}/cancel")
            ->assertOk()
            ->assertJsonPath('message', 'Pemesanan dibatalkan.')
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.status_reason', 'Dibatalkan oleh pelanggan.')
            ->assertJsonPath('data.can_cancel', false);

        $history = BookingStatusHistory::query()->where('booking_id', $booking->id)->sole();
        expect($history->actor_type)->toBe(ActorType::Customer)->and($history->actor_id)->toBe($this->customer->id);

        // The same car and window can be held again.
        Booking::factory()->forCar($booking->car, CarbonImmutable::parse('2026-12-03T02:00:00Z'), 2)
            ->status(BookingStatus::Confirmed)->create();
        expect(Booking::query()->where('car_id', $booking->car_id)->count())->toBe(2);
    });

    it('cancels a booking waiting for verification with a reason', function () {
        $booking = myTestBooking(BookingStatus::PendingVerification);

        $this->browser->json('POST', "/api/v1/me/bookings/{$booking->code}/cancel", ['reason' => 'Ganti jadwal'])
            ->assertOk()
            ->assertJsonPath('data.status_reason', 'Ganti jadwal');
    });

    it('refuses to cancel once confirmed or final', function (BookingStatus $status) {
        $booking = myTestBooking($status);

        $this->browser->json('POST', "/api/v1/me/bookings/{$booking->code}/cancel")
            ->assertStatus(409)
            ->assertJsonPath('errors.0.code', 'invalid_status_transition');
        expect($booking->fresh()->status)->toBe($status);
    })->with([BookingStatus::Confirmed, BookingStatus::Ongoing, BookingStatus::Completed, BookingStatus::Expired, BookingStatus::Cancelled]);

    it('validates the reason length', function () {
        $booking = myTestBooking(BookingStatus::PendingPayment);

        $this->browser->json('POST', "/api/v1/me/bookings/{$booking->code}/cancel", ['reason' => str_repeat('a', 301)])
            ->assertUnprocessable()
            ->assertJsonPath('errors.0.field', 'reason');
    });

    it('hides other customers\' bookings', function () {
        $booking = myTestBooking(BookingStatus::PendingPayment);

        otherTestCustomerBrowser($this)->json('POST', "/api/v1/me/bookings/{$booking->code}/cancel")->assertNotFound();
        (new Browser($this))->json('POST', "/api/v1/me/bookings/{$booking->code}/cancel")->assertUnauthorized();
        expect($booking->fresh()->status)->toBe(BookingStatus::PendingPayment);
    });
});
