<?php

namespace App\Domain\Booking;

use App\Models\Setting;
use Database\Seeders\SettingsSeeder;

/** The simulated bank transfer details from the `payment.bank_account` setting (fictional). */
final class PaymentInstructions
{
    /** @return array{bank: string, account_number: string, account_holder: string} */
    public function account(): array
    {
        $default = SettingsSeeder::defaults()['payment.bank_account'];
        $stored = Setting::query()->where('key', 'payment.bank_account')->value('value');
        $value = is_array($stored) ? [...$default, ...$stored] : $default;

        return [
            'bank' => (string) $value['bank'],
            'account_number' => (string) $value['number'],
            'account_holder' => (string) $value['holder'],
        ];
    }
}
