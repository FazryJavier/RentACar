<?php

namespace App\Http\Resources\Customer;

use App\Domain\Booking\PaymentInstructions;
use App\Enums\BookingStatus;
use App\Http\Resources\Public\PublicCarPresenter;
use App\Models\Booking;
use App\Models\CarPhoto;

/** A booking as its owner sees it: no internal ids, license number masked. */
final class BookingResource
{
    /** @return array<string, mixed> */
    public static function make(Booking $booking): array
    {
        $booking->loadMissing(['car.brand', 'car.photos', 'branch']);
        $car = $booking->car;
        $photo = $car->photos->first(fn (CarPhoto $photo): bool => $photo->isProcessed());
        $pending = $booking->status === BookingStatus::PendingPayment;

        return [
            'code' => $booking->code,
            'status' => $booking->status->value,
            'payment_deadline' => $booking->payment_deadline?->toIso8601ZuluString(),
            'car' => [
                'slug' => $car->slug,
                'name' => "{$car->brand->name} {$car->model_name} {$car->year}",
                'thumbnail' => $photo !== null ? PublicCarPresenter::image($photo, '960') : null,
            ],
            'branch' => ['slug' => $booking->branch->slug, 'name' => $booking->branch->name],
            'pickup_at' => $booking->pickup_at->toIso8601ZuluString(),
            'return_at' => $booking->return_at->toIso8601ZuluString(),
            'price' => [
                'daily_price' => $booking->daily_price,
                'rental_days' => $booking->rental_days,
                'rental_subtotal' => $booking->rental_subtotal,
                'deposit' => $booking->deposit,
                'total_amount' => $booking->total_amount,
            ],
            'renter' => [
                'name' => $booking->renter_name,
                'phone' => $booking->renter_phone,
                'license_number_masked' => self::mask($booking->renter_license_number),
            ],
            'notes' => $booking->notes,
            'payment_instructions' => $pending ? [
                ...app(PaymentInstructions::class)->account(),
                'amount' => $booking->total_amount,
                'is_simulation' => true,
            ] : null,
        ];
    }

    public static function mask(string $value): string
    {
        $visible = 4;

        return str_repeat('•', max(0, mb_strlen($value) - $visible)).mb_substr($value, -$visible);
    }
}
