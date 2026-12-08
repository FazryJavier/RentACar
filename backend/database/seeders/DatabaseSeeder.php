<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    /**
     * Safe, repeatable seeding for every environment: it only inserts what is missing
     * and never truncates or deletes. Demo data is added only for APP_ENV local/demo
     * on a database without cars (see DemoDataSeeder).
     */
    public function run(): void
    {
        $this->call([
            SettingsSeeder::class,
            ReferenceSeeder::class,
            SuperAdminSeeder::class,
        ]);

        $reason = DemoDataSeeder::skipReason();
        if ($reason !== null) {
            $this->command?->info($reason);

            return;
        }

        $this->call(DemoDataSeeder::class);
    }
}
