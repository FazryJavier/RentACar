<?php

/**
 * Child process for CreateBookingConcurrencyTest: boots the app on the testing database, waits
 * for a shared start time, then books the given window. Prints {"outcome": "..."} as JSON.
 *
 * Usage: php tests/Support/booking-race.php <customer_id> <key> <price_token> <start_at> <pickup> <return>
 */

use App\Domain\Booking\BookingError;
use App\Domain\Booking\CreateBooking;
use App\Domain\Booking\CreateBookingInput;
use App\Models\Customer;
use Illuminate\Contracts\Console\Kernel;

$base = dirname(__DIR__, 2);
require $base.'/vendor/autoload.php';
$app = require $base.'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

$connection = (string) config('database.default');
$database = (string) config("database.connections.{$connection}.database");
if (app()->environment() !== 'testing' || ! str_ends_with($database, '_test')) {
    fwrite(STDERR, "Refusing to run outside the testing database.\n");
    exit(2);
}

[, $customerId, $key, $token, $startAt, $pickup, $return] = $argv;

$customer = Customer::query()->findOrFail((int) $customerId);
$input = new CreateBookingInput(
    car: 'race-car',
    branch: 'race-branch',
    pickupAt: $pickup,
    returnAt: $return,
    renterName: 'Penyewa Uji',
    renterPhone: '6281234567890',
    renterLicenseNumber: '123456789012',
    notes: null,
    priceToken: $token,
);
$create = $app->make(CreateBooking::class);

// Open the database connection before the barrier so both processes start the race together.
DB::select('select 1');
while (microtime(true) < (float) $startAt) {
    usleep(500);
}

try {
    $create->handle($customer, $input, $key);
    echo json_encode(['outcome' => 'created']);
} catch (BookingError $e) {
    echo json_encode(['outcome' => $e->errorCode()]);
}
