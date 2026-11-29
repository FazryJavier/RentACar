<?php

namespace App\Domain\Booking;

use App\Domain\Media\PaymentProofValidator;
use App\Domain\Media\ProofImageProcessor;
use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Enums\PaymentStatus;
use App\Models\Booking;
use App\Models\BookingStatusHistory;
use App\Models\Customer;
use App\Models\Payment;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

/**
 * The owner sends a (simulated) transfer proof: the file is checked by content, images are
 * re-encoded (the raw upload is never stored), and the booking moves to `pending_verification`.
 * A booking past its deadline is expired first and the upload is refused.
 */
final class SubmitPaymentProof
{
    /** Private disk (storage/app/private): proofs never get a public URL. */
    public const DISK = 'local';

    public const MAX_ATTEMPTS = 3;

    private const EXTENSIONS = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'application/pdf' => 'pdf'];

    private const UNIQUE_VIOLATION = '23505';

    public function __construct(
        private readonly PaymentProofValidator $validator,
        private readonly ProofImageProcessor $images,
        private readonly ExpireOverdueBookings $expiry,
    ) {}

    public function handle(Customer $customer, string $code, string $bytes): Payment
    {
        $mime = $this->validator->validate($bytes);
        $stored = $mime === 'application/pdf' ? $bytes : $this->images->process($bytes, $mime);
        $path = null;

        try {
            $result = DB::transaction(function () use ($customer, $code, $mime, $stored, &$path): Payment|string {
                $booking = Booking::query()
                    ->where('customer_id', $customer->id)
                    ->where('code', $code)
                    ->lockForUpdate()
                    ->firstOrFail();

                // Keep the expiry even though the upload is refused: report it after commit.
                if ($this->expiry->one($booking)) {
                    return PaymentError::DEADLINE_PASSED;
                }
                if ($booking->status !== BookingStatus::PendingPayment) {
                    return PaymentError::INVALID_STATUS;
                }

                $attempt = (int) Payment::query()->where('booking_id', $booking->id)->max('attempt_no') + 1;
                $path = 'payments/'.$booking->code.'/'.Str::uuid()->toString().'.'.self::EXTENSIONS[$mime];
                Storage::disk(self::DISK)->put($path, $stored);

                $payment = Payment::query()->create([
                    'booking_id' => $booking->id,
                    'attempt_no' => $attempt,
                    'amount' => $booking->total_amount,
                    'proof_path' => $path,
                    'proof_mime' => $mime,
                    'proof_size' => strlen($stored),
                    'status' => PaymentStatus::Pending,
                ]);

                $booking->forceFill([
                    'status' => BookingStatus::PendingVerification,
                    'payment_deadline' => null,
                    'version' => $booking->version + 1,
                ])->save();

                BookingStatusHistory::query()->create([
                    'booking_id' => $booking->id,
                    'from_status' => BookingStatus::PendingPayment,
                    'to_status' => BookingStatus::PendingVerification,
                    'actor_type' => ActorType::Customer,
                    'actor_id' => $customer->id,
                ]);

                return $payment->setRelation('booking', $booking);
            });
        } catch (Throwable $e) {
            if ($path !== null) {
                Storage::disk(self::DISK)->delete($path);
            }
            if ($e instanceof QueryException && $e->getCode() === self::UNIQUE_VIOLATION) {
                throw PaymentError::alreadyPending();
            }
            throw $e;
        }

        return match ($result) {
            PaymentError::DEADLINE_PASSED => throw PaymentError::deadlinePassed(),
            PaymentError::INVALID_STATUS => throw PaymentError::invalidStatus(),
            default => $result,
        };
    }
}
