<?php

namespace App\Http\Resources\Customer;

use App\Http\Resources\Public\PublicCarPresenter;
use App\Models\Booking;
use App\Models\CarPhoto;

/** One booking in the customer's list (no internal ids). */
final class BookingSummaryResource
{
    /** @return array<string, mixed> */
    public static function make(Booking $booking): array
    {
        $car = $booking->car;
        $photo = $car->photos->first(fn (CarPhoto $photo): bool => $photo->isProcessed());

        return [
            'code' => $booking->code,
            'status' => $booking->status->value,
            'car' => [
                'slug' => $car->slug,
                'name' => "{$car->brand->name} {$car->model_name} {$car->year}",
                'thumbnail' => $photo !== null ? PublicCarPresenter::image($photo, '960') : null,
            ],
            'branch' => ['slug' => $booking->branch->slug, 'name' => $booking->branch->name],
            'pickup_at' => $booking->pickup_at->toIso8601ZuluString(),
            'return_at' => $booking->return_at->toIso8601ZuluString(),
            'total_amount' => $booking->total_amount,
            'payment_deadline' => $booking->payment_deadline?->toIso8601ZuluString(),
            'created_at' => $booking->created_at->toIso8601ZuluString(),
        ];
    }
}
