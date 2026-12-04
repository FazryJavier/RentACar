<?php

namespace App\Http\Resources\Admin\Users;

use App\Models\Booking;
use App\Models\Customer;
use App\Support\Masking;
use Illuminate\Support\Collection;

/** Admin views of customer accounts: lists mask the phone and licence; details mask the licence. */
final class CustomerPresenter
{
    /** @return array<string, mixed> */
    public static function listItem(Customer $customer): array
    {
        return [
            'id' => $customer->id,
            'name' => $customer->name,
            'email' => $customer->email,
            'phone_masked' => Masking::phone($customer->phone),
            'license_number_masked' => Masking::license($customer->license_number),
            'is_blocked' => $customer->is_blocked,
            'bookings_count' => (int) ($customer->getAttribute('bookings_count') ?? 0),
            'last_login_at' => $customer->last_login_at?->utc()->toIso8601ZuluString(),
            'created_at' => $customer->created_at?->utc()->toIso8601ZuluString(),
        ];
    }

    /**
     * @param  Collection<int, Booking>  $bookings  Already scoped to what the admin may see.
     * @return array<string, mixed>
     */
    public static function detail(Customer $customer, Collection $bookings, int $bookingsTotal): array
    {
        return [
            'id' => $customer->id,
            'name' => $customer->name,
            'email' => $customer->email,
            'phone' => $customer->phone,
            'address' => $customer->address,
            'license_number_masked' => Masking::license($customer->license_number),
            'is_blocked' => $customer->is_blocked,
            'blocked_reason' => $customer->blocked_reason,
            'last_login_at' => $customer->last_login_at?->utc()->toIso8601ZuluString(),
            'created_at' => $customer->created_at?->utc()->toIso8601ZuluString(),
            'version' => $customer->version,
            'bookings' => $bookings->map(static fn (Booking $booking): array => [
                'id' => $booking->id,
                'code' => $booking->code,
                'status' => $booking->status->value,
                'car' => [
                    'name' => "{$booking->car->brand->name} {$booking->car->model_name} {$booking->car->year}",
                    'plate_number' => $booking->car->plate_number,
                ],
                'branch' => ['name' => $booking->branch->name],
                'pickup_at' => $booking->pickup_at->toIso8601ZuluString(),
                'return_at' => $booking->return_at->toIso8601ZuluString(),
                'total_amount' => $booking->total_amount,
            ])->values()->all(),
            'bookings_total' => $bookingsTotal,
        ];
    }
}
