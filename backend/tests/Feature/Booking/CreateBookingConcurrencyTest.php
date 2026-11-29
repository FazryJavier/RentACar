<?php

use App\Domain\Booking\PriceCalculator;
use App\Domain\Booking\PriceToken;
use App\Domain\Booking\RentalWindowValidator;
use App\Models\Booking;
use App\Models\Branch;
use App\Models\Car;
use App\Models\Customer;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\DatabaseTruncation;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Str;

/*
 * Real concurrency: two PHP processes, each with its own database connection, book the same
 * car for the same window at the same moment. Data is committed (no wrapping transaction) so
 * the child processes can see it, and the tables are emptied again afterwards.
 */
uses(DatabaseTruncation::class)->group('concurrency');

afterEach(function () {
    $this->truncateTablesForAllConnections();
});

it('lets exactly one of two simultaneous requests book the car', function () {
    $branch = Branch::factory()->create(['slug' => 'race-branch', 'opening_time' => '07:00', 'closing_time' => '21:00']);
    $car = Car::factory()->create(['slug' => 'race-car', 'branch_id' => $branch->id]);
    $customers = Customer::factory()->count(2)->create(['license_number' => '123456789012']);

    $day = CarbonImmutable::now('Asia/Jakarta')->addDays(2)->setTime(10, 0);
    $pickup = $day->toIso8601String();
    $return = $day->addDay()->toIso8601String();
    $window = app(RentalWindowValidator::class)->validate(['pickup_at' => $pickup, 'return_at' => $return], $branch);
    $token = app(PriceToken::class)->issue($car, $branch, $window, app(PriceCalculator::class)->for($car, $window));

    $env = [
        'APP_ENV' => 'testing',
        'DB_CONNECTION' => 'pgsql',
        'DB_DATABASE' => config('database.connections.pgsql.database'),
        'CACHE_STORE' => 'array',
        'SESSION_DRIVER' => 'array',
        'QUEUE_CONNECTION' => 'sync',
    ];
    $startAt = sprintf('%.6F', microtime(true) + 3.0);
    $script = base_path('tests/Support/booking-race.php');

    $results = Process::pool(function ($pool) use ($customers, $env, $script, $token, $startAt, $pickup, $return) {
        foreach ($customers as $index => $customer) {
            $pool->as("p{$index}")->env($env)->timeout(60)->command([
                PHP_BINARY, $script, (string) $customer->id, (string) Str::uuid(), $token, $startAt, $pickup, $return,
            ]);
        }
    })->start()->wait();

    $outcomes = collect($results)->map(function ($result) {
        expect($result->successful())->toBeTrue($result->errorOutput());

        return json_decode($result->output(), true)['outcome'] ?? null;
    })->sort()->values()->all();

    expect($outcomes)->toBe(['car_unavailable', 'created'])
        ->and(Booking::query()->where('car_id', $car->id)->count())->toBe(1);
});
