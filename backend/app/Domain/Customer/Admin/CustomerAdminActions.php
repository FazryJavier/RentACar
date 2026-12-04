<?php

namespace App\Domain\Customer\Admin;

use App\Domain\Admin\MasterData\MasterDataAudit;
use App\Domain\Admin\MasterData\VersionedUpdate;
use App\Domain\Booking\BookingStateMachine;
use App\Domain\Customer\AnonymizeCustomer;
use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Enums\PaymentStatus;
use App\Models\Admin;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Payment;
use App\Support\Audit\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * What a Super Admin does with customer accounts. Every change is written to the audit log
 * without personal values that are not needed (the licence number is never recorded).
 */
final class CustomerAdminActions
{
    public const DELETE_REASON = 'Akun pelanggan dihapus.';

    public const HIDDEN = '•';

    private const ACTIVE = [BookingStatus::Confirmed, BookingStatus::Ongoing];

    private const PENDING = [BookingStatus::PendingPayment, BookingStatus::PendingVerification];

    public function __construct(
        private readonly VersionedUpdate $versioned,
        private readonly MasterDataAudit $audit,
        private readonly AuditLogger $logger,
        private readonly BookingStateMachine $states,
        private readonly AnonymizeCustomer $anonymize,
    ) {}

    /** @param array<string, mixed> $values */
    public function update(Request $request, Admin $admin, Customer $customer, array $values, int $version): Customer
    {
        [$customer, $changes] = $this->versioned->apply($customer, $values, $version);

        if (isset($changes['license_number'])) {
            $changes['license_number'] = [self::HIDDEN, self::HIDDEN];
        }
        if ($changes !== []) {
            $this->audit->record($request, $admin, 'customer', 'updated', $customer, $changes);
        }

        return $customer;
    }

    public function block(Request $request, Admin $admin, Customer $customer, string $reason): Customer
    {
        return DB::transaction(function () use ($request, $admin, $customer, $reason): Customer {
            $locked = $this->lock($customer->id);
            $before = [$locked->is_blocked, $locked->blocked_reason];

            $locked->forceFill([
                'is_blocked' => true,
                'blocked_reason' => $reason,
                'remember_token' => Str::random(60),
                'version' => $locked->version + 1,
            ])->save();

            $this->audit->record($request, $admin, 'customer', 'blocked', $locked, [
                'is_blocked' => [$before[0], true],
                'blocked_reason' => [$before[1], $reason],
            ]);

            return $locked;
        });
    }

    public function unblock(Request $request, Admin $admin, Customer $customer): Customer
    {
        return DB::transaction(function () use ($request, $admin, $customer): Customer {
            $locked = $this->lock($customer->id);
            if (! $locked->is_blocked) {
                return $locked;
            }

            $reason = $locked->blocked_reason;
            $locked->forceFill([
                'is_blocked' => false,
                'blocked_reason' => null,
                'version' => $locked->version + 1,
            ])->save();

            $this->audit->record($request, $admin, 'customer', 'unblocked', $locked, [
                'is_blocked' => [true, false],
                'blocked_reason' => [$reason, null],
            ]);

            return $locked;
        });
    }

    /**
     * Cancels pending bookings, soft deletes and anonymises the customer (one transaction).
     *
     * @throws CustomerError when a confirmed or ongoing booking exists
     */
    public function delete(Request $request, Admin $admin, Customer $customer): void
    {
        DB::transaction(function () use ($request, $admin, $customer): void {
            $locked = $this->lock($customer->id);
            $cancelled = $this->releaseBookings($locked, ActorType::Admin, $admin->id);

            $locked->delete();
            $this->anonymize->run($locked);

            $this->logger->record(ActorType::Admin, $admin->id, 'admin.customer.deleted', $locked, ['cancelled_bookings' => $cancelled], $request->ip());
        });
    }

    /**
     * Refuses while a booking is confirmed or ongoing (the caller holds the customer row lock).
     *
     * @throws CustomerError
     */
    public function assertNoActiveBookings(Customer $customer): void
    {
        $active = $this->countBookings($customer, self::ACTIVE);
        if ($active > 0) {
            throw CustomerError::hasActiveBookings($active);
        }
    }

    /** @param list<BookingStatus> $statuses */
    public function countBookings(Customer $customer, array $statuses = self::PENDING): int
    {
        return Booking::query()
            ->where('customer_id', $customer->id)
            ->whereIn('status', array_map(static fn (BookingStatus $status): string => $status->value, $statuses))
            ->count();
    }

    /** Refuses on active bookings, then cancels the pending ones; returns how many were cancelled. */
    private function releaseBookings(Customer $customer, ActorType $actor, int $actorId): int
    {
        $this->assertNoActiveBookings($customer);

        $pending = Booking::query()
            ->where('customer_id', $customer->id)
            ->whereIn('status', array_map(static fn (BookingStatus $status): string => $status->value, self::PENDING))
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        foreach ($pending as $booking) {
            $this->states->transition($booking, BookingStatus::Cancelled, $actor, $actorId, self::DELETE_REASON);

            Payment::query()
                ->where('booking_id', $booking->id)
                ->where('status', PaymentStatus::Pending->value)
                ->update([
                    'status' => PaymentStatus::Rejected->value,
                    'reviewed_by_admin_id' => $actorId,
                    'reviewed_at' => now(),
                    'reject_reason' => self::DELETE_REASON,
                    'updated_at' => now(),
                ]);
        }

        return $pending->count();
    }

    public function lock(int $customerId): Customer
    {
        /** @var Customer $customer */
        $customer = Customer::query()->withTrashed()->whereKey($customerId)->lockForUpdate()->firstOrFail();

        return $customer;
    }
}
