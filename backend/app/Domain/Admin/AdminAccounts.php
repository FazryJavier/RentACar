<?php

namespace App\Domain\Admin;

use App\Domain\Admin\MasterData\MasterDataAudit;
use App\Domain\Admin\MasterData\VersionedUpdate;
use App\Enums\AdminRole;
use App\Models\Admin;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Super Admins manage admin accounts. Updates and deletes lock every active Super Admin row
 * first, so concurrent demotions serialise and at least one active Super Admin always remains;
 * nobody may change their own role or active flag, or delete themselves.
 */
final class AdminAccounts
{
    public const HIDDEN = '•';

    public function __construct(
        private readonly VersionedUpdate $versioned,
        private readonly MasterDataAudit $audit,
    ) {}

    /** @param array<string, mixed> $values */
    public function create(Request $request, Admin $actor, array $values): Admin
    {
        $admin = DB::transaction(fn (): Admin => Admin::query()->create([
            'is_active' => true,
            ...$values,
        ]));

        $this->audit->record($request, $actor, 'admin', 'created', $admin, [
            'role' => [null, $admin->role->value],
            'branch_id' => [null, $admin->branch_id],
            'is_active' => [null, $admin->is_active],
        ]);

        return $admin;
    }

    /**
     * @param  array<string, mixed>  $values
     *
     * @throws AdminError
     */
    public function update(Request $request, Admin $actor, Admin $target, array $values, int $version): Admin
    {
        return DB::transaction(function () use ($request, $actor, $target, $values, $version): Admin {
            $activeSupers = $this->lockActiveSuperAdmins();

            $role = isset($values['role']) ? AdminRole::from((string) $values['role']) : $target->role;
            $active = array_key_exists('is_active', $values) ? (bool) $values['is_active'] : $target->is_active;

            if ($target->id === $actor->id && ($role !== $target->role || $active !== $target->is_active)) {
                throw AdminError::selfModification();
            }
            $staysActiveSuper = $role === AdminRole::SuperAdmin && $active;
            $this->guardLastSuperAdmin($activeSupers, $target, $staysActiveSuper);

            [$admin, $changes] = $this->versioned->apply($target, $values, $version);

            if (isset($changes['password'])) {
                $changes['password'] = [self::HIDDEN, self::HIDDEN];
            }
            if ($changes !== []) {
                $this->audit->record($request, $actor, 'admin', 'updated', $admin, $changes);
            }

            return $admin;
        });
    }

    /** @throws AdminError */
    public function delete(Request $request, Admin $actor, Admin $target): void
    {
        DB::transaction(function () use ($request, $actor, $target): void {
            $activeSupers = $this->lockActiveSuperAdmins();

            if ($target->id === $actor->id) {
                throw AdminError::selfModification();
            }
            $this->guardLastSuperAdmin($activeSupers, $target, false);

            $target->delete();
            $this->audit->record($request, $actor, 'admin', 'deleted', $target);
        });
    }

    /** @return list<int> Ids of the active Super Admins, locked until the transaction ends. */
    private function lockActiveSuperAdmins(): array
    {
        /** @var list<int> $ids */
        $ids = Admin::query()
            ->where('role', AdminRole::SuperAdmin->value)
            ->where('is_active', true)
            ->orderBy('id')
            ->lockForUpdate()
            ->pluck('id')
            ->map(static fn (mixed $id): int => (int) $id)
            ->all();

        return $ids;
    }

    /**
     * @param  list<int>  $activeSupers
     *
     * @throws AdminError when the change would leave no active Super Admin
     */
    private function guardLastSuperAdmin(array $activeSupers, Admin $target, bool $staysActiveSuper): void
    {
        if ($staysActiveSuper || ! in_array($target->id, $activeSupers, true)) {
            return;
        }

        if (count($activeSupers) <= 1) {
            throw AdminError::lastSuperAdmin();
        }
    }
}
