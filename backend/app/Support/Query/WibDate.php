<?php

namespace App\Support\Query;

use App\Exceptions\ApiValidationException;
use Carbon\CarbonImmutable;

/** Date filters typed in WIB (`YYYY-MM-DD`), turned into the UTC start of that day. */
final class WibDate
{
    public const TIMEZONE = 'Asia/Jakarta';

    /** @throws ApiValidationException when the value is not a valid `YYYY-MM-DD` date */
    public static function startOfDay(mixed $value, string $field): CarbonImmutable
    {
        if (! is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) !== 1) {
            throw self::invalid($field);
        }

        $date = CarbonImmutable::createFromFormat('!Y-m-d', $value, self::TIMEZONE);
        if ($date === null || $date->format('Y-m-d') !== $value) {
            throw self::invalid($field);
        }

        return $date->utc();
    }

    private static function invalid(string $field): ApiValidationException
    {
        return ApiValidationException::single($field, 'invalid_format', 'Tanggal harus berformat YYYY-MM-DD.');
    }
}
