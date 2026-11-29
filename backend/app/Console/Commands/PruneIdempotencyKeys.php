<?php

namespace App\Console\Commands;

use App\Domain\Booking\IdempotencyStore;
use Illuminate\Console\Command;

/** Deletes booking idempotency keys past their 24-hour validity. Scheduled daily. */
final class PruneIdempotencyKeys extends Command
{
    protected $signature = 'bookings:prune-idempotency-keys';

    protected $description = 'Delete expired booking idempotency keys';

    public function handle(IdempotencyStore $store): int
    {
        $this->info("Deleted {$store->prune()} expired idempotency keys.");

        return self::SUCCESS;
    }
}
