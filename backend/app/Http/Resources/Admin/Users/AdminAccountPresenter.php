<?php

namespace App\Http\Resources\Admin\Users;

use App\Models\Admin;

/** An admin account in the account list (never the password or remember token). */
final class AdminAccountPresenter
{
    /** @return array<string, mixed> */
    public static function item(Admin $admin, Admin $viewer): array
    {
        $branch = $admin->branch;

        return [
            'id' => $admin->id,
            'name' => $admin->name,
            'email' => $admin->email,
            'role' => $admin->role->value,
            'branch' => $branch === null ? null : ['id' => $branch->id, 'name' => $branch->name],
            'is_active' => $admin->is_active,
            'last_login_at' => $admin->getAttribute('last_login_at')?->utc()->toIso8601ZuluString(),
            'created_at' => $admin->created_at?->utc()->toIso8601ZuluString(),
            'version' => (int) $admin->getAttribute('version'),
            'is_self' => $admin->id === $viewer->id,
        ];
    }
}
