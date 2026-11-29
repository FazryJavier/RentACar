<?php

namespace App\Http\Controllers\Api\V1\Customer;

use App\Domain\Booking\SubmitPaymentProof;
use App\Domain\Customer\CustomerSession;
use App\Http\Controllers\Controller;
use App\Http\Requests\Customer\PaymentProofRequest;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Payment;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/** Transfer proofs of the signed-in customer's own bookings (other customers get 404). */
final class PaymentController extends Controller
{
    private const EXTENSIONS = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'application/pdf' => 'pdf'];

    public function store(PaymentProofRequest $request, string $code, SubmitPaymentProof $submit): JsonResponse
    {
        $file = $request->file('proof');
        assert($file instanceof UploadedFile);

        $payment = $submit->handle($this->customer($request), $code, (string) file_get_contents($file->getRealPath()));
        $booking = $payment->booking;

        return ApiResponse::created([
            'attempt_no' => $payment->attempt_no,
            'status' => $payment->status->value,
            'uploaded_at' => $payment->created_at->toIso8601ZuluString(),
            'booking' => ['code' => $booking->code, 'status' => $booking->status->value],
        ], 'Bukti pembayaran berhasil dikirim.');
    }

    public function proof(Request $request, string $code, int $attempt): StreamedResponse
    {
        $booking = Booking::query()
            ->where('customer_id', $this->customer($request)->id)
            ->where('code', $code)
            ->firstOrFail();
        $payment = Payment::query()
            ->where('booking_id', $booking->id)
            ->where('attempt_no', $attempt)
            ->firstOrFail();

        $disk = Storage::disk(SubmitPaymentProof::DISK);
        if (! $disk->exists($payment->proof_path)) {
            throw new NotFoundHttpException;
        }

        $extension = self::EXTENSIONS[$payment->proof_mime] ?? 'bin';

        return $disk->download($payment->proof_path, "bukti-{$booking->code}-{$attempt}.{$extension}", [
            'Content-Type' => $payment->proof_mime,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'no-store, private',
        ]);
    }

    private function customer(Request $request): Customer
    {
        $customer = $request->user(CustomerSession::GUARD);
        assert($customer instanceof Customer);

        return $customer;
    }
}
