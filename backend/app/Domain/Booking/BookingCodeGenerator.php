<?php

namespace App\Domain\Booking;

use App\Models\Booking;
use Carbon\CarbonImmutable;
use RuntimeException;

/**
 * Booking codes `RAC-YYMMDD-XXXX`: the creation date in WIB and four random characters from an
 * alphabet without look-alikes (no 0/O, 1/I/L). The unique index on `bookings.code` is the
 * final guard; this only avoids handing out a code that already exists.
 */
final class BookingCodeGenerator
{
    public const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

    private const ATTEMPTS = 10;

    public function generate(?CarbonImmutable $now = null): string
    {
        $date = ($now ?? CarbonImmutable::now())->setTimezone('Asia/Jakarta')->format('ymd');

        for ($attempt = 0; $attempt < self::ATTEMPTS; $attempt++) {
            $code = "RAC-{$date}-".$this->random();
            if (! Booking::query()->where('code', $code)->exists()) {
                return $code;
            }
        }

        throw new RuntimeException('Could not generate a unique booking code.');
    }

    private function random(): string
    {
        $last = strlen(self::ALPHABET) - 1;
        $characters = '';
        for ($i = 0; $i < 4; $i++) {
            $characters .= self::ALPHABET[random_int(0, $last)];
        }

        return $characters;
    }
}
