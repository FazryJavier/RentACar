<?php

namespace App\Domain\Admin;

use App\Exceptions\ApiRenderable;
use App\Support\Http\ApiError;
use RuntimeException;

/** Admin account changes refused to keep the panel manageable (409). */
final class AdminError extends RuntimeException implements ApiRenderable
{
    public const SELF_MODIFICATION = 'self_modification';

    public const LAST_SUPER_ADMIN = 'last_super_admin';

    private function __construct(private readonly string $errorCode, string $message)
    {
        parent::__construct($message);
    }

    public static function selfModification(): self
    {
        return new self(self::SELF_MODIFICATION, 'Anda tidak bisa menurunkan peran, menonaktifkan, atau menghapus akun sendiri.');
    }

    public static function lastSuperAdmin(): self
    {
        return new self(self::LAST_SUPER_ADMIN, 'Minimal harus ada satu Super Admin aktif.');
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
        return [new ApiError(null, $this->errorCode, $this->getMessage())];
    }
}
