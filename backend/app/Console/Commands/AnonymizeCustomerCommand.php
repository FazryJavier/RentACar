<?php

namespace App\Console\Commands;

use App\Domain\Customer\Admin\CustomerAdminActions;
use App\Domain\Customer\Admin\CustomerError;
use App\Domain\Customer\AnonymizeCustomer;
use App\Enums\ActorType;
use App\Models\Customer;
use App\Support\Audit\AuditLogger;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Handles a deletion request outside the admin panel: soft deletes (if needed) and anonymises a
 * customer. Refuses while the customer has confirmed, ongoing or pending bookings. Prints no
 * personal data.
 */
final class AnonymizeCustomerCommand extends Command
{
    private const DONE = 'done';

    private const UNCHANGED = 'unchanged';

    protected $signature = 'customers:anonymize {id : Customer id}';

    protected $description = 'Soft delete and anonymise a customer (deletion request)';

    public function handle(CustomerAdminActions $actions, AnonymizeCustomer $anonymize, AuditLogger $audit): int
    {
        $id = filter_var($this->argument('id'), FILTER_VALIDATE_INT);
        if ($id === false || ! Customer::query()->withTrashed()->whereKey($id)->exists()) {
            $this->error('Pelanggan tidak ditemukan.');

            return self::FAILURE;
        }

        try {
            $result = DB::transaction(function () use ($actions, $anonymize, $audit, $id): string {
                $customer = $actions->lock($id);
                $actions->assertNoActiveBookings($customer);

                $pending = $actions->countBookings($customer);
                if ($pending > 0) {
                    return "Pelanggan #{$id} masih punya {$pending} pemesanan menunggu pembayaran atau verifikasi. Batalkan dulu dari panel admin.";
                }

                if ($customer->trashed() && $anonymize->isAnonymized($customer)) {
                    return self::UNCHANGED;
                }

                if (! $customer->trashed()) {
                    $customer->delete();
                }
                $anonymize->run($customer);
                $audit->record(ActorType::System, null, 'system.customer.anonymized', $customer);

                return self::DONE;
            });
        } catch (CustomerError $e) {
            $result = "Pelanggan #{$id}: {$e->getMessage()}";
        }

        if ($result !== self::DONE && $result !== self::UNCHANGED) {
            $this->error($result);

            return self::FAILURE;
        }

        $this->info($result === self::DONE ? "Pelanggan #{$id} dihapus dan dianonimkan." : "Pelanggan #{$id} sudah dianonimkan; tidak ada perubahan.");

        return self::SUCCESS;
    }
}
