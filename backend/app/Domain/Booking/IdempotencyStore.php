<?php

namespace App\Domain\Booking;

use App\Models\Booking;
use App\Models\Customer;
use App\Models\IdempotencyKey;

/**
 * An `Idempotency-Key` is valid for 24 hours per customer. The same key with the
 * same body returns the booking it created; with a different body it is rejected. Keys are
 * written inside the booking transaction, so a failed request never consumes its key.
 */
final class IdempotencyStore
{
    public const TTL_HOURS = 24;

    /** The booking created earlier with this key, or null when the key is unused. */
    public function replay(Customer $customer, string $key, string $hash): ?Booking
    {
        $row = IdempotencyKey::query()
            ->where('customer_id', $customer->id)
            ->where('key', $key)
            ->where('expires_at', '>', now())
            ->first();

        if ($row === null) {
            return null;
        }
        if (! hash_equals($row->request_hash, $hash)) {
            throw BookingError::idempotencyKeyReused();
        }

        return $row->booking_id !== null ? Booking::query()->find($row->booking_id) : null;
    }

    /** Call inside the booking transaction, after the booking row exists. */
    public function remember(Customer $customer, string $key, string $hash, Booking $booking): void
    {
        // An expired row with the same key would collide with the unique (customer, key) index.
        IdempotencyKey::query()
            ->where('customer_id', $customer->id)
            ->where('key', $key)
            ->where('expires_at', '<=', now())
            ->delete();

        IdempotencyKey::query()->create([
            'customer_id' => $customer->id,
            'key' => $key,
            'request_hash' => $hash,
            'booking_id' => $booking->id,
            'expires_at' => now()->addHours(self::TTL_HOURS),
        ]);
    }

    /** Deletes keys past their expiry; returns how many were removed. */
    public function prune(): int
    {
        return IdempotencyKey::query()->where('expires_at', '<=', now())->delete();
    }
}
