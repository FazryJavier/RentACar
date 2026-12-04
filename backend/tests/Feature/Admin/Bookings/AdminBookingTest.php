<?php

use App\Enums\BookingStatus;
use App\Enums\PaymentStatus;
use App\Models\Booking;
use App\Models\BookingStatusHistory;
use App\Models\Branch;
use App\Models\Car;
use App\Models\CarInspection;
use App\Models\Customer;
use App\Models\Payment;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\Support\AdminBrowsers;
use Tests\Support\Browser;

uses(RefreshDatabase::class);

beforeEach(function () {
    // 1 Dec 2026 08:00 WIB.
    $this->travelTo(CarbonImmutable::parse('2026-12-01T01:00:00Z'));
    Storage::fake('local');
    $this->branch = Branch::factory()->create(['name' => 'Jakarta']);
    $this->otherBranch = Branch::factory()->create(['name' => 'Bandung']);
    $this->staff = AdminBrowsers::staff($this, $this->staffAdmin, $this->branch);
});

/** A booking on a new car of `$branch`, picking up at `$pickupUtc` for 2 days. */
function adminTestBooking(Branch $branch, BookingStatus $status, string $pickupUtc = '2026-12-03T02:00:00Z', array $extra = []): Booking
{
    $car = Car::factory()->create(['branch_id' => $branch->id, 'odometer_km' => 10_000]);

    return Booking::factory()
        ->forCar($car, CarbonImmutable::parse($pickupUtc), 2)
        ->status($status)
        ->create([
            'payment_deadline' => $status === BookingStatus::PendingPayment ? now()->addHours(2) : null,
            ...$extra,
        ]);
}

function adminTestProof(Booking $booking, int $attempt = 1, string $mime = 'image/png'): Payment
{
    $path = "payments/{$booking->code}/proof-{$attempt}.".($mime === 'application/pdf' ? 'pdf' : 'png');
    Storage::disk('local')->put($path, $mime === 'application/pdf' ? "%PDF-1.4\n%%EOF\n" : 'png-bytes');

    return Payment::factory()->create([
        'booking_id' => $booking->id, 'attempt_no' => $attempt, 'proof_path' => $path, 'proof_mime' => $mime,
    ]);
}

describe('list', function () {
    it('lists only the staff branch with flags, filters and search', function () {
        $mine = adminTestBooking($this->branch, BookingStatus::PendingVerification, extra: ['renter_name' => 'Budi Wiradharmaputra']);
        adminTestProof($mine);
        $noShow = adminTestBooking($this->branch, BookingStatus::Confirmed, '2026-11-29T01:00:00Z');
        $overdue = adminTestBooking($this->branch, BookingStatus::Ongoing, '2026-11-28T01:00:00Z');
        adminTestBooking($this->otherBranch, BookingStatus::Confirmed);

        $all = $this->staff->get("/api/v1/admin/bookings?filter[branch_id]={$this->otherBranch->id}")->assertOk();
        expect($all->json('meta.total'))->toBe(3);

        $flags = collect($all->json('data'))->keyBy('code');
        expect($flags[$mine->code]['flags'])->toBe(['no_show' => false, 'overdue' => false, 'proof_pending' => true])
            ->and($flags[$noShow->code]['flags']['no_show'])->toBeTrue()
            ->and($flags[$overdue->code]['flags']['overdue'])->toBeTrue()
            ->and($flags[$mine->code])->toHaveKeys(['car', 'customer', 'branch', 'total_amount']);

        expect($this->staff->get('/api/v1/admin/bookings?filter[flag]=needs_action')->json('meta.total'))->toBe(3)
            ->and($this->staff->get('/api/v1/admin/bookings?filter[flag]=no_show')->json('data.*.code'))->toBe([$noShow->code])
            ->and($this->staff->get('/api/v1/admin/bookings?filter[status]=ongoing')->json('data.*.code'))->toBe([$overdue->code])
            ->and($this->staff->get('/api/v1/admin/bookings?q=wiradharma')->json('data.*.code'))->toBe([$mine->code])
            ->and($this->staff->get('/api/v1/admin/bookings?filter[pickup_from]=2026-12-03&filter[pickup_to]=2026-12-03')->json('data.*.code'))->toBe([$mine->code]);
    });

    it('lets a super admin see and filter every branch', function () {
        adminTestBooking($this->branch, BookingStatus::Confirmed);
        $other = adminTestBooking($this->otherBranch, BookingStatus::Confirmed);
        $super = AdminBrowsers::superAdmin($this);

        expect($super->get('/api/v1/admin/bookings')->json('meta.total'))->toBe(2)
            ->and($super->get("/api/v1/admin/bookings?filter[branch_id]={$this->otherBranch->id}")->json('data.*.code'))->toBe([$other->code]);
    });

    it('rejects unknown filters values', function () {
        $this->staff->get('/api/v1/admin/bookings?filter[flag]=semua')->assertUnprocessable();
        $this->staff->get('/api/v1/admin/bookings?filter[status]=hilang')->assertUnprocessable();
        $this->staff->get('/api/v1/admin/bookings?filter[pickup_from]=01-12-2026')->assertUnprocessable();
    });
});

describe('detail and license', function () {
    it('masks the license, names actors and lists allowed actions', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::PendingVerification, extra: ['renter_license_number' => '123456789012']);
        adminTestProof($booking);
        BookingStatusHistory::query()->create(['booking_id' => $booking->id, 'from_status' => null, 'to_status' => BookingStatus::PendingPayment, 'actor_type' => 'customer', 'actor_id' => $booking->customer_id]);

        $data = $this->staff->get("/api/v1/admin/bookings/{$booking->id}")->assertOk()->json('data');

        expect($data['renter']['license_number_masked'])->toBe('••••••••9012')
            ->and(json_encode($data))->not->toContain('123456789012')->not->toContain('proof_path')
            ->and($data['allowed_actions'])->toBe(['verify_payment', 'reject_payment', 'cancel', 'reject'])
            ->and($data['timeline'][0]['actor_name'])->toBe($booking->customer->name)
            ->and($data['car']['plate_number'])->toBe($booking->car->plate_number);
    });

    it('reveals the license number and audits it', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::Confirmed, extra: ['renter_license_number' => '123456789012']);

        $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/reveal-license")
            ->assertOk()
            ->assertJsonPath('data.license_number', '123456789012');

        expect(DB::table('audit_logs')->where('action', 'admin.booking.license_revealed')->where('actor_id', $this->staffAdmin->id)->exists())->toBeTrue();
    });

    it('hides other branches on every endpoint', function () {
        $booking = adminTestBooking($this->otherBranch, BookingStatus::PendingVerification);
        $payment = adminTestProof($booking);

        $this->staff->get("/api/v1/admin/bookings/{$booking->id}")->assertNotFound();
        foreach (['reveal-license', 'start', 'complete', 'cancel', 'reject'] as $action) {
            $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/{$action}", ['reason' => 'Alasan uji', 'odometer_start' => 1, 'odometer_end' => 2, 'condition_notes' => 'ok'])->assertNotFound();
        }
        $this->staff->json('POST', "/api/v1/admin/payments/{$payment->id}/verify")->assertNotFound();
        $this->staff->json('POST', "/api/v1/admin/payments/{$payment->id}/reject", ['reason' => 'Alasan uji'])->assertNotFound();
        $this->staff->get("/api/v1/admin/payments/{$payment->id}/proof")->assertNotFound();
        expect($this->staff->get('/api/v1/admin/payments')->json('meta.total'))->toBe(0);
    });

    it('requires an admin session', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::Confirmed);
        (new Browser($this))->get("/api/v1/admin/bookings/{$booking->id}")->assertUnauthorized();
    });
});

describe('payments', function () {
    it('queues pending proofs of bookings waiting for verification, oldest first', function () {
        $first = adminTestBooking($this->branch, BookingStatus::PendingVerification);
        $older = adminTestProof($first);
        $this->travel(5)->minutes();
        $second = adminTestBooking($this->branch, BookingStatus::PendingVerification, '2026-12-10T02:00:00Z');
        $newer = adminTestProof($second);
        $cancelled = adminTestBooking($this->branch, BookingStatus::Cancelled, '2026-12-20T02:00:00Z');
        adminTestProof($cancelled);

        $queue = $this->staff->get('/api/v1/admin/payments')->assertOk();
        expect($queue->json('data.*.id'))->toBe([$older->id, $newer->id])
            ->and($queue->json('meta.total'))->toBe(2)
            ->and($queue->json('data.0.booking.code'))->toBe($first->code)
            ->and($queue->json('data.0'))->not->toHaveKey('proof_path');
    });

    it('verifies a proof and confirms the booking; a second verify is already processed', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::PendingVerification);
        $payment = adminTestProof($booking);

        $this->staff->json('POST', "/api/v1/admin/payments/{$payment->id}/verify")
            ->assertOk()
            ->assertJsonPath('data.payment.status', 'verified')
            ->assertJsonPath('data.payment.reviewed_by.name', $this->staffAdmin->name)
            ->assertJsonPath('data.booking.status', 'confirmed');

        $other = AdminBrowsers::superAdmin($this);
        $other->json('POST', "/api/v1/admin/payments/{$payment->id}/verify")
            ->assertStatus(409)
            ->assertJsonPath('errors.0.code', 'already_processed');
        expect(DB::table('audit_logs')->where('action', 'admin.payment.verified')->count())->toBe(1);
    });

    it('rejects a proof back to pending payment with a new deadline', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::PendingVerification);
        $payment = adminTestProof($booking);

        $this->staff->json('POST', "/api/v1/admin/payments/{$payment->id}/reject", ['reason' => 'Nominal tidak sesuai'])
            ->assertOk()
            ->assertJsonPath('data.booking.status', 'pending_payment')
            ->assertJsonPath('data.booking.payment_attempts', 1)
            ->assertJsonPath('data.booking.payment_deadline', '2026-12-01T03:00:00Z');

        expect($payment->fresh()->status)->toBe(PaymentStatus::Rejected)
            ->and($payment->fresh()->reject_reason)->toBe('Nominal tidak sesuai');
    });

    it('rejects the booking on the third rejected proof', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::PendingVerification, extra: ['payment_attempts' => 2]);
        $payment = adminTestProof($booking, 3);

        $this->staff->json('POST', "/api/v1/admin/payments/{$payment->id}/reject", ['reason' => 'Masih tidak sesuai'])
            ->assertOk()
            ->assertJsonPath('data.booking.status', 'rejected')
            ->assertJsonPath('data.booking.payment_attempts', 3);

        $history = BookingStatusHistory::query()->where('booking_id', $booking->id)->latest('id')->first();
        expect($history->actor_type->value)->toBe('system')->and($history->reason)->toBe('Bukti pembayaran ditolak 3 kali.');
    });

    it('requires a reason to reject a proof', function () {
        $payment = adminTestProof(adminTestBooking($this->branch, BookingStatus::PendingVerification));

        $this->staff->json('POST', "/api/v1/admin/payments/{$payment->id}/reject", ['reason' => 'x'])
            ->assertUnprocessable()
            ->assertJsonPath('errors.0.field', 'reason');
    });

    it('previews images inline and downloads PDFs, sandboxed', function () {
        $image = adminTestProof(adminTestBooking($this->branch, BookingStatus::PendingVerification));
        $pdf = adminTestProof(adminTestBooking($this->branch, BookingStatus::PendingVerification, '2026-12-10T02:00:00Z'), 1, 'application/pdf');

        $response = $this->staff->get("/api/v1/admin/payments/{$image->id}/proof")->assertOk();
        expect($response->headers->get('Content-Disposition'))->toStartWith('inline')
            ->and($response->headers->get('Content-Type'))->toBe('image/png')
            ->and($response->headers->get('X-Content-Type-Options'))->toBe('nosniff')
            ->and($response->headers->get('Content-Security-Policy'))->toContain('sandbox')
            ->and($response->headers->get('Cache-Control'))->toContain('no-store');

        expect($this->staff->get("/api/v1/admin/payments/{$pdf->id}/proof")->headers->get('Content-Disposition'))->toStartWith('attachment');
    });
});

describe('rental lifecycle', function () {
    it('starts a confirmed booking from one hour before pick-up', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::Confirmed, '2026-12-01T01:30:00Z');

        $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/start", ['odometer_start' => 12000])
            ->assertOk()
            ->assertJsonPath('data.status', 'ongoing')
            ->assertJsonPath('data.odometer_start', 12000)
            ->assertJsonPath('data.actual_pickup_at', '2026-12-01T01:00:00Z')
            ->assertJsonPath('data.allowed_actions', ['complete']);
    });

    it('refuses to start too early', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::Confirmed, '2026-12-01T03:00:00Z');

        $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/start", ['odometer_start' => 12000])
            ->assertStatus(409)
            ->assertJsonPath('errors.0.code', 'too_early');
        expect($booking->fresh()->status)->toBe(BookingStatus::Confirmed);
    });

    it('completes a rental: inspection, odometer and completed count', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::Ongoing, '2026-11-29T01:00:00Z', ['odometer_start' => 12000]);
        $count = $booking->car->completed_bookings_count;

        $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/complete", ['odometer_end' => 12500, 'condition_notes' => 'Baret kecil di bumper'])
            ->assertOk()
            ->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.odometer_end', 12500)
            ->assertJsonPath('data.return_condition_notes', 'Baret kecil di bumper');

        $car = $booking->car->fresh();
        expect($car->odometer_km)->toBe(12500)
            ->and($car->completed_bookings_count)->toBe($count + 1)
            ->and(CarInspection::query()->where('car_id', $car->id)->sole()->odometer_km)->toBe(12500);
    });

    it('rejects an end odometer below the start', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::Ongoing, '2026-11-29T01:00:00Z', ['odometer_start' => 12000]);

        $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/complete", ['odometer_end' => 11000, 'condition_notes' => 'ok'])
            ->assertUnprocessable()
            ->assertJsonPath('errors.0.field', 'odometer_end')
            ->assertJsonPath('errors.0.message', 'Kilometer akhir tidak boleh lebih kecil dari kilometer awal');
        expect($booking->fresh()->status)->toBe(BookingStatus::Ongoing);
    });

    it('validates the start and complete inputs', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::Confirmed, '2026-12-01T01:30:00Z');

        $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/start", [])->assertUnprocessable()->assertJsonPath('errors.0.field', 'odometer_start');
        $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/complete", ['odometer_end' => 1])->assertUnprocessable();
    });
});

describe('cancel and reject', function () {
    it('cancels a confirmed booking with a reason and frees the schedule', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::Confirmed);

        $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/cancel", ['reason' => 'Pelanggan tidak datang'])
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.status_reason', 'Pelanggan tidak datang');

        Booking::factory()->forCar($booking->car, CarbonImmutable::parse('2026-12-03T02:00:00Z'), 2)->status(BookingStatus::Confirmed)->create();
        expect(DB::table('audit_logs')->where('action', 'admin.booking.cancelled')->exists())->toBeTrue();
    });

    it('rejects a booking and its pending proof', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::PendingVerification);
        $payment = adminTestProof($booking);

        $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/reject", ['reason' => 'Data penyewa tidak cocok'])
            ->assertOk()
            ->assertJsonPath('data.status', 'rejected')
            ->assertJsonPath('data.allowed_actions', []);

        expect($payment->fresh()->status)->toBe(PaymentStatus::Rejected)
            ->and($payment->fresh()->reject_reason)->toBe('Data penyewa tidak cocok')
            ->and($payment->fresh()->reviewed_by_admin_id)->toBe($this->staffAdmin->id);
    });

    it('requires a reason and refuses final bookings', function () {
        $booking = adminTestBooking($this->branch, BookingStatus::Completed);

        $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/cancel", ['reason' => 'x'])
            ->assertUnprocessable()
            ->assertJsonPath('errors.0.message', 'Alasan wajib diisi (5–300 karakter)');
        $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/cancel", ['reason' => 'Alasan cukup'])
            ->assertStatus(409)
            ->assertJsonPath('errors.0.code', 'invalid_status_transition');
        $this->staff->json('POST', "/api/v1/admin/bookings/{$booking->id}/reject", ['reason' => 'Alasan cukup'])->assertStatus(409);
    });

    it('does not let a customer see admin fields', function () {
        $customer = Customer::factory()->create(['email' => 'budi@example.test', 'password' => 'rahasia123']);
        $booking = adminTestBooking($this->branch, BookingStatus::Confirmed, extra: ['customer_id' => $customer->id]);
        $browser = new Browser($this);
        $browser->post('/api/v1/auth/login', ['email' => 'budi@example.test', 'password' => 'rahasia123'])->assertOk();

        $browser->get("/api/v1/admin/bookings/{$booking->id}")->assertUnauthorized();
        $data = $browser->get("/api/v1/me/bookings/{$booking->code}")->json('data');
        expect($data)->not->toHaveKey('allowed_actions')->not->toHaveKey('flags')
            ->and(json_encode($data))->not->toContain($booking->car->plate_number);
    });
});
