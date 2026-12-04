<?php

namespace App\Support\Audit;

/**
 * Hides secret or personal values in audit `changes`/`meta` before they are shown, at any depth:
 * the key stays (so a reader sees that it changed) but every value under it becomes `•`.
 * Writers should never store such values; this is the safety net for older rows.
 */
final class AuditSanitizer
{
    public const HIDDEN = '•';

    public const HIDDEN_KEYS = [
        'password', 'password_confirmation', 'remember_token', 'token',
        'license_number', 'renter_license_number',
    ];

    /**
     * @param  array<mixed>|null  $data
     * @return array<mixed>|null
     */
    public static function clean(?array $data): ?array
    {
        if ($data === null) {
            return null;
        }

        $clean = [];
        foreach ($data as $key => $value) {
            if (is_string($key) && in_array(strtolower($key), self::HIDDEN_KEYS, true)) {
                $clean[$key] = self::hide($value);

                continue;
            }
            $clean[$key] = is_array($value) ? self::clean($value) : $value;
        }

        return $clean;
    }

    private static function hide(mixed $value): mixed
    {
        if (is_array($value)) {
            return array_map(self::hide(...), $value);
        }

        return self::HIDDEN;
    }
}
