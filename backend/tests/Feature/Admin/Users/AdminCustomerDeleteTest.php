<?php

use App\Enums\BookingStatus;
use App\Enums\PaymentStatus;
use App\Models\AuditLog;
use App\Models\Booking;
use App\Models\BookingStatusHistory;
use App\Models\Branch;
use App\Models\Car;
use App\Models\Customer;
use App\Models\Payment;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\Support\AdminBrowsers;
use Tests\Support\Browser;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-01T01:00:00Z'));
    Storage::fake('local');
    $this->branch = Branch::factory()->create();
    $this->super = AdminBrowsers::superAdmin($this, $this->superAdmin);
    $this->customer = Customer::factory()->create([
        'name' => 'Budi Santoso', 'email' => 'budi@example.test', 'password' => 'rahasia123',
        'phone' => '6281234567890', 'license_number' => '123456789012', 'address' => 'Jl. Merdeka 1',
    ]);
});

function customerDeleteBooking(Customer $customer, Branch $branch, BookingStatus $status, string $pickupUtc = '2026-12-03T02:00:00Z'): Booking
{
    $car = Car::factory()->create(['branch_id' => $branch->id]);

    return Booking::factory()
        ->forCar($car, CarbonImmutable::parse($pickupUtc), 2)
        ->status($status)
        ->create([
            'customer_id' => $customer->id,
            'renter_name' => 'Budi Santoso',
            'renter_phone' => '6281234567890',
            'renter_license_number' => '123456789012',
            'notes' => 'Antar ke rumah',
            'payment_deadline' => $status === BookingStatus::PendingPayment ? now()->addHours(2) : null,
        ]);
}

function customerDeleteProof(Booking $booking, int $attempt, PaymentStatus $status): Payment
{
    $path = "payments/{$booking->code}/proof-{$attempt}.png";
    Storage::disk('local')->put($path, 'png-bytes');

    return Payment::factory()->create([
        'booking_id' => $booking->id, 'attempt_no' => $attempt, 'proof_path' => $path,
        'proof_mime' => 'image/png', 'status' => $status,
    ]);
}

function customerDeleteAssertUntouched(Customer $customer): void
{
    $fresh = Customer::query()->withTrashed()->findOrFail($customer->id);
    expect($fresh->trashed())->toBeFalse()
        ->and($fresh->name)->toBe('Budi Santoso')
        ->and($fresh->email)->toBe('budi@example.test');
}

describe('delete from the admin panel', function () {
    it('refuses while a booking is ongoing or confirmed', function (BookingStatus $status) {
        customerDeleteBooking($this->customer, $this->branch, $status, '2026-11-30T02:00:00Z');
        $pending = customerDeleteBooking($this->customer, $this->branch, BookingStatus::PendingPayment);

        $this->super->json('DELETE', "/api/v1/admin/customers/{$this->customer->id}")
            ->assertStatus(409)
            ->assertJsonPath('errors.0.code', 'customer_has_active_bookings')
            ->assertJsonPath('errors.0.details.active_bookings', 1)
            ->assertJsonPath('message', 'Pelanggan masih punya 1 pemesanan terkonfirmasi atau berjalan sehingga akunnya belum bisa dihapus.');

        customerDeleteAssertUntouched($this->customer);
        expect($pending->refresh()->status)->toBe(BookingStatus::PendingPayment);
    })->with([BookingStatus::Ongoing, BookingStatus::Confirmed]);

    it('cancels pending bookings, anonymises snapshots and removes proof files', function () {
        $pending = customerDeleteBooking($this->customer, $this->branch, BookingStatus::PendingVerification);
        $pendingProof = customerDeleteProof($pending, 1, PaymentStatus::Pending);
        $completed = customerDeleteBooking($this->customer, $this->branch, BookingStatus::Completed, '2026-11-20T02:00:00Z');
        $oldProof = customerDeleteProof($completed, 1, PaymentStatus::Verified);
        $paths = [$pendingProof->proof_path, $oldProof->proof_path];

        $this->super->json('DELETE', "/api/v1/admin/customers/{$this->customer->id}")
            ->assertOk()
            ->assertJsonPath('data', null);

        $pending->refresh();
        expect($pending->status)->toBe(BookingStatus::Cancelled)
            ->and($pending->status_reason)->toBe('Akun pelanggan dihapus.');
        $history = BookingStatusHistory::query()->where('booking_id', $pending->id)->latest('id')->first();
        expect($history->to_status)->toBe(BookingStatus::Cancelled)
            ->and($history->actor_id)->toBe($this->superAdmin->id);
        expect($pendingProof->refresh()->status)->toBe(PaymentStatus::Rejected)
            ->and($pendingProof->reject_reason)->toBe('Akun pelanggan dihapus.');

        $customer = Customer::query()->withTrashed()->findOrFail($this->customer->id);
        expect($customer->trashed())->toBeTrue()
            ->and($customer->name)->toBe('Pelanggan dihapus')
            ->and($customer->email)->toBe("deleted-{$customer->id}@invalid")
            ->and($customer->phone)->toBe('-')
            ->and($customer->address)->toBeNull()
            ->and($customer->license_number)->toBeNull()
            ->and($customer->getAttribute('remember_token'))->toBeNull();

        foreach ([$pending, $completed] as $booking) {
            $booking->refresh();
            expect($booking->renter_name)->toBe('Pelanggan dihapus')
                ->and($booking->renter_phone)->toBe('-')
                ->and($booking->renter_license_number)->toBe('')
                ->and($booking->notes)->toBeNull();
        }
        expect(Payment::query()->pluck('proof_path')->unique()->all())->toBe(['deleted']);
        foreach ($paths as $path) {
            Storage::disk('local')->assertMissing($path);
        }

        $log = AuditLog::query()->where('action', 'admin.customer.deleted')->sole();
        expect($log->meta)->toBe(['cancelled_bookings' => 1])
            ->and(json_encode([$log->changes, $log->meta]))->not->toContain('budi');

        $this->super->get("/api/v1/admin/customers/{$this->customer->id}")->assertNotFound();
        $this->super->get("/api/v1/admin/bookings/{$completed->id}")->assertOk()->assertJsonPath('data.renter.name', 'Pelanggan dihapus');
    });

    it('frees the email for a new account and refuses the old credentials', function () {
        $this->super->json('DELETE', "/api/v1/admin/customers/{$this->customer->id}")->assertOk();

        (new Browser($this))->post('/api/v1/auth/login', ['email' => 'budi@example.test', 'password' => 'rahasia123'])
            ->assertUnauthorized()
            ->assertJsonPath('errors.0.code', 'unauthenticated');

        (new Browser($this))->post('/api/v1/auth/register', [
            'name' => 'Budi Baru', 'email' => 'budi@example.test', 'phone' => '081299998888',
            'password' => 'rahasia456', 'password_confirmation' => 'rahasia456',
        ])->assertCreated();
    });
});

describe('customers:anonymize command', function () {
    it('anonymises and is idempotent', function () {
        $booking = customerDeleteBooking($this->customer, $this->branch, BookingStatus::Completed, '2026-11-20T02:00:00Z');
        $proof = customerDeleteProof($booking, 1, PaymentStatus::Verified);

        $this->artisan('customers:anonymize', ['id' => $this->customer->id])
            ->expectsOutputToContain("Pelanggan #{$this->customer->id} dihapus dan dianonimkan.")
            ->doesntExpectOutputToContain('budi')
            ->assertExitCode(0);

        $customer = Customer::query()->withTrashed()->findOrFail($this->customer->id);
        $password = $customer->getAttribute('password');
        expect($customer->trashed())->toBeTrue()
            ->and($customer->name)->toBe('Pelanggan dihapus')
            ->and($booking->refresh()->renter_name)->toBe('Pelanggan dihapus');
        Storage::disk('local')->assertMissing($proof->proof_path);
        $log = AuditLog::query()->where('action', 'system.customer.anonymized')->sole();
        expect($log->actor_type->value)->toBe('system')->and($log->actor_id)->toBeNull();

        $this->artisan('customers:anonymize', ['id' => $this->customer->id])
            ->expectsOutputToContain('sudah dianonimkan')
            ->assertExitCode(0);
        expect(Customer::query()->withTrashed()->findOrFail($this->customer->id)->getAttribute('password'))->toBe($password)
            ->and(AuditLog::query()->where('action', 'system.customer.anonymized')->count())->toBe(1);
    });

    it('anonymises a customer already deleted without anonymisation', function () {
        $this->customer->delete();

        $this->artisan('customers:anonymize', ['id' => $this->customer->id])->assertExitCode(0);

        expect(Customer::query()->withTrashed()->findOrFail($this->customer->id)->name)->toBe('Pelanggan dihapus');
    });

    it('refuses active or pending bookings and unknown ids', function () {
        customerDeleteBooking($this->customer, $this->branch, BookingStatus::Confirmed);

        $this->artisan('customers:anonymize', ['id' => $this->customer->id])
            ->expectsOutputToContain('pemesanan terkonfirmasi atau berjalan')
            ->assertExitCode(1);
        customerDeleteAssertUntouched($this->customer);

        $other = Customer::factory()->create();
        customerDeleteBooking($other, $this->branch, BookingStatus::PendingPayment, '2026-12-10T02:00:00Z');
        $this->artisan('customers:anonymize', ['id' => $other->id])
            ->expectsOutputToContain('menunggu pembayaran atau verifikasi')
            ->assertExitCode(1);
        expect($other->refresh()->trashed())->toBeFalse();

        $this->artisan('customers:anonymize', ['id' => 999999])->assertExitCode(1);
        $this->artisan('customers:anonymize', ['id' => 'abc'])->assertExitCode(1);
    });
});
