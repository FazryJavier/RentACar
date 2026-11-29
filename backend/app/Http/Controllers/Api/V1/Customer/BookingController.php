<?php

namespace App\Http\Controllers\Api\V1\Customer;

use App\Domain\Booking\CreateBooking;
use App\Domain\Booking\ExpireOverdueBookings;
use App\Domain\Customer\CustomerSession;
use App\Http\Controllers\Controller;
use App\Http\Requests\Customer\CreateBookingRequest;
use App\Http\Resources\Customer\BookingResource;
use App\Models\Booking;
use App\Models\Customer;
use App\Support\ApiResponse;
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

    private function customer(Request $request): Customer
    {
        $customer = $request->user(CustomerSession::GUARD);
        assert($customer instanceof Customer);

        return $customer;
    }
}
