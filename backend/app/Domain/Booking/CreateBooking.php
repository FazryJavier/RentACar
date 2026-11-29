<?php

namespace App\Domain\Booking;

use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Enums\CarStatus;
use App\Exceptions\ApiValidationException;
use App\Models\Booking;
use App\Models\BookingStatusHistory;
use App\Models\Branch;
use App\Models\Car;
use App\Models\Customer;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

/**
 * Creates a booking in one transaction so two customers can never hold the same car
 * for overlapping times. The car row is locked first, which serialises requests for that car;
 * the `bookings_no_overlap` exclusion constraint stays the final guard (23P01 → 409).
 */
final class CreateBooking
{
    private const EXCLUSION_VIOLATION = '23P01';

    private const UNIQUE_VIOLATION = '23505';

    public function __construct(
        private readonly RentalWindowValidator $windows,
        private readonly AvailabilityQuery $availability,
        private readonly PriceCalculator $prices,
        private readonly PriceToken $tokens,
        private readonly BookingSettings $settings,
        private readonly BookingCodeGenerator $codes,
        private readonly IdempotencyStore $idempotency,
    ) {}

    /**
     * Returns the new booking, or the one created earlier with the same key and body.
     *
     * @return array{booking: Booking, replayed: bool}
     */
    public function handle(Customer $customer, CreateBookingInput $input, string $key): array
    {
        $hash = $input->hash();
        $earlier = $this->idempotency->replay($customer, $key, $hash);
        if ($earlier !== null) {
            return ['booking' => $earlier, 'replayed' => true];
        }

        if ($input->renterLicenseNumber === null && blank($customer->license_number)) {
            throw BookingError::profileIncomplete();
        }

        try {
            $booking = DB::transaction(fn (): Booking => $this->create($customer, $input, $key, $hash));
        } catch (QueryException $e) {
            if ($e->getCode() === self::EXCLUSION_VIOLATION) {
                throw BookingError::carUnavailable();
            }
            // Same key sent twice at once: the other request committed first, so replay it.
            if ($e->getCode() === self::UNIQUE_VIOLATION && str_contains($e->getMessage(), 'idempotency_keys')) {
                $replayed = $this->idempotency->replay($customer, $key, $hash);
                if ($replayed !== null) {
                    return ['booking' => $replayed, 'replayed' => true];
                }
            }
            throw $e;
        }

        return ['booking' => $booking, 'replayed' => false];
    }

    private function create(Customer $customer, CreateBookingInput $input, string $key, string $hash): Booking
    {
        $car = Car::query()
            ->where('slug', $input->car)
            ->where('status', CarStatus::Active->value)
            ->lockForUpdate()
            ->first() ?? throw (new ModelNotFoundException)->setModel(Car::class);

        $branch = Branch::query()->where('slug', $input->branch)->where('is_active', true)->first()
            ?? throw ApiValidationException::single('branch', 'invalid', 'Cabang tidak ditemukan');
        $window = $this->windows->validate(['pickup_at' => $input->pickupAt, 'return_at' => $input->returnAt], $branch);

        $this->expireOverdue($car);

        if ($this->availability->reason($car, $branch, $window) !== null) {
            throw BookingError::carUnavailable();
        }

        $limit = $this->settings->maxOpenPerCustomer();
        if ($this->openBookings($customer) >= $limit) {
            throw BookingError::openBookingLimit($limit);
        }

        $price = $this->prices->for($car, $window);
        if (! $this->tokens->verify($input->priceToken, $car, $branch, $window, $price)) {
            throw BookingError::priceChanged($price, $this->tokens->issue($car, $branch, $window, $price));
        }

        $license = $input->renterLicenseNumber ?? (string) $customer->license_number;
        if (blank($customer->license_number)) {
            // The profile had no license number: keep the one given at checkout for next time.
            $customer->forceFill(['license_number' => $license, 'version' => $customer->version + 1])->save();
        }

        $now = now();
        $booking = Booking::query()->create([
            'code' => $this->codes->generate($now->toImmutable()),
            'customer_id' => $customer->id,
            'car_id' => $car->id,
            'branch_id' => $branch->id,
            'pickup_at' => $window->pickup,
            'return_at' => $window->return,
            'blocked_until' => $window->blockedUntil($this->settings->prepBufferMinutes()),
            'status' => BookingStatus::PendingPayment,
            'payment_deadline' => $now->copy()->addMinutes($this->settings->paymentWindowMinutes()),
            'rental_days' => $price->rentalDays,
            'daily_price' => $price->dailyPrice,
            'deposit' => $price->deposit,
            'rental_subtotal' => $price->rentalSubtotal,
            'total_amount' => $price->totalAmount,
            'renter_name' => $input->renterName,
            'renter_phone' => $input->renterPhone,
            'renter_license_number' => $license,
            'notes' => $input->notes,
            'terms_accepted_at' => $now,
        ]);

        BookingStatusHistory::query()->create([
            'booking_id' => $booking->id,
            'from_status' => null,
            'to_status' => BookingStatus::PendingPayment,
            'actor_type' => ActorType::Customer,
            'actor_id' => $customer->id,
        ]);

        $this->idempotency->remember($customer, $key, $hash, $booking);

        return $booking;
    }

    /**
     * Unpaid bookings of this car past their deadline no longer hold the schedule, but the
     * exclusion constraint still sees them until they are marked expired.
     */
    private function expireOverdue(Car $car): void
    {
        $overdue = Booking::query()
            ->where('car_id', $car->id)
            ->where('status', BookingStatus::PendingPayment->value)
            ->where('payment_deadline', '<=', now())
            ->get();

        foreach ($overdue as $booking) {
            $booking->forceFill([
                'status' => BookingStatus::Expired,
                'status_reason' => 'Batas waktu pembayaran terlewat.',
                'version' => $booking->version + 1,
            ])->save();

            BookingStatusHistory::query()->create([
                'booking_id' => $booking->id,
                'from_status' => BookingStatus::PendingPayment,
                'to_status' => BookingStatus::Expired,
                'actor_type' => ActorType::System,
                'actor_id' => null,
                'reason' => 'Batas waktu pembayaran terlewat.',
            ]);
        }
    }

    private function openBookings(Customer $customer): int
    {
        return Booking::query()
            ->where('customer_id', $customer->id)
            ->where(function ($query): void {
                $query->where('status', BookingStatus::PendingVerification->value)
                    ->orWhere(fn ($pending) => $pending
                        ->where('status', BookingStatus::PendingPayment->value)
                        ->where('payment_deadline', '>', now()));
            })
            ->count();
    }
}
