<?php

namespace App\Support;

/**
 * Masks personal numbers for admin lists and details (bullets stand for hidden characters).
 */
final class Masking
{
    private const BULLET = '•';

    /** First 4 and last 3 characters visible, e.g. `6281•••••890`; short values are fully masked. */
    public static function phone(?string $value): ?string
    {
        if ($value === null || $value === '') {
            return $value;
        }

        $length = mb_strlen($value);
        if ($length <= 7) {
            return str_repeat(self::BULLET, $length);
        }

        return mb_substr($value, 0, 4).str_repeat(self::BULLET, $length - 7).mb_substr($value, -3);
    }

    /** Last 4 characters visible, e.g. `••••••••9012`; null or empty becomes null. */
    public static function license(?string $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        return str_repeat(self::BULLET, max(0, mb_strlen($value) - 4)).mb_substr($value, -4);
    }
}
