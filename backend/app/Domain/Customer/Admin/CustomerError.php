<?php

namespace App\Domain\Customer\Admin;

use App\Exceptions\ApiRenderable;
use App\Support\Http\ApiError;
use RuntimeException;

/** Customer changes an admin cannot make in the current state (409). */
final class CustomerError extends RuntimeException implements ApiRenderable
{
    public const HAS_ACTIVE_BOOKINGS = 'customer_has_active_bookings';

    /** @param  array<string, mixed>|null  $details */
    private function __construct(private readonly string $errorCode, string $message, private readonly ?array $details = null)
    {
        parent::__construct($message);
    }

    public static function hasActiveBookings(int $count): self
    {
        return new self(
            self::HAS_ACTIVE_BOOKINGS,
            "Pelanggan masih punya {$count} pemesanan terkonfirmasi atau berjalan sehingga akunnya belum bisa dihapus.",
            ['active_bookings' => $count],
        );
    }

    public function errorCode(): string
    {
        return $this->errorCode;
    }

    public function apiStatus(): int
    {
        return 409;
    }

    public function apiMessage(): string
    {
        return $this->getMessage();
    }

    public function apiErrors(): array
    {
        return [new ApiError(null, $this->errorCode, $this->getMessage(), $this->details)];
    }
}
