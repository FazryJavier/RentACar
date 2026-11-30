<?php

namespace App\Http\Controllers\Api\V1\Customer;

use App\Domain\Booking\CancelBooking;
use App\Domain\Booking\CreateBooking;
use App\Domain\Booking\ExpireOverdueBookings;
use App\Domain\Customer\CustomerSession;
use App\Enums\BookingStatus;
use App\Exceptions\ApiValidationException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Customer\CancelBookingRequest;
use App\Http\Requests\Customer\CreateBookingRequest;
use App\Http\Resources\Customer\BookingResource;
use App\Http\Resources\Customer\BookingSummaryResource;
use App\Models\Booking;
use App\Models\Customer;
use App\Support\ApiResponse;
use App\Support\Query\CollectionQuery;
use App\Support\Query\QuerySpec;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** The signed-in customer's bookings. The customer always comes from the session. */
final class BookingController extends Controller
{
    public const CODE_PATTERN = 'RAC-[0-9]{6}-[A-Z0-9]{4}';

    public function store(CreateBookingRequest $request, CreateBooking $create): JsonResponse
    {
        $result = $create->handle($this->customer($request), $request->toInput(), $request->idempotencyKey());

        return ApiResponse::created(BookingResource::make($result['booking']), 'Pemesanan berhasil dibuat.');
    }

    /** Booking groups shown as tabs; unknown values are rejected. */
    public const GROUPS = [
        'active' => [BookingStatus::PendingPayment, BookingStatus::PendingVerification, BookingStatus::Confirmed, BookingStatus::Ongoing],
        'history' => [BookingStatus::Completed, BookingStatus::Rejected, BookingStatus::Expired],
        'cancelled' => [BookingStatus::Cancelled],
    ];

    public function index(Request $request, ExpireOverdueBookings $expiry): JsonResponse
    {
        $customer = $this->customer($request);
        // Overdue unpaid bookings belong in "history", even before the scheduler runs.
        $expiry->forCustomer($customer);

        $filter = $request->query('filter');
        $group = is_array($filter) && array_key_exists('group', $filter) ? $filter['group'] : 'active';
        if (! is_string($group) || ! isset(self::GROUPS[$group])) {
            throw ApiValidationException::single('filter.group', 'invalid', 'Kelompok pemesanan tidak dikenal.');
        }
        $request->query->set('filter', null);

        $spec = new QuerySpec(
            audience: QuerySpec::AUDIENCE_PUBLIC,
            sorts: ['created_at' => 'bookings.created_at'],
            defaultSort: '-created_at',
            tieBreakers: ['bookings.id'],
        );
        $query = Booking::query()
            ->where('customer_id', $customer->id)
            ->whereIn('status', array_map(static fn (BookingStatus $status): string => $status->value, self::GROUPS[$group]))
            ->with(['car.brand', 'car.photos', 'branch']);

        $page = CollectionQuery::fromRequest($request, $spec)->paginate($query);

        return ApiResponse::paginated(
            $page,
            array_map(static fn (Booking $booking): array => BookingSummaryResource::make($booking), $page->items()),
            'Pemesanan berhasil diambil.',
        );
    }

    public function show(Request $request, string $code, ExpireOverdueBookings $expiry): JsonResponse
    {
        $customer = $this->customer($request);

        // An unpaid booking past its deadline is expired before it is shown, even when the
        // scheduler has not run yet.
        $booking = DB::transaction(function () use ($customer, $code, $expiry): Booking {
            $booking = Booking::query()
                ->where('customer_id', $customer->id)
                ->where('code', $code)
                ->lockForUpdate()
                ->firstOrFail();
            $expiry->one($booking);

            return $booking;
        });

        return ApiResponse::ok(BookingResource::make($booking), 'Pemesanan berhasil diambil.');
    }

    public function cancel(CancelBookingRequest $request, string $code, CancelBooking $cancel): JsonResponse
    {
        $reason = $request->validated('reason');
        $booking = $cancel->handle($this->customer($request), $code, is_string($reason) ? $reason : null);

        return ApiResponse::ok(BookingResource::make($booking), 'Pemesanan dibatalkan.');
    }

    private function customer(Request $request): Customer
    {
        $customer = $request->user(CustomerSession::GUARD);
        assert($customer instanceof Customer);

        return $customer;
    }
}
