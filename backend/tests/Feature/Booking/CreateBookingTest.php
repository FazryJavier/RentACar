<?php

use App\Enums\BookingStatus;
use App\Models\Booking;
use App\Models\BookingStatusHistory;
use App\Models\Branch;
use App\Models\Brand;
use App\Models\Car;
use App\Models\Category;
use App\Models\Customer;
use App\Models\IdempotencyKey;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\Browser;

uses(RefreshDatabase::class);

const CHECKOUT_PICKUP = '2026-12-03T09:00:00+07:00';
const CHECKOUT_RETURN = '2026-12-05T09:00:00+07:00';

beforeEach(function () {
    // 1 Dec 2026 08:00 WIB.
    $this->travelTo(CarbonImmutable::parse('2026-12-01T01:00:00Z'));
    $this->branch = Branch::factory()->create(['slug' => 'jakarta', 'opening_time' => '07:00', 'closing_time' => '21:00']);
    $this->car = Car::factory()->create([
        'slug' => 'toyota-avanza-2026',
        'branch_id' => $this->branch->id,
        'category_id' => Category::factory()->create()->id,
        'brand_id' => Brand::factory()->create(['name' => 'Toyota'])->id,
        'model_name' => 'Avanza',
        'year' => 2026,
        'daily_price' => 400_000,
        'deposit' => 500_000,
    ]);
    $this->customer = Customer::factory()->create([
        'email' => 'budi@example.test', 'password' => 'rahasia123', 'phone' => '6281111111111',
        'license_number' => '123456789012',
    ]);
    $this->browser = new Browser($this);
    $this->browser->post('/api/v1/auth/login', ['email' => 'budi@example.test', 'password' => 'rahasia123'])->assertOk();
});

function checkoutPriceToken(string $pickup = CHECKOUT_PICKUP, string $return = CHECKOUT_RETURN, string $car = 'toyota-avanza-2026'): string
{
    $query = http_build_query(['branch' => 'jakarta', 'pickup_at' => $pickup, 'return_at' => $return]);

    return test()->browser->get("/api/v1/public/cars/{$car}/availability?{$query}")->json('data.price_token');
}

/** @param array<string, mixed> $overrides */
function checkoutRequest(array $overrides = [], ?string $key = null): array
{
    return [
        'body' => [
            'car' => 'toyota-avanza-2026',
            'branch' => 'jakarta',
            'pickup_at' => CHECKOUT_PICKUP,
            'return_at' => CHECKOUT_RETURN,
            'renter_name' => 'Budi Santoso',
            'renter_phone' => '0812-3456-7890',
            'renter_license_number' => '1234 5678 9012',
            'notes' => 'Jemput pagi',
            'terms_accepted' => true,
            'price_token' => checkoutPriceToken(),
            ...$overrides,
        ],
        'key' => $key ?? (string) Str::uuid(),
    ];
}

function submitBooking(array $request): TestResponse
{
    return test()->browser->json('POST', '/api/v1/me/bookings', $request['body'], ['Idempotency-Key' => $request['key']]);
}

function existingBooking(Car $car, string $pickupUtc, int $days, BookingStatus $status, array $extra = []): Booking
{
    $start = CarbonImmutable::parse($pickupUtc);

    return Booking::factory()->forCar($car, $start, $days)->status($status)->create($extra);
}

describe('creating a booking', function () {
    it('creates a pending booking with snapshots, deadline, code and history', function () {
        $response = submitBooking(checkoutRequest(['customer_id' => 999]))
            ->assertCreated()
            ->assertJsonPath('message', 'Pemesanan berhasil dibuat.')
            ->assertJsonPath('data.status', 'pending_payment')
            ->assertJsonPath('data.payment_deadline', '2026-12-01T03:00:00Z')
            ->assertJsonPath('data.pickup_at', '2026-12-03T02:00:00Z')
            ->assertJsonPath('data.return_at', '2026-12-05T02:00:00Z')
            ->assertJsonPath('data.car.name', 'Toyota Avanza 2026')
            ->assertJsonPath('data.branch.slug', 'jakarta')
            ->assertJsonPath('data.price', [
                'daily_price' => 400_000, 'rental_days' => 2, 'rental_subtotal' => 800_000,
                'deposit' => 500_000, 'total_amount' => 1_300_000,
            ])
            ->assertJsonPath('data.renter', ['name' => 'Budi Santoso', 'phone' => '6281234567890', 'license_number_masked' => '••••••••9012'])
            ->assertJsonPath('data.payment_instructions.amount', 1_300_000)
            ->assertJsonPath('data.payment_instructions.is_simulation', true);

        expect($response->json('data.code'))->toMatch('/^RAC-261201-[A-Z2-9]{4}$/')
            ->and($response->json('data'))->not->toHaveKey('id');

        $booking = Booking::query()->sole();
        expect($booking->customer_id)->toBe($this->customer->id)
            ->and($booking->renter_license_number)->toBe('123456789012')
            ->and($booking->blocked_until->toIso8601ZuluString())->toBe('2026-12-05T04:00:00Z')
            ->and($booking->terms_accepted_at)->not->toBeNull()
            ->and(BookingStatusHistory::query()->where('booking_id', $booking->id)->sole()->to_status)->toBe(BookingStatus::PendingPayment);
    });

    it('lets the owner read the booking and hides it from other customers', function () {
        $code = submitBooking(checkoutRequest())->assertCreated()->json('data.code');

        $this->browser->get("/api/v1/me/bookings/{$code}")->assertOk()->assertJsonPath('data.code', $code);

        Customer::factory()->create(['email' => 'ani@example.test', 'password' => 'rahasia123']);
        $other = new Browser($this);
        $other->post('/api/v1/auth/login', ['email' => 'ani@example.test', 'password' => 'rahasia123'])->assertOk();
        $other->get("/api/v1/me/bookings/{$code}")->assertNotFound();
        $other->get('/api/v1/me/bookings/RAC-000000-AAAA')->assertNotFound();
    });

    it('requires a signed-in customer', function () {
        $guest = new Browser($this);
        $guest->json('POST', '/api/v1/me/bookings', checkoutRequest()['body'], ['Idempotency-Key' => (string) Str::uuid()])
            ->assertUnauthorized();
    });

    it('rejects a blocked customer', function () {
        $this->customer->forceFill(['is_blocked' => true])->save();

        submitBooking(checkoutRequest())->assertForbidden()->assertJsonPath('errors.0.code', 'account_blocked');
        expect(Booking::query()->count())->toBe(0);
    });

    it('returns 404 for an unknown or inactive car', function () {
        submitBooking(checkoutRequest(['car' => 'tidak-ada']))->assertNotFound();

        $request = checkoutRequest();
        $this->car->forceFill(['status' => 'maintenance'])->save();
        submitBooking($request)->assertNotFound();
    });

    it('rejects a branch other than the car branch', function () {
        Branch::factory()->create(['slug' => 'bandung', 'opening_time' => '07:00', 'closing_time' => '21:00']);

        submitBooking(checkoutRequest(['branch' => 'bandung']))->assertStatus(409)->assertJsonPath('errors.0.code', 'car_unavailable');
    });
});

describe('availability', function () {
    it('rejects a window that overlaps a confirmed booking including the preparation buffer', function () {
        // Returned 3 Dec 08:00 WIB; blocked until 10:00 WIB, after the 09:00 pickup.
        existingBooking($this->car, '2026-12-02T01:00:00Z', 1, BookingStatus::Confirmed, [
            'return_at' => CarbonImmutable::parse('2026-12-03T01:00:00Z'),
            'blocked_until' => CarbonImmutable::parse('2026-12-03T03:00:00Z'),
        ]);

        submitBooking(checkoutRequest())->assertStatus(409)
            ->assertJsonPath('errors.0.code', 'car_unavailable')
            ->assertJsonPath('message', 'Maaf, mobil ini baru saja dipesan untuk jadwal tersebut.');
    });

    it('expires an overdue unpaid booking of the car instead of being blocked by it', function () {
        $old = existingBooking($this->car, '2026-12-03T02:00:00Z', 2, BookingStatus::PendingPayment, [
            'payment_deadline' => CarbonImmutable::parse('2026-12-01T00:30:00Z'),
        ]);

        submitBooking(checkoutRequest())->assertCreated();

        expect($old->fresh()->status)->toBe(BookingStatus::Expired)
            ->and(BookingStatusHistory::query()->where('booking_id', $old->id)->latest('id')->first()->actor_type->value)->toBe('system');
    });

    it('treats a booking waiting for verification as holding the schedule', function () {
        $request = checkoutRequest();
        existingBooking($this->car, '2026-12-03T02:00:00Z', 2, BookingStatus::PendingVerification);

        submitBooking($request)->assertStatus(409)->assertJsonPath('errors.0.code', 'car_unavailable');
    });
});

describe('idempotency', function () {
    it('returns the same booking when the same request is retried', function () {
        $request = checkoutRequest();

        $first = submitBooking($request)->assertCreated()->json('data.code');
        $second = submitBooking($request)->assertCreated()->json('data.code');

        expect($second)->toBe($first)->and(Booking::query()->count())->toBe(1)
            ->and(IdempotencyKey::query()->sole()->expires_at->toIso8601ZuluString())->toBe('2026-12-02T01:00:00Z');
    });

    it('rejects a reused key with a different body', function () {
        $request = checkoutRequest();
        submitBooking($request)->assertCreated();

        $request['body']['notes'] = 'Lain';
        submitBooking($request)->assertStatus(409)->assertJsonPath('errors.0.code', 'idempotency_key_reused');
        expect(Booking::query()->count())->toBe(1);
    });

    it('requires a UUID key', function (?string $key) {
        $headers = $key === null ? [] : ['Idempotency-Key' => $key];
        $this->browser->json('POST', '/api/v1/me/bookings', checkoutRequest()['body'], $headers)
            ->assertUnprocessable()
            ->assertJsonPath('errors.0.field', 'Idempotency-Key');
    })->with([null, 'bukan-uuid']);

    it('does not consume a key when the request fails', function () {
        $key = (string) Str::uuid();
        $blocker = existingBooking($this->car, '2026-12-03T02:00:00Z', 2, BookingStatus::Confirmed);
        submitBooking(checkoutRequest([], $key))->assertStatus(409);

        $blocker->forceFill(['status' => BookingStatus::Cancelled])->save();
        submitBooking(checkoutRequest([], $key))->assertCreated();
    });

    it('prunes expired keys', function () {
        submitBooking(checkoutRequest())->assertCreated();
        $this->travel(25)->hours();

        Artisan::call('bookings:prune-idempotency-keys');
        expect(IdempotencyKey::query()->count())->toBe(0);
    });
});

describe('price confirmation', function () {
    it('rejects a stale price and accepts the new token', function () {
        $request = checkoutRequest();
        $this->car->forceFill(['daily_price' => 450_000])->save();

        $response = submitBooking($request)->assertStatus(409)
            ->assertJsonPath('errors.0.code', 'price_changed')
            ->assertJsonPath('errors.0.details.price.total_amount', 1_400_000);
        expect(Booking::query()->count())->toBe(0);

        $retry = checkoutRequest(['price_token' => $response->json('errors.0.details.price_token')]);
        submitBooking($retry)->assertCreated()->assertJsonPath('data.price.total_amount', 1_400_000);
    });
});

describe('preconditions', function () {
    it('limits open bookings per customer', function () {
        existingBooking(Car::factory()->create(), '2026-12-10T02:00:00Z', 1, BookingStatus::PendingPayment, [
            'customer_id' => $this->customer->id, 'payment_deadline' => now()->addHour(),
        ]);
        existingBooking(Car::factory()->create(), '2026-12-12T02:00:00Z', 1, BookingStatus::PendingVerification, [
            'customer_id' => $this->customer->id,
        ]);

        submitBooking(checkoutRequest())->assertUnprocessable()
            ->assertJsonPath('errors.0.code', 'open_booking_limit')
            ->assertJsonPath('message', 'Selesaikan atau batalkan pemesanan yang menunggu pembayaran terlebih dahulu.');
    });

    it('needs a license number and saves it to an empty profile', function () {
        $this->customer->forceFill(['license_number' => null])->save();

        submitBooking(checkoutRequest(['renter_license_number' => null]))->assertUnprocessable()
            ->assertJsonPath('errors.0.code', 'profile_incomplete')
            ->assertJsonPath('errors.0.field', 'renter_license_number');

        submitBooking(checkoutRequest(['renter_license_number' => 'ab-1234567890']))->assertCreated();
        expect($this->customer->fresh()->license_number)->toBe('AB1234567890');
    });

    it('uses the profile license number when none is sent', function () {
        submitBooking(checkoutRequest(['renter_license_number' => null]))->assertCreated();
        expect(Booking::query()->sole()->renter_license_number)->toBe('123456789012');
    });

    it('validates the renter fields and the terms', function () {
        $response = submitBooking(checkoutRequest([
            'renter_name' => 'B',
            'renter_phone' => '12345',
            'renter_license_number' => 'AB',
            'notes' => str_repeat('a', 501),
            'terms_accepted' => false,
        ]))->assertUnprocessable();

        expect(collect($response->json('errors'))->pluck('field')->all())->toEqualCanonicalizing([
            'renter_name', 'renter_phone', 'renter_license_number', 'notes', 'terms_accepted',
        ])->and(collect($response->json('errors'))->firstWhere('field', 'terms_accepted')['message'])
            ->toBe('Setujui syarat & ketentuan untuk melanjutkan');
    });

    it('rate limits booking creation to 10 per hour', function () {
        foreach (range(1, 10) as $i) {
            submitBooking(checkoutRequest(['car' => 'tidak-ada']))->assertNotFound();
        }

        submitBooking(checkoutRequest())->assertStatus(429);
    });
});
