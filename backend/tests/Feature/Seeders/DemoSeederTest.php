<?php

use App\Domain\Fleet\GlbValidator;
use App\Enums\BookingStatus;
use App\Enums\ConditionSeverity;
use App\Enums\PaymentStatus;
use App\Models\Admin;
use App\Models\Booking;
use App\Models\Branch;
use App\Models\Car;
use App\Models\CarCondition;
use App\Models\CarModel3d;
use App\Models\CarPhoto;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Testimonial;
use Carbon\CarbonImmutable;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\Demo\DemoAssets;
use Database\Seeders\DemoDataSeeder;
use Database\Seeders\ReferenceSeeder;
use Database\Seeders\SettingsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\Browser;

uses(RefreshDatabase::class);

const DEMO_SEED_PASSWORD = 'uji-demo-rahasia-123';

beforeEach(function () {
    // 4 Dec 2026 10:00 WIB.
    $this->travelTo(CarbonImmutable::parse('2026-12-04T03:00:00Z'));
    Storage::fake('public');
    Storage::fake('local');
    config([
        'seeding.demo_password' => DEMO_SEED_PASSWORD,
        'seeding.demo_assets_path' => base_path('tests/Fixtures/demo-assets'),
    ]);
    DemoDataSeeder::allowEnvironment('testing');
    $this->seed([SettingsSeeder::class, ReferenceSeeder::class]);
});

afterEach(function () {
    DemoDataSeeder::allowEnvironment(null);
});

function demoSeedRun(): string
{
    Artisan::call('db:seed', ['--class' => DemoDataSeeder::class, '--force' => true]);

    return Artisan::output();
}

describe('guards', function () {
    it('refuses environments other than local and demo', function (string $environment) {
        DemoDataSeeder::allowEnvironment(null);
        app()->detectEnvironment(fn () => $environment);

        expect(demoSeedRun())->toContain('only seeded when APP_ENV is local or demo')
            ->and(Branch::query()->count())->toBe(0)
            ->and(Customer::query()->count())->toBe(0);
    })->with(['production', 'testing']);

    it('runs in the demo environment', function () {
        DemoDataSeeder::allowEnvironment(null);
        app()->detectEnvironment(fn () => 'demo');

        demoSeedRun();

        expect(Branch::query()->count())->toBe(3);
    });

    it('refuses a database that already has a car, even a deleted one', function () {
        Car::factory()->create()->delete();
        $branches = Branch::query()->count();

        expect(demoSeedRun())->toContain('cars table is not empty')
            ->and(Branch::query()->count())->toBe($branches)
            ->and(Customer::query()->count())->toBe(0)
            ->and(Testimonial::query()->count())->toBe(0);
    });

    it('fails without a demo password and writes nothing', function (string $password) {
        config(['seeding.demo_password' => $password]);

        expect(fn () => demoSeedRun())->toThrow(RuntimeException::class, 'SEED_DEMO_PASSWORD');
        expect(Branch::query()->count())->toBe(0)
            ->and(Admin::query()->count())->toBe(0)
            ->and(Customer::query()->count())->toBe(0)
            ->and(Car::query()->count())->toBe(0);
    })->with(['', '   ']);

    it('never prints the password', function () {
        expect(demoSeedRun())->toContain('Demo data created')->not->toContain(DEMO_SEED_PASSWORD);
    });
});

describe('contents', function () {
    beforeEach(fn () => demoSeedRun());

    it('creates branches, cars in every category, models, staff, customers and testimonials', function () {
        $cars = Car::query()->get();

        expect(Branch::query()->where('is_active', true)->count())->toBe(3)
            ->and($cars->count())->toBeGreaterThanOrEqual(18)->toBeLessThanOrEqual(22)
            ->and($cars->where('status.value', 'maintenance')->count())->toBe(1)
            ->and($cars->pluck('brand_id')->unique()->count())->toBeGreaterThanOrEqual(4)
            ->and(CarModel3d::query()->count())->toBeGreaterThanOrEqual(3)
            ->and(CarModel3d::query()->where('is_illustrative', false)->count())->toBe(0)
            ->and(Admin::query()->where('role', 'staff')->pluck('email')->sort()->values()->all())
            ->toBe(['staf.bandung@example.test', 'staf.jakarta@example.test', 'staf.surabaya@example.test'])
            ->and(Customer::query()->count())->toBeGreaterThanOrEqual(10)->toBeLessThanOrEqual(12)
            ->and(Customer::query()->where('is_blocked', true)->pluck('blocked_reason')->all())->toBe([DemoDataSeeder::BLOCKED_REASON])
            ->and(Testimonial::query()->where('is_demo', true)->where('is_published', true)->count())->toBe(6)
            ->and(Testimonial::query()->whereNotNull('avatar_path')->count())->toBe(0);

        foreach (Category::query()->pluck('id') as $category) {
            expect($cars->where('category_id', $category)->count())->toBeGreaterThanOrEqual(2);
        }
        foreach (Branch::query()->pluck('id') as $branch) {
            expect($cars->where('branch_id', $branch)->count())->toBeGreaterThanOrEqual(6);
        }
    });

    it('has a booking in every status', function () {
        $statuses = Booking::query()->pluck('status')->map(fn (BookingStatus $status) => $status->value)->unique()->sort()->values()->all();

        expect($statuses)->toBe(collect(BookingStatus::cases())->map->value->sort()->values()->all());
    });

    it('mixes condition markers', function () {
        $markers = CarCondition::query()->get();
        $onModel = $markers->filter(fn (CarCondition $marker) => $marker->position !== null);

        expect($onModel->pluck('severity')->map(fn (ConditionSeverity $s) => $s->value)->unique()->sort()->values()->all())
            ->toBe(['major', 'minor', 'moderate'])
            ->and($markers->where('is_resolved', true)->count())->toBeGreaterThanOrEqual(1)
            ->and($markers->whereNull('position')->count())->toBeGreaterThanOrEqual(1)
            ->and(DB::table('car_condition_photos')->count())->toBeGreaterThanOrEqual(1);

        foreach (CarModel3d::query()->pluck('car_id') as $carId) {
            expect(DB::table('car_inspections')->where('car_id', $carId)->exists())->toBeTrue();
        }
    });

    it('uses only fictional example.test emails', function () {
        $emails = [...Customer::query()->pluck('email')->all(), ...Admin::query()->where('role', 'staff')->pluck('email')->all()];

        foreach ($emails as $email) {
            expect($email)->toEndWith('@example.test');
        }
        expect(Customer::query()->where('email', DemoDataSeeder::DEMO_CUSTOMER_EMAIL)->exists())->toBeTrue();
    });

    it('lets the demo accounts log in', function () {
        (new Browser($this))->post('/api/v1/auth/login', ['email' => 'demo@example.test', 'password' => DEMO_SEED_PASSWORD])->assertOk();
        (new Browser($this))->post('/api/v1/admin/auth/login', ['email' => 'staf.jakarta@example.test', 'password' => DEMO_SEED_PASSWORD])->assertOk();
    });

    it('processes photos without a queue worker and exposes model credits', function () {
        $photos = CarPhoto::query()->get();

        expect($photos->count())->toBe(Car::query()->count())
            ->and($photos->whereNull('processed_at')->count())->toBe(0);
        foreach ($photos as $photo) {
            Storage::disk('public')->assertExists(array_values($photo->variants));
        }

        $credits = $this->getJson('/api/v1/public/credits')->assertOk()->json('data');
        $active = CarModel3d::query()->whereHas('car', fn ($q) => $q->where('status', 'active'))->count();
        expect($credits)->toHaveCount($active)
            ->and(collect($credits)->pluck('source_name')->unique()->all())->toBe(['RentACar tests'])
            ->and(collect($credits)->pluck('license')->unique()->all())->toBe(['CC0-1.0']);

        expect($this->getJson('/api/v1/public/cars?per_page=50')->assertOk()->json('meta.total'))
            ->toBe(Car::query()->where('status', 'active')->count());
    });
});

describe('bookings', function () {
    beforeEach(fn () => demoSeedRun());

    it('keeps every booking consistent with its status', function () {
        $window = (int) DB::table('settings')->where('key', 'booking.prep_buffer_minutes')->value('value');

        foreach (Booking::query()->with(['payments', 'statusHistories'])->get() as $booking) {
            $last = $booking->statusHistories->sortBy([['created_at', 'asc'], ['id', 'asc']])->last();
            expect($last?->to_status)->toBe($booking->status, $booking->code)
                ->and($booking->blocked_until->equalTo($booking->return_at->addMinutes($window ?: 120)))->toBeTrue()
                ->and($booking->total_amount)->toBe($booking->rental_days * $booking->daily_price + $booking->deposit)
                ->and($booking->payment_attempts)->toBe($booking->payments->count());

            $statuses = $booking->payments->pluck('status')->map(fn (PaymentStatus $s) => $s->value)->all();
            match ($booking->status) {
                BookingStatus::PendingVerification => expect(array_count_values($statuses)['pending'] ?? 0)->toBe(1),
                BookingStatus::Confirmed, BookingStatus::Ongoing, BookingStatus::Completed => expect(in_array('verified', $statuses, true))->toBeTrue(),
                BookingStatus::Rejected => expect(in_array('rejected', $statuses, true))->toBeTrue()->and($booking->status_reason)->not->toBeNull(),
                BookingStatus::Cancelled => expect($booking->status_reason)->not->toBeNull(),
                BookingStatus::PendingPayment, BookingStatus::Expired => expect(in_array('verified', $statuses, true))->toBeFalse(),
            };
            if ($booking->status === BookingStatus::Completed) {
                expect($booking->odometer_end)->toBeGreaterThanOrEqual((int) $booking->odometer_start);
            }
        }
    });

    it('stores the pending proof on the private disk', function () {
        $payment = Booking::query()->where('status', BookingStatus::PendingVerification)->firstOrFail()
            ->payments()->where('status', PaymentStatus::Pending)->firstOrFail();

        Storage::disk('local')->assertExists($payment->proof_path);
        expect($payment->proof_mime)->toBe('image/png');
    });

    it('keeps the completed count of every car', function () {
        foreach (Car::query()->get() as $car) {
            expect($car->completed_bookings_count)
                ->toBe(Booking::query()->where('car_id', $car->id)->where('status', BookingStatus::Completed)->count());
        }
    });

    it('never overlaps bookings of a car', function () {
        foreach (Booking::query()->orderBy('pickup_at')->get()->groupBy('car_id') as $bookings) {
            $previous = null;
            foreach ($bookings as $booking) {
                if ($previous !== null) {
                    expect($booking->pickup_at->greaterThanOrEqualTo($previous->blocked_until))->toBeTrue();
                }
                $previous = $booking;
            }
        }
    });

    it('places times relative to now', function () {
        $pending = Booking::query()->where('status', BookingStatus::PendingPayment)->firstOrFail();
        $ongoing = Booking::query()->where('status', BookingStatus::Ongoing)->get();

        expect($pending->payment_deadline->isAfter(now()))->toBeTrue()
            ->and($ongoing->filter(fn (Booking $b) => $b->pickup_at->isBefore(now()) && $b->return_at->isAfter(now()))->count())->toBeGreaterThanOrEqual(1)
            ->and($pending->pickup_at->setTimezone('Asia/Jakarta')->format('H:i'))->toBe('09:00');
    });

    it('leaves the demo customer free to book', function () {
        $demo = Customer::query()->where('email', DemoDataSeeder::DEMO_CUSTOMER_EMAIL)->firstOrFail();
        $limit = (int) (DB::table('settings')->where('key', 'booking.max_open_per_customer')->value('value') ?? 2);

        expect(Booking::query()->where('customer_id', $demo->id)->count())->toBeGreaterThanOrEqual(1);

        $car = Car::query()->where('status', 'active')->with('branch')->orderBy('id')->firstOrFail();
        $pickup = '2027-01-12T09:00:00+07:00';
        $return = '2027-01-14T09:00:00+07:00';
        $browser = new Browser($this);
        $browser->post('/api/v1/auth/login', ['email' => $demo->email, 'password' => DEMO_SEED_PASSWORD])->assertOk();
        $query = http_build_query(['branch' => $car->branch->slug, 'pickup_at' => $pickup, 'return_at' => $return]);
        $token = $browser->get("/api/v1/public/cars/{$car->slug}/availability?{$query}")->assertOk()->json('data.price_token');

        $browser->json('POST', '/api/v1/me/bookings', [
            'car' => $car->slug, 'branch' => $car->branch->slug, 'pickup_at' => $pickup, 'return_at' => $return,
            'renter_name' => $demo->name, 'renter_phone' => $demo->phone, 'renter_license_number' => $demo->license_number,
            'terms_accepted' => true, 'price_token' => $token,
        ], ['Idempotency-Key' => (string) Str::uuid()])->assertCreated();

        foreach (Customer::query()->pluck('id') as $customerId) {
            $open = Booking::query()->where('customer_id', $customerId)
                ->where(fn ($q) => $q->where('status', BookingStatus::PendingVerification)
                    ->orWhere(fn ($p) => $p->where('status', BookingStatus::PendingPayment)->where('payment_deadline', '>', now())))
                ->count();
            expect($open)->toBeLessThanOrEqual($limit);
        }
    });

    it('is reproducible', function () {
        $first = Customer::query()->orderBy('id')->pluck('email')->all();
        DB::table('bookings')->delete();
        // Clear everything the seeder wrote, then run it again on the now-empty tables.
        foreach (['testimonials', 'car_inspections', 'car_condition_photos', 'car_conditions', 'car_models_3d', 'car_photos'] as $table) {
            DB::table($table)->delete();
        }
        Car::withTrashed()->forceDelete();
        Customer::withTrashed()->forceDelete();
        Admin::withTrashed()->forceDelete();
        Branch::query()->delete();

        demoSeedRun();

        expect(Customer::query()->orderBy('id')->pluck('email')->all())->toBe($first);
    });
});

describe('assets', function () {
    it('fails on an invalid model file and names it', function () {
        $directory = storage_path('framework/testing/demo-assets-'.Str::random(6));
        mkdir($directory, 0777, true);
        copy(base_path('tests/Fixtures/demo-assets/photo.jpg'), "{$directory}/photo.jpg");
        file_put_contents("{$directory}/broken.glb", 'not a glb file');
        file_put_contents("{$directory}/manifest.json", json_encode(['assets' => [
            ['file' => 'photo.jpg', 'kind' => 'photo', 'car' => 'toyota-fortuner', 'title' => 'x', 'author' => 'x', 'source_url' => 'https://example.test', 'license' => 'CC0-1.0'],
            ['file' => 'broken.glb', 'kind' => 'model', 'car' => 'toyota-fortuner', 'title' => 'x', 'author' => 'x', 'source_url' => 'https://example.test', 'license' => 'CC0-1.0'],
        ]]));
        config(['seeding.demo_assets_path' => $directory]);

        try {
            expect(fn () => demoSeedRun())->toThrow(RuntimeException::class, 'broken.glb');
            expect(Car::query()->count())->toBe(0);
        } finally {
            array_map('unlink', glob("{$directory}/*") ?: []);
            rmdir($directory);
        }
    });

    it('seeds without a private folder', function () {
        expect(is_dir(base_path('tests/Fixtures/demo-assets/private')))->toBeFalse();

        demoSeedRun();

        expect(CarModel3d::query()->count())->toBeGreaterThanOrEqual(3);
    });

    it('lists every committed asset exactly once with an allowed licence and size', function () {
        $directory = database_path('seeders/assets');
        $entries = DemoAssets::readManifest($directory);
        $listed = collect($entries)->pluck('file');
        $files = collect(scandir($directory) ?: [])
            ->reject(fn (string $file) => in_array($file, ['.', '..', 'manifest.json', 'README.md', 'private'], true))
            ->values();

        expect($listed->duplicates()->all())->toBe([])
            ->and($listed->sort()->values()->all())->toBe($files->sort()->values()->all());

        foreach ($entries as $entry) {
            $limit = $entry['kind'] === 'model' ? 1_572_864 : 409_600;
            expect(filesize($entry['path']))->toBeLessThanOrEqual($limit, $entry['file']);
        }

        $models = collect($entries)->where('kind', 'model');
        expect($models->count())->toBeGreaterThanOrEqual(3);
        foreach ($models as $model) {
            app(GlbValidator::class)->validate($model['path']);
        }
    });
});

describe('DatabaseSeeder', function () {
    it('skips demo data in production', function () {
        DemoDataSeeder::allowEnvironment(null);
        app()->detectEnvironment(fn () => 'production');
        config(['seeding.superadmin.email' => 'super@example.test', 'seeding.superadmin.password' => 'rahasia-super-123']);

        Artisan::call('db:seed', ['--class' => DatabaseSeeder::class, '--force' => true]);

        expect(Artisan::output())->toContain('only seeded when APP_ENV is local or demo')
            ->and(Car::query()->count())->toBe(0)
            ->and(Admin::query()->count())->toBe(1);
    });

    it('seeds demo data once, then leaves it alone', function () {
        config(['seeding.superadmin.email' => 'super@example.test', 'seeding.superadmin.password' => 'rahasia-super-123']);

        Artisan::call('db:seed', ['--class' => DatabaseSeeder::class, '--force' => true]);
        $counts = [Car::query()->count(), Customer::query()->count(), Booking::query()->count(), Admin::query()->count()];

        Artisan::call('db:seed', ['--class' => DatabaseSeeder::class, '--force' => true]);

        expect(Artisan::output())->toContain('cars table is not empty')
            ->and([Car::query()->count(), Customer::query()->count(), Booking::query()->count(), Admin::query()->count()])->toBe($counts)
            ->and($counts[0])->toBeGreaterThan(0);
    });
});
