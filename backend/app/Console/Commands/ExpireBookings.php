<?php

namespace App\Console\Commands;

use App\Domain\Booking\ExpireOverdueBookings;
use Illuminate\Console\Command;

/** Expires unpaid bookings past their payment deadline. Scheduled every minute. */
final class ExpireBookings extends Command
{
    protected $signature = 'bookings:expire';

    protected $description = 'Expire unpaid bookings whose payment deadline has passed';

    public function handle(ExpireOverdueBookings $expiry): int
    {
        $this->info("Expired {$expiry->all()} bookings.");

        return self::SUCCESS;
    }
}
