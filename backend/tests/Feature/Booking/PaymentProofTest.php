<?php

use App\Domain\Booking\SubmitPaymentProof;
use App\Enums\BookingStatus;
use App\Enums\PaymentStatus;
use App\Models\Booking;
use App\Models\BookingStatusHistory;
use App\Models\Branch;
use App\Models\Car;
use App\Models\Customer;
use App\Models\Payment;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\Support\Browser;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-01T01:00:00Z'));
    Storage::fake('local');
    $this->customer = Customer::factory()->create(['email' => 'budi@example.test', 'password' => 'rahasia123']);
    $this->browser = new Browser($this);
    $this->browser->post('/api/v1/auth/login', ['email' => 'budi@example.test', 'password' => 'rahasia123'])->assertOk();
    $this->booking = proofTestBooking($this->customer);
});

function proofTestBooking(Customer $customer, array $extra = []): Booking
{
    $car = Car::factory()->create(['branch_id' => Branch::factory()->create()->id]);

    return Booking::factory()
        ->forCar($car, CarbonImmutable::parse('2026-12-05T02:00:00Z'), 2)
        ->status(BookingStatus::PendingPayment)
        ->create(['customer_id' => $customer->id, 'payment_deadline' => now()->addHours(2), ...$extra]);
}

/** A real JPEG of the given size, optionally with an EXIF APP1 segment naming a camera. */
function proofJpeg(int $width = 40, int $height = 30, bool $exif = false): string
{
    $image = imagecreatetruecolor($width, $height);
    imagefill($image, 0, 0, imagecolorallocate($image, 30, 90, 160));
    ob_start();
    imagejpeg($image, null, 90);
    $bytes = (string) ob_get_clean();
    if (! $exif) {
        return $bytes;
    }
    $payload = "Exif\0\0".'MM'."\0*\0\0\0\x08".'TestCam GPS 6.2 106.8';
    $segment = "\xFF\xE1".pack('n', strlen($payload) + 2).$payload;

    return substr($bytes, 0, 2).$segment.substr($bytes, 2);
}

function proofPng(): string
{
    $image = imagecreatetruecolor(20, 20);
    ob_start();
    imagepng($image);

    return (string) ob_get_clean();
}

function proofGif(): string
{
    $image = imagecreatetruecolor(10, 10);
    ob_start();
    imagegif($image);

    return (string) ob_get_clean();
}

function proofPdf(string $extra = ''): string
{
    return "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R {$extra}>> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n";
}

function sendProof(string $bytes, string $name = 'bukti.jpg', ?Booking $booking = null, ?Browser $browser = null): TestResponse
{
    $code = ($booking ?? test()->booking)->code;

    return ($browser ?? test()->browser)->upload(
        "/api/v1/me/bookings/{$code}/payments",
        ['proof' => UploadedFile::fake()->createWithContent($name, $bytes)],
    );
}

describe('upload', function () {
    it('accepts a JPEG, stores it privately and moves the booking to pending verification', function () {
        sendProof(proofJpeg())
            ->assertCreated()
            ->assertJsonPath('message', 'Bukti pembayaran berhasil dikirim.')
            ->assertJsonPath('data.attempt_no', 1)
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.booking', ['code' => $this->booking->code, 'status' => 'pending_verification']);

        $payment = Payment::query()->sole();
        $booking = $this->booking->fresh();
        expect($payment->status)->toBe(PaymentStatus::Pending)
            ->and($payment->amount)->toBe($booking->total_amount)
            ->and($payment->proof_mime)->toBe('image/jpeg')
            ->and($payment->proof_path)->toStartWith("payments/{$booking->code}/")->not->toContain('bukti')
            ->and($booking->status)->toBe(BookingStatus::PendingVerification)
            ->and($booking->payment_deadline)->toBeNull()
            ->and(BookingStatusHistory::query()->where('booking_id', $booking->id)->latest('id')->first()->to_status)
            ->toBe(BookingStatus::PendingVerification);
        Storage::disk('local')->assertExists($payment->proof_path);
    });

    it('accepts a PNG and a plain PDF, storing the PDF unchanged', function () {
        sendProof(proofPng(), 'bukti.png')->assertCreated();
        expect(Payment::query()->sole()->proof_mime)->toBe('image/png');

        $other = proofTestBooking($this->customer);
        $pdf = proofPdf();
        sendProof($pdf, 'bukti.pdf', $other)->assertCreated();
        $stored = Payment::query()->where('booking_id', $other->id)->sole();
        expect($stored->proof_mime)->toBe('application/pdf')
            ->and(Storage::disk('local')->get($stored->proof_path))->toBe($pdf);
    });

    it('re-encodes images: metadata removed and scaled down to 2000 px', function () {
        $original = proofJpeg(3000, 1500, exif: true);
        expect($original)->toContain('TestCam');

        sendProof($original)->assertCreated();

        $stored = Storage::disk('local')->get(Payment::query()->sole()->proof_path);
        $size = getimagesizefromstring($stored);
        expect($stored)->not->toContain('TestCam')->not->toContain('Exif')
            ->and([$size[0], $size[1]])->toBe([2000, 1000]);
    });

    it('rejects a wrong type detected from the content, whatever the name', function () {
        sendProof(proofGif(), 'bukti.jpg')->assertStatus(415)
            ->assertJsonPath('errors.0.code', 'invalid_file_type')
            ->assertJsonPath('errors.0.field', 'proof');
        sendProof('hello world', 'bukti.pdf')->assertStatus(415);

        expect(Payment::query()->count())->toBe(0)
            ->and($this->booking->fresh()->status)->toBe(BookingStatus::PendingPayment);
    });

    it('rejects files larger than 2 MB', function () {
        $big = proofPdf().'%'.str_repeat('a', 2_200_000)."\n";

        sendProof($big, 'bukti.pdf')->assertUnprocessable()
            ->assertJsonPath('errors.0.code', 'file_too_large')
            ->assertJsonPath('errors.0.message', 'Ukuran file maksimal 2 MB');
    });

    it('rejects polyglots and PDFs with active content', function (string $bytes, string $name) {
        sendProof($bytes, $name)->assertStatus(415)->assertJsonPath('errors.0.code', 'invalid_file_type');

        expect($this->booking->fresh()->status)->toBe(BookingStatus::PendingPayment);
        Storage::disk('local')->assertDirectoryEmpty('payments');
    })->with([
        'JPEG with an appended PDF' => fn () => [proofJpeg().proofPdf(), 'bukti.jpg'],
        'JPEG with HTML' => fn () => [proofJpeg().'<script>alert(1)</script>', 'bukti.jpg'],
        'PNG with PHP' => fn () => [proofPng().'<?php echo 1; ?>', 'bukti.png'],
        'PDF with JavaScript' => fn () => [proofPdf('/OpenAction << /S /JavaScript /JS (app.alert(1)) >>'), 'bukti.pdf'],
        'PDF with Launch' => fn () => [proofPdf('/AA << /O << /S /Launch /F (calc.exe) >> >>'), 'bukti.pdf'],
        'Broken image' => fn () => ["\xFF\xD8\xFF".str_repeat('x', 200), 'bukti.jpg'],
    ]);

    it('requires a file', function () {
        $this->browser->upload("/api/v1/me/bookings/{$this->booking->code}/payments", [])
            ->assertUnprocessable()
            ->assertJsonPath('errors.0.field', 'proof');
    });

    it('expires the booking and refuses a proof after the deadline', function () {
        // Deadline in 10 minutes, then 11 minutes pass (the session is still valid).
        $this->booking->forceFill(['payment_deadline' => now()->addMinutes(10)])->save();
        $this->travel(11)->minutes();

        sendProof(proofJpeg())->assertStatus(409)->assertJsonPath('errors.0.code', 'payment_deadline_passed');

        expect($this->booking->fresh()->status)->toBe(BookingStatus::Expired)
            ->and(Payment::query()->count())->toBe(0);
    });

    it('refuses a second proof while one is waiting', function () {
        sendProof(proofJpeg())->assertCreated();

        sendProof(proofJpeg())->assertStatus(409)->assertJsonPath('errors.0.code', 'invalid_status_transition');
        expect(Payment::query()->where('status', PaymentStatus::Pending)->count())->toBe(1);
    });

    it('turns the one-pending-proof index into payment_already_pending', function () {
        // A pending proof exists although the booking is still pending_payment (a concurrent
        // upload that committed first): the partial unique index rejects the second one.
        Payment::factory()->create(['booking_id' => $this->booking->id, 'attempt_no' => 1]);

        sendProof(proofJpeg())->assertStatus(409)->assertJsonPath('errors.0.code', 'payment_already_pending');
        expect($this->booking->fresh()->status)->toBe(BookingStatus::PendingPayment)
            ->and(Storage::disk('local')->allFiles('payments'))->toBe([]);
    });

    it('numbers attempts after earlier rejected proofs', function () {
        Payment::factory()->rejected()->create(['booking_id' => $this->booking->id, 'attempt_no' => 1]);

        sendProof(proofJpeg())->assertCreated()->assertJsonPath('data.attempt_no', 2);
    });

    it('hides other customers\' bookings and requires a session', function () {
        Customer::factory()->create(['email' => 'ani@example.test', 'password' => 'rahasia123']);
        $other = new Browser($this);
        $other->post('/api/v1/auth/login', ['email' => 'ani@example.test', 'password' => 'rahasia123'])->assertOk();

        sendProof(proofJpeg(), browser: $other)->assertNotFound();
        sendProof(proofJpeg(), browser: new Browser($this))->assertUnauthorized();
        expect($this->booking->fresh()->status)->toBe(BookingStatus::PendingPayment);
    });

    it('rate limits uploads to 10 per hour', function () {
        foreach (range(1, 10) as $i) {
            sendProof('x', 'bukti.jpg')->assertStatus(415);
        }

        sendProof(proofJpeg())->assertStatus(429);
    });
});

describe('download', function () {
    it('lets the owner download the proof as an attachment', function () {
        sendProof(proofPng(), 'bukti.png')->assertCreated();

        $response = $this->browser->get("/api/v1/me/bookings/{$this->booking->code}/payments/1/proof")->assertOk();

        expect($response->headers->get('Content-Type'))->toBe('image/png')
            ->and($response->headers->get('Content-Disposition'))->toBe("attachment; filename=bukti-{$this->booking->code}-1.png")
            ->and($response->headers->get('X-Content-Type-Options'))->toBe('nosniff')
            ->and($response->headers->get('Cache-Control'))->toContain('no-store');
    });

    it('returns 404 for other customers and unknown attempts', function () {
        sendProof(proofPng(), 'bukti.png')->assertCreated();
        Customer::factory()->create(['email' => 'ani@example.test', 'password' => 'rahasia123']);
        $other = new Browser($this);
        $other->post('/api/v1/auth/login', ['email' => 'ani@example.test', 'password' => 'rahasia123'])->assertOk();

        $other->get("/api/v1/me/bookings/{$this->booking->code}/payments/1/proof")->assertNotFound();
        $this->browser->get("/api/v1/me/bookings/{$this->booking->code}/payments/2/proof")->assertNotFound();
    });
});

describe('booking resource', function () {
    it('shows rejections and the attempts left', function () {
        Payment::factory()->rejected('Nominal tidak sesuai')->create(['booking_id' => $this->booking->id, 'attempt_no' => 1]);

        $this->browser->get("/api/v1/me/bookings/{$this->booking->code}")
            ->assertOk()
            ->assertJsonPath('data.payments.0.status', 'rejected')
            ->assertJsonPath('data.payments.0.reject_reason', 'Nominal tidak sesuai')
            ->assertJsonPath('data.max_attempts', SubmitPaymentProof::MAX_ATTEMPTS)
            ->assertJsonPath('data.attempts_left', 2);
    });

    it('expires an overdue booking when its owner reads it', function () {
        // Deadline in 10 minutes, then 11 minutes pass (the session is still valid).
        $this->booking->forceFill(['payment_deadline' => now()->addMinutes(10)])->save();
        $this->travel(11)->minutes();

        $this->browser->get("/api/v1/me/bookings/{$this->booking->code}")
            ->assertOk()
            ->assertJsonPath('data.status', 'expired')
            ->assertJsonPath('data.status_reason', 'Batas waktu pembayaran terlewat.')
            ->assertJsonPath('data.payment_instructions', null);
    });
});
