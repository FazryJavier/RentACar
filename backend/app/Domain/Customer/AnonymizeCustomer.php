<?php

namespace App\Domain\Customer;

use App\Domain\Booking\SubmitPaymentProof;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Payment;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

/**
 * Removes a deleted customer's personal data: the account, the renter snapshots of their
 * bookings and their payment proof files. Runs inside the caller's transaction; the files are
 * deleted only after commit, so a rollback never loses them. Running it again changes nothing.
 */
final class AnonymizeCustomer
{
    public const NAME = 'Pelanggan dihapus';

    public const PHONE = '-';

    public const DELETED_PROOF = 'deleted';

    public static function emailFor(Customer $customer): string
    {
        return "deleted-{$customer->id}@invalid";
    }

    public function isAnonymized(Customer $customer): bool
    {
        return $customer->email === self::emailFor($customer) && $customer->name === self::NAME;
    }

    public function run(Customer $customer): void
    {
        if (! $this->isAnonymized($customer)) {
            $this->anonymizeAccount($customer);
        }

        $this->anonymizeBookings($customer);
    }

    private function anonymizeAccount(Customer $customer): void
    {
        $customer->forceFill([
            'name' => self::NAME,
            'email' => self::emailFor($customer),
            'phone' => self::PHONE,
            'address' => null,
            'license_number' => null,
            'password' => Str::random(64),
            'remember_token' => null,
            'blocked_reason' => null,
        ])->save();
    }

    private function anonymizeBookings(Customer $customer): void
    {
        $bookingIds = Booking::query()->where('customer_id', $customer->id)->pluck('id');
        if ($bookingIds->isEmpty()) {
            return;
        }

        Booking::query()->whereIn('id', $bookingIds)->update([
            'renter_name' => self::NAME,
            'renter_phone' => self::PHONE,
            'renter_license_number' => '',
            'notes' => null,
        ]);

        $paths = Payment::query()
            ->whereIn('booking_id', $bookingIds)
            ->where('proof_path', '!=', self::DELETED_PROOF)
            ->pluck('proof_path')
            ->all();
        if ($paths === []) {
            return;
        }

        Payment::query()
            ->whereIn('booking_id', $bookingIds)
            ->update(['proof_path' => self::DELETED_PROOF, 'updated_at' => now()]);

        DB::afterCommit(static function () use ($paths, $customer): void {
            foreach ($paths as $path) {
                try {
                    Storage::disk(SubmitPaymentProof::DISK)->delete($path);
                } catch (Throwable $e) {
                    Log::warning('Payment proof file could not be deleted.', ['customer_id' => $customer->id, 'error' => $e::class]);
                }
            }
        });
    }
}
