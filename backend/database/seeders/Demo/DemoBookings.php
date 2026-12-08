<?php

namespace Database\Seeders\Demo;

use App\Domain\Booking\BookingSettings;
use App\Domain\Booking\SubmitPaymentProof;
use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Enums\PaymentStatus;
use App\Models\Admin;
use App\Models\Booking;
use App\Models\BookingStatusHistory;
use App\Models\Car;
use App\Models\CarInspection;
use App\Models\Customer;
use App\Models\Payment;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Demo bookings written directly in their final state (the state machine only allows
 * transitions at the current time). Each booking gets the history, payments, proof files and
 * inspection that the real flow would have produced; times are relative to "now".
 */
final class DemoBookings
{
    /**
     * `customer` is an index into the seeded customer list (0 = demo@example.test, last = blocked).
     * `day` is the pickup day relative to today (WIB) at `hour` WIB; `rejected_attempts` adds
     * rejected proofs before the current state.
     *
     * @var list<array{car: string, customer: int, status: BookingStatus, day: int, days: int, hour?: int, rejected_attempts?: int, reason?: string, by?: ActorType}>
     */
    public const PLAN = [
        ['car' => 'jkt-avanza', 'customer' => 1, 'status' => BookingStatus::PendingPayment, 'day' => 5, 'days' => 2],
        ['car' => 'jkt-innova', 'customer' => 2, 'status' => BookingStatus::PendingVerification, 'day' => 3, 'days' => 3],
        ['car' => 'bdg-xpander', 'customer' => 3, 'status' => BookingStatus::PendingVerification, 'day' => 6, 'days' => 2, 'rejected_attempts' => 1],
        ['car' => 'jkt-fortuner', 'customer' => 0, 'status' => BookingStatus::Confirmed, 'day' => 7, 'days' => 3],
        ['car' => 'bdg-brio', 'customer' => 4, 'status' => BookingStatus::Confirmed, 'day' => 2, 'days' => 2],
        ['car' => 'jkt-alphard', 'customer' => 5, 'status' => BookingStatus::Confirmed, 'day' => 10, 'days' => 2, 'hour' => 10],
        ['car' => 'jkt-avanza', 'customer' => 9, 'status' => BookingStatus::Confirmed, 'day' => -2, 'days' => 2],
        ['car' => 'sby-avanza', 'customer' => 6, 'status' => BookingStatus::Ongoing, 'day' => -1, 'days' => 3],
        ['car' => 'bdg-pajero', 'customer' => 7, 'status' => BookingStatus::Ongoing, 'day' => -2, 'days' => 4],
        ['car' => 'bdg-ertiga', 'customer' => 8, 'status' => BookingStatus::Ongoing, 'day' => -4, 'days' => 3],
        ['car' => 'jkt-brio', 'customer' => 0, 'status' => BookingStatus::Completed, 'day' => -30, 'days' => 2],
        ['car' => 'jkt-fortuner', 'customer' => 1, 'status' => BookingStatus::Completed, 'day' => -21, 'days' => 3],
        ['car' => 'jkt-alphard', 'customer' => 3, 'status' => BookingStatus::Completed, 'day' => -15, 'days' => 2],
        ['car' => 'jkt-bmw', 'customer' => 4, 'status' => BookingStatus::Completed, 'day' => -12, 'days' => 1],
        ['car' => 'sby-xenia', 'customer' => 5, 'status' => BookingStatus::Completed, 'day' => -25, 'days' => 4],
        ['car' => 'bdg-hrv', 'customer' => 9, 'status' => BookingStatus::Completed, 'day' => -9, 'days' => 2],
        ['car' => 'bdg-pajero', 'customer' => 2, 'status' => BookingStatus::Completed, 'day' => -18, 'days' => 3],
        ['car' => 'bdg-agya', 'customer' => 6, 'status' => BookingStatus::Completed, 'day' => -40, 'days' => 2],
        ['car' => 'jkt-innova', 'customer' => 8, 'status' => BookingStatus::Completed, 'day' => -22, 'days' => 2],
        ['car' => 'sby-avanza', 'customer' => 10, 'status' => BookingStatus::Completed, 'day' => -35, 'days' => 2],
        ['car' => 'sby-xpander', 'customer' => 0, 'status' => BookingStatus::Cancelled, 'day' => 14, 'days' => 2, 'reason' => 'Rencana perjalanan berubah.', 'by' => ActorType::Customer],
        ['car' => 'jkt-agya', 'customer' => 7, 'status' => BookingStatus::Cancelled, 'day' => 4, 'days' => 1, 'reason' => 'Pelanggan meminta pembatalan lewat telepon.', 'by' => ActorType::Admin],
        ['car' => 'sby-fortuner', 'customer' => 8, 'status' => BookingStatus::Rejected, 'day' => 8, 'days' => 3, 'rejected_attempts' => 1, 'reason' => 'Data SIM tidak dapat diverifikasi.'],
        ['car' => 'sby-brio', 'customer' => 9, 'status' => BookingStatus::Expired, 'day' => 9, 'days' => 2],
        ['car' => 'bdg-xenia', 'customer' => 1, 'status' => BookingStatus::Expired, 'day' => 12, 'days' => 3],
    ];

    private const KM_PER_DAY = 140;

    private const PROOF_REJECT_REASON = 'Nominal transfer tidak sesuai dengan total tagihan.';

    /** @var array<int, list<array{0: CarbonImmutable, 1: CarbonImmutable}>> */
    private array $windows = [];

    public function __construct(
        private readonly BookingSettings $settings,
        private readonly CarbonImmutable $now,
    ) {}

    /**
     * @param  array<string, Car>  $cars
     * @param  list<Customer>  $customers
     * @param  array<int, Admin>  $staffByBranch  keyed by branch id
     */
    public function seed(array $cars, array $customers, array $staffByBranch): void
    {
        $plan = self::PLAN;
        // Oldest first, so odometers grow in time order.
        usort($plan, static fn (array $a, array $b): int => $a['day'] <=> $b['day']);

        foreach ($plan as $item) {
            $car = $cars[$item['car']] ?? throw new RuntimeException("Unknown demo car {$item['car']}.");
            $customer = $customers[$item['customer']] ?? throw new RuntimeException("Unknown demo customer #{$item['customer']}.");
            $staff = $staffByBranch[$car->branch_id];
            $this->create($car->refresh(), $customer, $staff, $item);
        }
    }

    /** @param array{car: string, customer: int, status: BookingStatus, day: int, days: int, hour?: int, rejected_attempts?: int, reason?: string, by?: ActorType} $item */
    private function create(Car $car, Customer $customer, Admin $staff, array $item): void
    {
        $status = $item['status'];
        $pickup = $this->now->setTimezone('Asia/Jakarta')->startOfDay()
            ->addDays($item['day'])->setTime($item['hour'] ?? 9, 0)->utc();
        $return = $pickup->addDays($item['days']);
        $blockedUntil = $return->addMinutes($this->settings->prepBufferMinutes());
        $this->reserve($car, $pickup, $blockedUntil);

        // When the customer booked: a few days before pickup, never in the future.
        $bookedAt = $status === BookingStatus::PendingPayment
            ? $this->now->subMinutes(10)
            : ($status === BookingStatus::Expired ? $this->now->subHours(3) : CarbonImmutable::createFromTimestamp(min($pickup->subDays(4)->getTimestamp(), $this->now->subHours(6)->getTimestamp())));
        $window = $this->settings->paymentWindowMinutes();
        $subtotal = $item['days'] * $car->daily_price;
        $rejected = $item['rejected_attempts'] ?? 0;

        $booking = new Booking([
            'code' => $this->code($pickup),
            'customer_id' => $customer->id,
            'car_id' => $car->id,
            'branch_id' => $car->branch_id,
            'pickup_at' => $pickup,
            'return_at' => $return,
            'blocked_until' => $blockedUntil,
            'status' => $status,
            'payment_deadline' => in_array($status, [BookingStatus::PendingPayment, BookingStatus::Expired], true) ? $bookedAt->addMinutes($window) : null,
            'payment_attempts' => 0,
            'rental_days' => $item['days'],
            'daily_price' => $car->daily_price,
            'deposit' => $car->deposit,
            'rental_subtotal' => $subtotal,
            'total_amount' => $subtotal + $car->deposit,
            'renter_name' => $customer->name,
            'renter_phone' => (string) $customer->phone,
            'renter_license_number' => (string) $customer->license_number,
            'terms_accepted_at' => $bookedAt,
            'status_reason' => $item['reason'] ?? null,
        ]);
        $booking->forceFill(['created_at' => $bookedAt, 'updated_at' => $bookedAt])->save();

        $at = $bookedAt;
        $history = [[null, BookingStatus::PendingPayment, ActorType::Customer, $customer->id, null, $at]];
        $attempt = 0;
        $paid = in_array($status, [BookingStatus::PendingVerification, BookingStatus::Confirmed, BookingStatus::Ongoing, BookingStatus::Completed, BookingStatus::Rejected], true);

        if ($paid || $rejected > 0) {
            for ($i = 0; $i < $rejected; $i++) {
                $at = $at->addMinutes(30);
                $this->payment($booking, ++$attempt, PaymentStatus::Rejected, $staff, $at, $at->addMinutes(40));
                $history[] = [BookingStatus::PendingPayment, BookingStatus::PendingVerification, ActorType::Customer, $customer->id, null, $at];
                $at = $at->addMinutes(40);
                $last = $status === BookingStatus::Rejected && $i === $rejected - 1;
                if (! $last) {
                    $history[] = [BookingStatus::PendingVerification, BookingStatus::PendingPayment, ActorType::Admin, $staff->id, self::PROOF_REJECT_REASON, $at];
                }
            }
        }

        if ($status === BookingStatus::Rejected) {
            $history[] = [BookingStatus::PendingVerification, BookingStatus::Rejected, ActorType::Admin, $staff->id, $item['reason'] ?? null, $at];
        } elseif ($paid) {
            $at = $at->addMinutes(30);
            $pending = $status === BookingStatus::PendingVerification;
            $this->payment($booking, ++$attempt, $pending ? PaymentStatus::Pending : PaymentStatus::Verified, $staff, $at, $pending ? null : $at->addMinutes(45));
            $history[] = [BookingStatus::PendingPayment, BookingStatus::PendingVerification, ActorType::Customer, $customer->id, null, $at];
            if (! $pending) {
                $at = $at->addMinutes(45);
                $history[] = [BookingStatus::PendingVerification, BookingStatus::Confirmed, ActorType::Admin, $staff->id, null, $at];
            }
        }

        $updates = ['payment_attempts' => $attempt];

        if (in_array($status, [BookingStatus::Ongoing, BookingStatus::Completed], true)) {
            $start = (int) $car->odometer_km;
            $updates += ['actual_pickup_at' => $pickup->addMinutes(15), 'odometer_start' => $start];
            $history[] = [BookingStatus::Confirmed, BookingStatus::Ongoing, ActorType::Admin, $staff->id, null, $pickup->addMinutes(15)];

            if ($status === BookingStatus::Completed) {
                $end = $start + $item['days'] * self::KM_PER_DAY + 37;
                $returnedAt = $return->subMinutes(20);
                $notes = 'Kondisi baik, BBM sesuai saat serah terima.';
                $updates += ['actual_return_at' => $returnedAt, 'odometer_end' => $end, 'return_condition_notes' => $notes];
                $history[] = [BookingStatus::Ongoing, BookingStatus::Completed, ActorType::Admin, $staff->id, null, $returnedAt];
                CarInspection::query()->create([
                    'car_id' => $car->id, 'booking_id' => $booking->id, 'admin_id' => $staff->id,
                    'inspected_at' => $returnedAt, 'odometer_km' => $end, 'notes' => $notes,
                ]);
                $car->forceFill([
                    'odometer_km' => $end,
                    'completed_bookings_count' => $car->completed_bookings_count + 1,
                    'last_inspected_at' => $returnedAt,
                ])->save();
            }
        }

        if ($status === BookingStatus::Cancelled) {
            $by = $item['by'] ?? ActorType::Customer;
            $history[] = [BookingStatus::PendingPayment, BookingStatus::Cancelled, $by, $by === ActorType::Admin ? $staff->id : $customer->id, $item['reason'] ?? null, $at->addMinutes(20)];
        }
        if ($status === BookingStatus::Expired) {
            $history[] = [BookingStatus::PendingPayment, BookingStatus::Expired, ActorType::System, null, null, $bookedAt->addMinutes($window)];
        }

        $booking->forceFill($updates)->save();

        foreach ($history as [$from, $to, $actor, $actorId, $reason, $time]) {
            $row = new BookingStatusHistory([
                'booking_id' => $booking->id, 'from_status' => $from, 'to_status' => $to,
                'actor_type' => $actor, 'actor_id' => $actorId, 'reason' => $reason,
            ]);
            $row->forceFill(['created_at' => $time])->save();
        }
    }

    private function payment(Booking $booking, int $attempt, PaymentStatus $status, Admin $staff, CarbonImmutable $submittedAt, ?CarbonImmutable $reviewedAt): void
    {
        $path = 'payments/'.$booking->code.'/'.Str::uuid()->toString().'.png';
        $png = self::proofImage($booking->code, $booking->total_amount);
        Storage::disk(SubmitPaymentProof::DISK)->put($path, $png);

        $payment = new Payment([
            'booking_id' => $booking->id,
            'attempt_no' => $attempt,
            'amount' => $booking->total_amount,
            'proof_path' => $path,
            'proof_mime' => 'image/png',
            'proof_size' => strlen($png),
            'status' => $status,
            'reviewed_by_admin_id' => $status === PaymentStatus::Pending ? null : $staff->id,
            'reviewed_at' => $status === PaymentStatus::Pending ? null : $reviewedAt,
            'reject_reason' => $status === PaymentStatus::Rejected ? self::PROOF_REJECT_REASON : null,
        ]);
        $payment->forceFill(['created_at' => $submittedAt, 'updated_at' => $reviewedAt ?? $submittedAt])->save();
    }

    /** A small PNG that is clearly a sample, not a real transfer receipt. */
    public static function proofImage(string $code, int $amount): string
    {
        $image = imagecreatetruecolor(480, 260);
        if ($image === false) {
            throw new RuntimeException('GD could not create the demo proof image.');
        }
        $background = (int) imagecolorallocate($image, 245, 247, 250);
        $ink = (int) imagecolorallocate($image, 20, 33, 61);
        $accent = (int) imagecolorallocate($image, 37, 99, 235);
        imagefilledrectangle($image, 0, 0, 479, 259, $background);
        imagefilledrectangle($image, 0, 0, 479, 36, $accent);
        imagestring($image, 5, 16, 10, 'BUKTI TRANSFER CONTOH - DATA DEMO', $background);
        imagestring($image, 4, 16, 70, 'Kode pemesanan : '.$code, $ink);
        imagestring($image, 4, 16, 100, 'Nominal        : Rp '.number_format($amount, 0, ',', '.'), $ink);
        imagestring($image, 4, 16, 130, 'Bank tujuan    : Bank Contoh (fiktif)', $ink);
        imagestring($image, 3, 16, 220, 'Bukan bukti pembayaran sungguhan.', $ink);

        ob_start();
        imagepng($image);
        $png = (string) ob_get_clean();
        imagedestroy($image);

        return $png;
    }

    private function code(CarbonImmutable $pickup): string
    {
        return 'RAC-'.$pickup->setTimezone('Asia/Jakarta')->format('ymd').'-'.Str::upper(fake()->unique()->bothify('?#?#'));
    }

    /** Keeps every booking of a car in its own time window (the database constraint checks holding ones). */
    private function reserve(Car $car, CarbonImmutable $pickup, CarbonImmutable $blockedUntil): void
    {
        foreach ($this->windows[$car->id] ?? [] as [$start, $end]) {
            if ($pickup->lessThan($end) && $start->lessThan($blockedUntil)) {
                throw new RuntimeException("Demo bookings overlap on car {$car->plate_number}.");
            }
        }
        $this->windows[$car->id][] = [$pickup, $blockedUntil];
    }
}
