<?php

namespace App\Domain\Booking;

use App\Exceptions\ApiRenderable;
use App\Support\Http\ApiError;
use RuntimeException;

/** Booking creation failures with their API status, code and message. */
final class BookingError extends RuntimeException implements ApiRenderable
{
    public const CAR_UNAVAILABLE = 'car_unavailable';

    public const PRICE_CHANGED = 'price_changed';

    public const IDEMPOTENCY_KEY_REUSED = 'idempotency_key_reused';

    public const OPEN_BOOKING_LIMIT = 'open_booking_limit';

    public const PROFILE_INCOMPLETE = 'profile_incomplete';

    public const INVALID_TRANSITION = 'invalid_status_transition';

    public const TOO_EARLY = 'too_early';

    /**
     * @param  array<string, mixed>|null  $details
     */
    private function __construct(
        private readonly int $status,
        private readonly string $errorCode,
        string $message,
        private readonly ?string $field = null,
        private readonly ?array $details = null,
    ) {
        parent::__construct($message);
    }

    public static function carUnavailable(): self
    {
        return new self(409, self::CAR_UNAVAILABLE, 'Maaf, mobil ini baru saja dipesan untuk jadwal tersebut.');
    }

    public static function priceChanged(PriceBreakdown $price, string $token): self
    {
        return new self(
            409,
            self::PRICE_CHANGED,
            'Harga sudah berubah. Periksa rincian harga baru sebelum melanjutkan.',
            null,
            ['price' => $price->toArray(), 'price_token' => $token],
        );
    }

    public static function invalidTransition(): self
    {
        return new self(409, self::INVALID_TRANSITION, 'Perubahan status tidak diizinkan.');
    }

    public static function tooEarly(): self
    {
        return new self(409, self::TOO_EARLY, 'Pemesanan baru bisa ditandai berjalan paling cepat 1 jam sebelum waktu ambil.');
    }

    public static function idempotencyKeyReused(): self
    {
        return new self(409, self::IDEMPOTENCY_KEY_REUSED, 'Kunci permintaan sudah dipakai untuk data yang berbeda.');
    }

    public static function openBookingLimit(int $limit): self
    {
        return new self(
            422,
            self::OPEN_BOOKING_LIMIT,
            'Selesaikan atau batalkan pemesanan yang menunggu pembayaran terlebih dahulu.',
            null,
            ['limit' => $limit],
        );
    }

    public static function profileIncomplete(): self
    {
        return new self(
            422,
            self::PROFILE_INCOMPLETE,
            'Lengkapi nomor SIM untuk melanjutkan pemesanan.',
            'renter_license_number',
            ['missing' => ['license_number']],
        );
    }

    public function errorCode(): string
    {
        return $this->errorCode;
    }

    public function apiStatus(): int
    {
        return $this->status;
    }

    public function apiMessage(): string
    {
        return $this->getMessage();
    }

    public function apiErrors(): array
    {
        return [new ApiError($this->field, $this->errorCode, $this->getMessage(), $this->details)];
    }
}
