<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Booking idempotency keys are valid for 24 hours; remove the expired ones once a day.
Schedule::command('bookings:prune-idempotency-keys')->dailyAt('03:00');

// Unpaid bookings past their payment deadline release the car's schedule.
Schedule::command('bookings:expire')->everyMinute()->withoutOverlapping();
