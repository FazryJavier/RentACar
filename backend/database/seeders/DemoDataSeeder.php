<?php

namespace Database\Seeders;

use App\Domain\Booking\BookingSettings;
use App\Domain\Fleet\CarModelStore;
use App\Domain\Fleet\CarPhotoStore;
use App\Domain\Fleet\ConditionService;
use App\Domain\Fleet\InvalidModelFile;
use App\Enums\AdminRole;
use App\Enums\CarStatus;
use App\Models\Admin;
use App\Models\Branch;
use App\Models\Brand;
use App\Models\Car;
use App\Models\CarInspection;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Testimonial;
use Carbon\CarbonImmutable;
use Database\Seeders\Demo\DemoAssets;
use Database\Seeders\Demo\DemoBookings;
use Database\Seeders\Demo\DemoCatalog;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

/**
 * Fictional demo data for a local or demo install: branches, cars with photos and 3D models,
 * condition markers, Staf, customers, bookings in every status and testimonials.
 *
 * Runs only for APP_ENV local/demo on a database without cars, and needs SEED_DEMO_PASSWORD.
 * Everything is written in one transaction; files written before a failure are removed.
 */
class DemoDataSeeder extends Seeder
{
    public const ENVIRONMENTS = ['local', 'demo'];

    public const FAKER_SEED = 2126;

    public const DEMO_CUSTOMER_EMAIL = 'demo@example.test';

    public const BLOCKED_REASON = 'Contoh akun diblokir — data demo.';

    /** Extra environment allowed by tests only. */
    private static ?string $extraEnvironment = null;

    /** Directories whose new files are removed when seeding fails, per disk. */
    private const FILE_DIRECTORIES = [
        'local' => [CarPhotoStore::ORIGINALS_DIR, 'payments'],
        'public' => ['car-photos', 'cars'],
    ];

    public static function allowEnvironment(?string $environment): void
    {
        self::$extraEnvironment = $environment;
    }

    /** Why demo data cannot be seeded now, or null when it can. */
    public static function skipReason(): ?string
    {
        $allowed = [...self::ENVIRONMENTS, ...(self::$extraEnvironment !== null ? [self::$extraEnvironment] : [])];
        if (! app()->environment($allowed)) {
            return 'Demo data is only seeded when APP_ENV is local or demo; skipped.';
        }
        if (Car::withTrashed()->exists()) {
            return 'Demo data skipped: the cars table is not empty (demo data needs an empty database).';
        }

        return null;
    }

    public function run(): void
    {
        $reason = self::skipReason();
        if ($reason !== null) {
            $this->command?->warn($reason);

            return;
        }

        $password = (string) config('seeding.demo_password');
        if (trim($password) === '') {
            throw new RuntimeException('SEED_DEMO_PASSWORD is empty. Set it in backend/.env before seeding demo data.');
        }

        $assets = new DemoAssets(DemoAssets::defaultDirectory());
        $before = $this->existingFiles();
        $queue = config('queue.default');
        config(['queue.default' => 'sync']);
        fake()->seed(self::FAKER_SEED);
        fake()->unique(true);

        try {
            DB::transaction(fn () => $this->seedAll($assets, $password));
        } catch (Throwable $exception) {
            $this->removeNewFiles($before);

            throw $exception;
        } finally {
            config(['queue.default' => $queue]);
        }

        $this->command?->info(sprintf(
            'Demo data created: %d branches, %d cars, %d customers, %d bookings.',
            Branch::query()->count(), Car::query()->count(), Customer::query()->count(), DB::table('bookings')->count(),
        ));
    }

    private function seedAll(DemoAssets $assets, string $password): void
    {
        $now = CarbonImmutable::now();

        [$branches, $staff] = $this->branchesAndStaff($password);
        $customers = $this->customers($password, $now);
        $cars = $this->cars($branches, $assets);
        $this->conditions($cars, $staff, $assets, $now);

        $staffByBranch = [];
        foreach ($staff as $key => $admin) {
            $staffByBranch[$branches[$key]->id] = $admin;
        }
        (new DemoBookings(app(BookingSettings::class), $now))->seed($cars, $customers, $staffByBranch);

        foreach (DemoCatalog::TESTIMONIALS as $index => $testimonial) {
            $row = new Testimonial([...$testimonial, 'is_demo' => true, 'is_published' => true]);
            $row->forceFill(['created_at' => $now->subDays(60 - $index * 7), 'updated_at' => $now->subDays(60 - $index * 7)])->save();
        }
    }

    /** @return array{0: array<string, Branch>, 1: array<string, Admin>} */
    private function branchesAndStaff(string $password): array
    {
        $branches = [];
        $staff = [];
        foreach (DemoCatalog::BRANCHES as $key => $data) {
            $branches[$key] = Branch::query()->create([
                ...collect($data)->except('plate')->all(),
                'slug' => Str::slug($data['name']),
                'is_active' => true,
            ]);
            $staff[$key] = Admin::query()->create([
                'name' => fake()->name(),
                'email' => "staf.{$key}@example.test",
                'password' => $password,
                'role' => AdminRole::Staff,
                'branch_id' => $branches[$key]->id,
                'is_active' => true,
            ]);
        }

        return [$branches, $staff];
    }

    /** @return list<Customer> index 0 is the demo customer, the last one is blocked */
    private function customers(string $password, CarbonImmutable $now): array
    {
        $customers = [Customer::query()->create([
            'name' => 'Pelanggan Demo',
            'email' => self::DEMO_CUSTOMER_EMAIL,
            'phone' => '6281200000001',
            'password' => $password,
            'address' => 'Jl. Contoh Melati No. 5, Jakarta Selatan',
            'license_number' => fake()->numerify('############'),
            'email_verified_at' => $now->subDays(90),
        ])];

        for ($i = 1; $i <= 10; $i++) {
            $customers[] = Customer::query()->create([
                'name' => fake()->name(),
                'email' => Str::lower(fake()->unique()->userName()).'@example.test',
                'phone' => '628'.fake()->numerify('##########'),
                'password' => $password,
                'address' => 'Jl. Contoh '.fake()->lastName().' No. '.fake()->numberBetween(1, 99).', '.fake()->randomElement(['Jakarta', 'Bandung', 'Surabaya']),
                'license_number' => fake()->numerify('############'),
                'email_verified_at' => $now->subDays(fake()->numberBetween(20, 120)),
                'is_blocked' => $i === 10,
                'blocked_reason' => $i === 10 ? self::BLOCKED_REASON : null,
            ]);
        }

        return $customers;
    }

    /**
     * @param  array<string, Branch>  $branches
     * @return array<string, Car>
     */
    private function cars(array $branches, DemoAssets $assets): array
    {
        $brands = Brand::query()->pluck('id', 'slug');
        $brandNames = Brand::query()->pluck('name', 'slug');
        $categories = Category::query()->pluck('id', 'slug');
        $photos = app(CarPhotoStore::class);
        $models = app(CarModelStore::class);

        $cars = [];
        $index = 0;
        foreach (DemoCatalog::CARS as $key => $unit) {
            $model = DemoCatalog::MODELS[$unit['model']];
            $branch = $branches[$unit['branch']];
            $name = ($brandNames[$model['brand']] ?? $model['brand']).' '.$model['model_name'];

            $car = Car::query()->create([
                'slug' => Str::slug("{$name} {$unit['year']} {$unit['color']} {$unit['branch']}"),
                'brand_id' => $brands[$model['brand']] ?? throw new RuntimeException("Brand {$model['brand']} is missing; run ReferenceSeeder first."),
                'category_id' => $categories[$model['category']] ?? throw new RuntimeException("Category {$model['category']} is missing; run ReferenceSeeder first."),
                'branch_id' => $branch->id,
                'model_name' => $model['model_name'],
                'year' => $unit['year'],
                'plate_number' => sprintf('%s %d %s', DemoCatalog::BRANCHES[$unit['branch']]['plate'], 1100 + $index * 73, 'RC'.chr(65 + $index)),
                'color' => $unit['color'],
                'transmission' => $model['transmission'],
                'fuel_type' => $model['fuel'],
                'seats' => $model['seats'],
                'luggage_capacity' => $model['luggage'],
                'daily_price' => $model['daily_price'],
                'deposit' => $model['deposit'],
                'description' => $model['description'],
                'features' => $model['features'],
                'status' => ($unit['maintenance'] ?? false) ? CarStatus::Maintenance : CarStatus::Active,
                'odometer_km' => $unit['odometer'],
            ]);
            $index++;

            $photo = $assets->photo($unit['model']);
            if ($photo !== null) {
                $photos->add($car, DemoAssets::upload($photo), "{$name} {$unit['color']} tampak depan samping");
            }

            $model3d = ($unit['model3d'] ?? false) ? $assets->model($unit['model']) : null;
            if ($model3d !== null) {
                try {
                    [$stored] = $models->save($car, DemoAssets::upload($model3d), DemoAssets::credit($model3d));
                } catch (InvalidModelFile $exception) {
                    throw new RuntimeException("Demo model {$model3d['file']} is not a valid self-contained GLB file.", 0, $exception);
                }
                if (is_array($model3d['camera'] ?? null)) {
                    $models->update($stored, ['camera' => $model3d['camera']]);
                }
                $poster = is_string($model3d['poster'] ?? null) ? $assets->poster($model3d['poster']) : null;
                if ($poster !== null) {
                    $models->savePoster($stored, (string) file_get_contents((string) $poster['path']));
                }
            }

            $cars[$key] = $car;
        }

        return $cars;
    }

    /**
     * @param  array<string, Car>  $cars
     * @param  array<string, Admin>  $staff
     */
    private function conditions(array $cars, array $staff, DemoAssets $assets, CarbonImmutable $now): void
    {
        $service = app(ConditionService::class);
        $inspected = [];

        foreach (DemoCatalog::CONDITIONS as $item) {
            $car = $cars[$item['car']];
            $unit = DemoCatalog::CARS[$item['car']];
            $admin = $staff[$unit['branch']];
            $hasModel = $car->model3d()->exists();
            $values = [
                'area' => $item['area'],
                'severity' => $item['severity'],
                'description' => $item['description'],
                'inspected_on' => $now->setTimezone('Asia/Jakarta')->subDays($item['days_ago'])->toDateString(),
            ];
            if ($hasModel) {
                $point = DemoCatalog::MARKER_POINTS[$unit['model']][$item['at'] ?? ''] ?? throw new RuntimeException("No marker point {$item['car']}/".($item['at'] ?? '-').'.');
                $values += ['position' => $point[0], 'normal' => $point[1]];
            }

            $condition = $service->create($car, $admin, $values);
            if ($item['resolved'] ?? false) {
                $condition->forceFill(['is_resolved' => true, 'resolved_at' => $now->subDays(max(1, $item['days_ago'] - 7))])->save();
            }
            if ($item['photo'] ?? false) {
                $photo = $assets->conditionPhoto($unit['model']);
                if ($photo !== null) {
                    $service->addPhoto($condition, DemoAssets::upload($photo));
                }
            }

            $inspected[$item['car']] = max($inspected[$item['car']] ?? 0, $item['days_ago']);
        }

        // A routine inspection log entry for each car that got markers.
        foreach ($inspected as $key => $daysAgo) {
            $car = $cars[$key];
            $at = $now->subDays($daysAgo)->setTime(3, 0);
            CarInspection::query()->create([
                'car_id' => $car->id, 'booking_id' => null, 'admin_id' => $staff[DemoCatalog::CARS[$key]['branch']]->id,
                'inspected_at' => $at, 'odometer_km' => $car->odometer_km, 'notes' => 'Inspeksi rutin: penanda kondisi dicatat.',
            ]);
            if ($car->last_inspected_at === null || $car->last_inspected_at->lessThan($at)) {
                $car->forceFill(['last_inspected_at' => $at])->save();
            }
        }
    }

    /** @return array<string, list<string>> */
    private function existingFiles(): array
    {
        $files = [];
        foreach (self::FILE_DIRECTORIES as $disk => $directories) {
            $files[$disk] = [];
            foreach ($directories as $directory) {
                $files[$disk] = [...$files[$disk], ...Storage::disk($disk)->allFiles($directory)];
            }
        }

        return $files;
    }

    /** @param array<string, list<string>> $before */
    private function removeNewFiles(array $before): void
    {
        foreach ($this->existingFiles() as $disk => $files) {
            $new = array_values(array_diff($files, $before[$disk] ?? []));
            if ($new !== []) {
                Storage::disk($disk)->delete($new);
            }
        }
    }
}
