<?php

namespace App\Http\Controllers\Api\V1\Admin\Bookings;

use App\Domain\Booking\Admin\AdminBookingActions;
use App\Domain\Booking\SubmitPaymentProof;
use App\Enums\BookingStatus;
use App\Enums\PaymentStatus;
use App\Http\Controllers\Api\V1\Admin\MasterData\AdminController;
use App\Http\Requests\Admin\Bookings\ReasonRequest;
use App\Http\Resources\Admin\Bookings\AdminBookingPresenter;
use App\Models\Booking;
use App\Models\Payment;
use App\Support\ApiResponse;
use App\Support\Query\CollectionQuery;
use App\Support\Query\QuerySpec;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/** The payment proof verification queue and its actions (branch-scoped for Staf). */
final class PaymentController extends AdminController
{
    private const EXTENSIONS = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'application/pdf' => 'pdf'];

    public function __construct(private readonly AdminBookingActions $actions) {}

    public function index(Request $request): JsonResponse
    {
        $admin = $this->admin($request);
        $spec = new QuerySpec(
            audience: QuerySpec::AUDIENCE_ADMIN,
            sorts: ['uploaded_at' => 'payments.created_at'],
            defaultSort: 'uploaded_at',
            tieBreakers: ['payments.id'],
        );

        $query = Payment::query()
            ->select('payments.*')
            ->join('bookings', 'bookings.id', '=', 'payments.booking_id')
            ->where('payments.status', PaymentStatus::Pending->value)
            ->where('bookings.status', BookingStatus::PendingVerification->value)
            ->whereIn('payments.booking_id', Booking::query()->visibleTo($admin)->select('bookings.id'))
            ->with(['booking.customer' => fn ($q) => $q->withTrashed(), 'booking.car' => fn ($q) => $q->withTrashed(), 'booking.car.brand']);

        $page = CollectionQuery::fromRequest($request, $spec)->paginate($query);

        return ApiResponse::paginated(
            $page,
            array_map(static fn (Payment $payment): array => AdminBookingPresenter::queueItem($payment), $page->items()),
            'Antrean pembayaran berhasil diambil.',
        );
    }

    public function verify(Request $request, int $payment): JsonResponse
    {
        return $this->result($this->actions->verifyPayment($request, $this->admin($request), $payment), 'Bukti pembayaran diterima.');
    }

    public function reject(ReasonRequest $request, int $payment): JsonResponse
    {
        return $this->result($this->actions->rejectPayment($request, $this->admin($request), $payment, $request->reason()), 'Bukti pembayaran ditolak.');
    }

    public function proof(Request $request, int $payment): StreamedResponse
    {
        $model = Payment::query()->with('booking')->findOrFail($payment);
        Booking::findVisibleOrFail($model->booking_id, $this->admin($request));

        $disk = Storage::disk(SubmitPaymentProof::DISK);
        if (! $disk->exists($model->proof_path)) {
            throw new NotFoundHttpException;
        }

        $extension = self::EXTENSIONS[$model->proof_mime] ?? 'bin';
        $name = "bukti-{$model->booking->code}-{$model->attempt_no}.{$extension}";
        $disposition = str_starts_with($model->proof_mime, 'image/') ? 'inline' : 'attachment';

        return $disk->response($model->proof_path, $name, [
            'Content-Type' => $model->proof_mime,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'no-store, private',
            'Content-Security-Policy' => "sandbox; default-src 'none'",
        ], $disposition);
    }

    private function result(Payment $payment, string $message): JsonResponse
    {
        $payment->refresh()->load('reviewedBy');
        $booking = $payment->booking()->firstOrFail();

        return ApiResponse::ok([
            'payment' => [
                'id' => $payment->id,
                'status' => $payment->status->value,
                'reviewed_at' => $payment->reviewed_at?->toIso8601ZuluString(),
                'reviewed_by' => $payment->reviewedBy !== null ? ['name' => $payment->reviewedBy->name] : null,
            ],
            'booking' => [
                'id' => $booking->id,
                'code' => $booking->code,
                'status' => $booking->status->value,
                'payment_deadline' => $booking->payment_deadline?->toIso8601ZuluString(),
                'payment_attempts' => $booking->payment_attempts,
            ],
        ], $message);
    }
}
