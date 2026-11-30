<?php

namespace App\Domain\Booking;

use App\Exceptions\ApiRenderable;
use App\Support\Http\ApiError;
use RuntimeException;

/** Payment proof failures with their API status, code and message. */
final class PaymentError extends RuntimeException implements ApiRenderable
{
    public const DEADLINE_PASSED = 'payment_deadline_passed';

    public const INVALID_STATUS = 'invalid_status_transition';

    public const ALREADY_PENDING = 'payment_already_pending';

    public const ALREADY_PROCESSED = 'already_processed';

    public const FILE_TOO_LARGE = 'file_too_large';

    public const INVALID_FILE_TYPE = 'invalid_file_type';

    public const FILE_MESSAGE = 'Unggah JPG, PNG, atau PDF maksimal 2 MB';

    private function __construct(
        private readonly int $status,
        private readonly string $errorCode,
        string $message,
        private readonly ?string $field = null,
    ) {
        parent::__construct($message);
    }

    public static function deadlinePassed(): self
    {
        return new self(409, self::DEADLINE_PASSED, 'Batas waktu pembayaran sudah lewat. Pemesanan ini kedaluwarsa.');
    }

    public static function invalidStatus(): self
    {
        return new self(409, self::INVALID_STATUS, 'Pemesanan ini tidak sedang menunggu pembayaran.');
    }

    public static function alreadyPending(): self
    {
        return new self(409, self::ALREADY_PENDING, 'Bukti pembayaran sebelumnya masih menunggu verifikasi.');
    }

    public static function alreadyProcessed(): self
    {
        return new self(409, self::ALREADY_PROCESSED, 'Pembayaran sudah diproses oleh admin lain.');
    }

    public static function fileTooLarge(): self
    {
        return new self(422, self::FILE_TOO_LARGE, 'Ukuran file maksimal 2 MB', 'proof');
    }

    public static function invalidFileType(): self
    {
        return new self(415, self::INVALID_FILE_TYPE, self::FILE_MESSAGE, 'proof');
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
        return [new ApiError($this->field, $this->errorCode, $this->getMessage())];
    }
}
