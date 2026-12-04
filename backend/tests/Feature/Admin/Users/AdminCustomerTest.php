<?php

use App\Enums\BookingStatus;
use App\Enums\PaymentStatus;
use App\Models\AuditLog;
use App\Models\Booking;
use App\Models\Branch;
use App\Models\Car;
use App\Models\Customer;
use App\Models\Payment;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\Support\AdminBrowsers;
use Tests\Support\Browser;
use Tests\TestCase;

uses(RefreshDatabase::class);

beforeEach(function () {
    // 1 Dec 2026 08:00 WIB.
    $this->travelTo(CarbonImmutable::parse('2026-12-01T01:00:00Z'));
    Storage::fake('local');
    $this->branch = Branch::factory()->create(['name' => 'Jakarta']);
    $this->otherBranch = Branch::factory()->create(['name' => 'Bandung']);
    $this->super = AdminBrowsers::superAdmin($this, $this->superAdmin);
    $this->customer = Customer::factory()->create([
        'name' => 'Budi Santoso', 'email' => 'budi@example.test', 'password' => 'rahasia123',
        'phone' => '6281234567890', 'license_number' => '123456789012',
    ]);
});

function adminCustomerBooking(Customer $customer, Branch $branch, BookingStatus $status, string $pickupUtc = '2026-12-03T02:00:00Z', array $extra = []): Booking
{
    $car = Car::factory()->create(['branch_id' => $branch->id]);

    return Booking::factory()
        ->forCar($car, CarbonImmutable::parse($pickupUtc), 2)
        ->status($status)
        ->create([
            'customer_id' => $customer->id,
            'payment_deadline' => $status === BookingStatus::PendingPayment ? now()->addHours(2) : null,
            ...$extra,
        ]);
}

function adminCustomerProof(Booking $booking, int $attempt = 1, PaymentStatus $status = PaymentStatus::Pending): Payment
{
    $path = "payments/{$booking->code}/proof-{$attempt}.png";
    Storage::disk('local')->put($path, 'png-bytes');

    return Payment::factory()->create([
        'booking_id' => $booking->id, 'attempt_no' => $attempt, 'proof_path' => $path,
        'proof_mime' => 'image/png', 'status' => $status,
    ]);
}

function adminCustomerSignedIn(TestCase $test, Customer $customer): Browser
{
    $browser = new Browser($test);
    $browser->post('/api/v1/auth/login', ['email' => $customer->email, 'password' => 'rahasia123'])->assertOk();

    return $browser;
}

describe('list', function () {
    it('searches, filters by status, paginates and masks numbers', function () {
        Customer::factory()->blocked()->create(['name' => 'Budiman Blocked', 'email' => 'blocked@example.test']);
        Customer::factory()->create(['name' => 'Siti Aminah', 'email' => 'siti.aminah@example.test']);
        adminCustomerBooking($this->customer, $this->branch, BookingStatus::Completed);

        $response = $this->super->get('/api/v1/admin/customers?q=budi')->assertOk();
        expect($response->json('meta.total'))->toBe(2);

        $blocked = $this->super->get('/api/v1/admin/customers?q=budi&filter[status]=blocked')->assertOk();
        expect($blocked->json('data.*.name'))->toBe(['Budiman Blocked']);

        $active = $this->super->get('/api/v1/admin/customers?filter[status]=active&sort=name')->assertOk();
        expect($active->json('data.*.name'))->toBe(['Budi Santoso', 'Siti Aminah']);

        $item = collect($response->json('data'))->firstWhere('email', 'budi@example.test');
        expect($item)->toMatchArray([
            'phone_masked' => '6281••••••890',
            'license_number_masked' => '••••••••9012',
            'is_blocked' => false,
            'bookings_count' => 1,
        ])->and($item)->toHaveKeys(['id', 'name', 'last_login_at', 'created_at'])
            ->and($response->getContent())->not->toContain('6281234567890')
            ->and($response->getContent())->not->toContain('123456789012');
    });

    it('leaves an empty licence null', function () {
        $this->customer->forceFill(['license_number' => null])->save();

        expect($this->super->get('/api/v1/admin/customers')->json('data.0.license_number_masked'))->toBeNull();
    });

    it('hides deleted customers and rejects an unknown status', function () {
        $this->customer->delete();

        expect($this->super->get('/api/v1/admin/customers')->json('meta.total'))->toBe(0);
        $this->super->get("/api/v1/admin/customers/{$this->customer->id}")->assertNotFound();

        $this->super->get('/api/v1/admin/customers?filter[status]=x')
            ->assertUnprocessable()
            ->assertJsonPath('errors.0.field', 'filter.status');
    });

    it('lets staf read every customer', function () {
        $staff = AdminBrowsers::staff($this, $staffAdmin, $this->branch);

        expect($staff->get('/api/v1/admin/customers')->assertOk()->json('meta.total'))->toBe(1);
    });
});

describe('detail', function () {
    it('shows the full phone, a masked licence and every branch to a super admin, newest first', function () {
        $older = adminCustomerBooking($this->customer, $this->branch, BookingStatus::Completed, '2026-11-20T02:00:00Z');
        $this->travel(1)->minutes();
        $newer = adminCustomerBooking($this->customer, $this->otherBranch, BookingStatus::Confirmed);

        $data = $this->super->get("/api/v1/admin/customers/{$this->customer->id}")->assertOk()->json('data');

        expect($data['phone'])->toBe('6281234567890')
            ->and($data['license_number_masked'])->toBe('••••••••9012')
            ->and($data)->not->toHaveKey('license_number')
            ->and($data['bookings_total'])->toBe(2)
            ->and(array_column($data['bookings'], 'code'))->toBe([$newer->code, $older->code])
            ->and($data['bookings'][0])->toHaveKeys(['id', 'code', 'status', 'car', 'branch', 'pickup_at', 'return_at', 'total_amount'])
            ->and($data['bookings'][0]['branch']['name'])->toBe('Bandung');
    });

    it('limits the rental history to the staf branch', function () {
        $mine = adminCustomerBooking($this->customer, $this->branch, BookingStatus::Completed);
        adminCustomerBooking($this->customer, $this->otherBranch, BookingStatus::Completed);
        $staff = AdminBrowsers::staff($this, $staffAdmin, $this->branch);

        $data = $staff->get("/api/v1/admin/customers/{$this->customer->id}")->assertOk()->json('data');

        expect($data['name'])->toBe('Budi Santoso')
            ->and($data['bookings_total'])->toBe(1)
            ->and(array_column($data['bookings'], 'code'))->toBe([$mine->code]);
    });
});

describe('reveal licence', function () {
    it('returns the number uncached and audits without it', function () {
        $staff = AdminBrowsers::staff($this, $staffAdmin, $this->branch);

        $response = $staff->post("/api/v1/admin/customers/{$this->customer->id}/reveal-license")
            ->assertOk()
            ->assertJsonPath('data.license_number', '123456789012');
        expect($response->headers->get('Cache-Control'))->toContain('no-store');

        $log = AuditLog::query()->where('action', 'admin.customer.license_revealed')->sole();
        expect($log->actor_id)->toBe($staffAdmin->id)
            ->and($log->subject_id)->toBe($this->customer->id)
            ->and(json_encode([$log->changes, $log->meta]))->not->toContain('123456789012');
    });
});

describe('edit', function () {
    it('normalises the phone, bumps the version and audits the change', function () {
        $response = $this->super->json('PATCH', "/api/v1/admin/customers/{$this->customer->id}", [
            'phone' => '0812 0000 1111', 'license_number' => 'ab-12 3456 7890', 'version' => 1,
        ])->assertOk();

        expect($response->json('data.phone'))->toBe('6281200001111')
            ->and($response->json('data.version'))->toBe(2)
            ->and($this->customer->refresh()->license_number)->toBe('AB1234567890');

        $log = AuditLog::query()->where('action', 'admin.customer.updated')->sole();
        expect($log->changes['phone'])->toBe(['6281234567890', '6281200001111'])
            ->and($log->changes['license_number'])->toBe(['•', '•'])
            ->and(json_encode($log->changes))->not->toContain('AB1234567890');
    });

    it('rejects a duplicate email in another case and a stale version', function () {
        Customer::factory()->create(['email' => 'siti@example.test']);

        $this->super->json('PATCH', "/api/v1/admin/customers/{$this->customer->id}", ['email' => 'SITI@example.test', 'version' => 1])
            ->assertUnprocessable()
            ->assertJsonPath('errors.0.field', 'email');

        $this->super->json('PATCH', "/api/v1/admin/customers/{$this->customer->id}", ['name' => 'Budi Baru', 'version' => 1])->assertOk();
        $this->super->json('PATCH', "/api/v1/admin/customers/{$this->customer->id}", ['name' => 'Budi Lama', 'version' => 1])
            ->assertStatus(409)
            ->assertJsonPath('errors.0.code', 'version_conflict');

        expect($this->customer->refresh()->name)->toBe('Budi Baru');
    });

    it('keeps the own email and validates fields', function () {
        $this->super->json('PATCH', "/api/v1/admin/customers/{$this->customer->id}", ['email' => 'BUDI@example.test', 'version' => 1])->assertOk();
        $this->super->json('PATCH', "/api/v1/admin/customers/{$this->customer->id}", ['phone' => '123', 'license_number' => 'X', 'version' => 1])
            ->assertUnprocessable();
        $this->super->json('PATCH', "/api/v1/admin/customers/{$this->customer->id}", ['name' => 'Tanpa Versi'])
            ->assertUnprocessable()
            ->assertJsonPath('errors.0.field', 'version');
    });
});

describe('block', function () {
    it('signs the customer out, refuses login and bookings, then unblocks', function () {
        $customerBrowser = adminCustomerSignedIn($this, $this->customer);
        $token = $this->customer->refresh()->remember_token;

        $this->super->post("/api/v1/admin/customers/{$this->customer->id}/block", ['reason' => 'Spam pemesanan'])
            ->assertOk()
            ->assertJsonPath('data.is_blocked', true)
            ->assertJsonPath('data.blocked_reason', 'Spam pemesanan');
        expect($this->customer->refresh()->remember_token)->not->toBe($token);

        $customerBrowser->get('/api/v1/me')->assertForbidden()->assertJsonPath('errors.0.code', 'account_blocked');
        $customerBrowser->get('/api/v1/me')->assertUnauthorized();

        $again = new Browser($this);
        $again->post('/api/v1/auth/login', ['email' => 'budi@example.test', 'password' => 'rahasia123'])
            ->assertForbidden()
            ->assertJsonPath('errors.0.code', 'account_blocked');
        expect(Booking::query()->count())->toBe(0);

        $log = AuditLog::query()->where('action', 'admin.customer.blocked')->sole();
        expect($log->changes['blocked_reason'])->toBe([null, 'Spam pemesanan']);

        $this->super->post("/api/v1/admin/customers/{$this->customer->id}/unblock")
            ->assertOk()
            ->assertJsonPath('data.is_blocked', false)
            ->assertJsonPath('data.blocked_reason', null);
        expect(AuditLog::query()->where('action', 'admin.customer.unblocked')->count())->toBe(1);
        adminCustomerSignedIn($this, $this->customer);
    });

    it('refuses bookings from a session blocked mid-way', function () {
        $customerBrowser = adminCustomerSignedIn($this, $this->customer);
        $this->super->post("/api/v1/admin/customers/{$this->customer->id}/block", ['reason' => 'Spam pemesanan'])->assertOk();

        $customerBrowser->json('POST', '/api/v1/me/bookings', ['car' => 'x'], ['Idempotency-Key' => 'b7a1c3e2-0000-4000-8000-000000000001'])
            ->assertForbidden()
            ->assertJsonPath('errors.0.code', 'account_blocked');
        expect(Booking::query()->count())->toBe(0);
    });

    it('requires a reason of 5–300 characters and updates it when blocked again', function () {
        $this->super->post("/api/v1/admin/customers/{$this->customer->id}/block", ['reason' => 'abcd'])
            ->assertUnprocessable()
            ->assertJsonPath('errors.0.field', 'reason');
        $this->super->post("/api/v1/admin/customers/{$this->customer->id}/block", ['reason' => 'abcde'])->assertOk();
        $this->super->post("/api/v1/admin/customers/{$this->customer->id}/block", ['reason' => 'Alasan baru'])
            ->assertOk()
            ->assertJsonPath('data.blocked_reason', 'Alasan baru');
    });
});

describe('authorization', function () {
    it('forbids staf from changing customers', function () {
        $staff = AdminBrowsers::staff($this, $staffAdmin, $this->branch);
        $id = $this->customer->id;

        $staff->json('PATCH', "/api/v1/admin/customers/{$id}", ['name' => 'X Y', 'version' => 1])->assertForbidden();
        $staff->post("/api/v1/admin/customers/{$id}/block", ['reason' => 'Spam pemesanan'])->assertForbidden();
        $staff->post("/api/v1/admin/customers/{$id}/unblock")->assertForbidden();
        $staff->json('DELETE', "/api/v1/admin/customers/{$id}")->assertForbidden();

        $fresh = $this->customer->refresh();
        expect($fresh->name)->toBe('Budi Santoso')
            ->and($fresh->is_blocked)->toBeFalse()
            ->and($fresh->trashed())->toBeFalse();
    });

    it('answers 401 without an admin session, also for a customer session', function () {
        (new Browser($this))->get('/api/v1/admin/customers')->assertUnauthorized();
        adminCustomerSignedIn($this, $this->customer)->get('/api/v1/admin/customers')->assertUnauthorized();
    });

    it('signs out an inactive admin with 403', function () {
        $this->superAdmin->forceFill(['is_active' => false])->save();

        $this->super->get('/api/v1/admin/customers')->assertForbidden()->assertJsonPath('errors.0.code', 'account_blocked');
    });

    it('answers 404 for an unknown id', function () {
        $this->super->get('/api/v1/admin/customers/999999')->assertNotFound();
        $this->super->post('/api/v1/admin/customers/999999/block', ['reason' => 'Spam pemesanan'])->assertNotFound();
    });
});
