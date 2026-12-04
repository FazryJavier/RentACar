<?php

use App\Domain\Admin\AdminAccounts;
use App\Domain\Admin\AdminError;
use App\Enums\AdminRole;
use App\Models\Admin;
use App\Models\AuditLog;
use App\Models\Branch;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Testing\TestResponse;
use Tests\Support\AdminBrowsers;
use Tests\Support\Browser;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->branch = Branch::factory()->create(['name' => 'Jakarta']);
    $this->otherBranch = Branch::factory()->create(['name' => 'Bandung']);
    $this->super = AdminBrowsers::superAdmin($this, $this->superAdmin);
});

/** @param array<string, mixed> $overrides */
function adminAccountPayload(array $overrides = []): array
{
    return [
        'name' => 'Sari Staf',
        'email' => 'sari@example.test',
        'password' => 'rahasia123',
        'password_confirmation' => 'rahasia123',
        'role' => 'staff',
        'branch_id' => test()->branch->id,
        'is_active' => true,
        ...$overrides,
    ];
}

/** @param array<string, mixed> $values */
function adminAccountPatch(Browser $browser, Admin $admin, array $values): TestResponse
{
    return $browser->json('PATCH', "/api/v1/admin/admins/{$admin->id}", ['version' => $admin->refresh()->getAttribute('version'), ...$values]);
}

describe('list', function () {
    it('lists admins with filters, branches and is_self, never secrets', function () {
        // Fixed names and emails so the `q=andi` search cannot match a random Faker value.
        $this->superAdmin->forceFill(['name' => 'Kepala Admin', 'email' => 'kepala@example.test'])->save();
        Admin::factory()->staff($this->branch)->create(['name' => 'Andi']);
        Admin::factory()->staff($this->otherBranch)->create(['name' => 'Bima', 'email' => 'bima@example.test', 'is_active' => false]);
        Admin::factory()->staff($this->branch)->create(['name' => 'Gone'])->delete();

        $all = $this->super->get('/api/v1/admin/admins')->assertOk();
        expect($all->json('meta.total'))->toBe(3)
            ->and($all->getContent())->not->toContain('password')
            ->and($all->getContent())->not->toContain('remember_token');

        $self = collect($all->json('data'))->firstWhere('id', $this->superAdmin->id);
        expect($self['is_self'])->toBeTrue()->and($self['branch'])->toBeNull()
            ->and($self)->toHaveKeys(['id', 'name', 'email', 'role', 'branch', 'is_active', 'last_login_at', 'created_at', 'version', 'is_self']);

        $staff = $this->super->get('/api/v1/admin/admins?filter[role]=staff')->json('data');
        expect(array_column($staff, 'name'))->toBe(['Andi', 'Bima'])
            ->and($staff[0]['branch'])->toBe(['id' => $this->branch->id, 'name' => 'Jakarta'])
            ->and($staff[0]['is_self'])->toBeFalse();

        expect($this->super->get("/api/v1/admin/admins?filter[branch_id]={$this->otherBranch->id}")->json('data.*.name'))->toBe(['Bima'])
            ->and($this->super->get('/api/v1/admin/admins?filter[is_active]=false')->json('data.*.name'))->toBe(['Bima'])
            ->and($this->super->get('/api/v1/admin/admins?q=andi')->json('data.*.name'))->toBe(['Andi']);

        $this->super->get('/api/v1/admin/admins?filter[role]=root')->assertUnprocessable()->assertJsonPath('errors.0.field', 'filter.role');
    });
});

describe('create', function () {
    it('creates a staf account that can log in and only sees its branch', function () {
        $response = $this->super->post('/api/v1/admin/admins', adminAccountPayload(['email' => 'Sari@Example.test']))
            ->assertCreated()
            ->assertJsonPath('data.email', 'sari@example.test')
            ->assertJsonPath('data.role', 'staff')
            ->assertJsonPath('data.branch.id', $this->branch->id);
        expect($response->getContent())->not->toContain('rahasia123');

        $log = AuditLog::query()->where('action', 'admin.admin.created')->sole();
        expect($log->changes)->toBe(['role' => [null, 'staff'], 'branch_id' => [null, $this->branch->id], 'is_active' => [null, true]])
            ->and(json_encode($log->changes))->not->toContain('rahasia');

        $staff = new Browser($this);
        $staff->post('/api/v1/admin/auth/login', ['email' => 'sari@example.test', 'password' => 'rahasia123'])->assertOk();
        $staff->get('/api/v1/admin/me')->assertOk()->assertJsonPath('data.branch.id', $this->branch->id);
        $staff->get('/api/v1/admin/admins')->assertForbidden();
    });

    it('validates role, branch, email and password', function () {
        $this->super->post('/api/v1/admin/admins', adminAccountPayload(['branch_id' => null]))
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'branch_id');
        $this->super->post('/api/v1/admin/admins', adminAccountPayload(['role' => 'super_admin']))
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'branch_id');
        $this->super->post('/api/v1/admin/admins', adminAccountPayload(['email' => strtoupper($this->superAdmin->email)]))
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'email');
        $this->super->post('/api/v1/admin/admins', adminAccountPayload(['password' => 'pendek', 'password_confirmation' => 'pendek']))
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'password');
        $this->super->post('/api/v1/admin/admins', adminAccountPayload(['password' => 'tanpaangka', 'password_confirmation' => 'tanpaangka']))
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'password');
        $this->super->post('/api/v1/admin/admins', adminAccountPayload(['email' => 'a1b2c3d4@x.test', 'password' => 'a1b2c3d4@x.test', 'password_confirmation' => 'a1b2c3d4@x.test']))
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'password');
        $this->super->post('/api/v1/admin/admins', adminAccountPayload(['branch_id' => 999999]))
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'branch_id');

        $this->super->post('/api/v1/admin/admins', adminAccountPayload(['role' => 'super_admin', 'branch_id' => null]))
            ->assertCreated()->assertJsonPath('data.branch', null);
    });

    it('allows the email of a deleted admin again', function () {
        Admin::factory()->staff($this->branch)->create(['email' => 'sari@example.test'])->delete();

        $this->super->post('/api/v1/admin/admins', adminAccountPayload())->assertCreated();
    });
});

describe('update and delete', function () {
    it('demotes another super admin, audited, and the demoted admin loses super admin access', function () {
        $other = Admin::factory()->superAdmin()->create(['password' => 'rahasia123']);
        $otherBrowser = AdminBrowsers::login($this, $other);

        adminAccountPatch($this->super, $other, ['role' => 'staff', 'branch_id' => $this->branch->id])
            ->assertOk()
            ->assertJsonPath('data.role', 'staff')
            ->assertJsonPath('data.branch.id', $this->branch->id);

        $log = AuditLog::query()->where('action', 'admin.admin.updated')->sole();
        expect($log->changes['role'])->toBe(['super_admin', 'staff'])
            ->and($log->changes['branch_id'])->toBe([null, $this->branch->id]);

        $otherBrowser->get('/api/v1/admin/admins')->assertForbidden();
        $otherBrowser->get('/api/v1/admin/customers')->assertOk();
    });

    it('promotes staf to super admin and clears the branch', function () {
        $staff = Admin::factory()->staff($this->branch)->create();

        adminAccountPatch($this->super, $staff, ['role' => 'super_admin'])
            ->assertOk()
            ->assertJsonPath('data.branch', null);
        expect($staff->refresh()->role)->toBe(AdminRole::SuperAdmin);
    });

    it('changes the password, audits it hidden, and rejects a stale version', function () {
        $staff = Admin::factory()->staff($this->branch)->create(['password' => 'rahasia123']);

        adminAccountPatch($this->super, $staff, ['password' => 'baru12345', 'password_confirmation' => 'baru12345'])->assertOk();
        expect(Hash::check('baru12345', $staff->refresh()->getAuthPassword()))->toBeTrue();
        $log = AuditLog::query()->where('action', 'admin.admin.updated')->sole();
        expect($log->changes)->toBe(['password' => ['•', '•']]);

        adminAccountPatch($this->super, $staff, ['name' => 'Tanpa Sandi', 'password' => ''])->assertOk();
        expect(Hash::check('baru12345', $staff->refresh()->getAuthPassword()))->toBeTrue();

        $this->super->json('PATCH', "/api/v1/admin/admins/{$staff->id}", ['name' => 'Basi', 'version' => 1])
            ->assertStatus(409)
            ->assertJsonPath('errors.0.code', 'version_conflict');
    });

    it('signs out a deactivated admin with 403 and a deleted admin with 401', function () {
        $staff = Admin::factory()->staff($this->branch)->create(['password' => 'rahasia123']);
        $staffBrowser = AdminBrowsers::login($this, $staff);
        $other = Admin::factory()->staff($this->branch)->create(['password' => 'rahasia123']);
        $otherBrowser = AdminBrowsers::login($this, $other);

        adminAccountPatch($this->super, $staff, ['is_active' => false])->assertOk()->assertJsonPath('data.is_active', false);
        $staffBrowser->get('/api/v1/admin/me')->assertForbidden()->assertJsonPath('errors.0.code', 'account_blocked');

        $this->super->json('DELETE', "/api/v1/admin/admins/{$other->id}")->assertOk();
        expect($other->refresh()->trashed())->toBeTrue()
            ->and(AuditLog::query()->where('action', 'admin.admin.deleted')->count())->toBe(1);
        $otherBrowser->get('/api/v1/admin/me')->assertUnauthorized();
        $this->super->json('DELETE', "/api/v1/admin/admins/{$other->id}")->assertNotFound();
    });
});

describe('guards', function () {
    it('refuses to demote, deactivate or delete yourself', function () {
        adminAccountPatch($this->super, $this->superAdmin, ['role' => 'staff', 'branch_id' => $this->branch->id])
            ->assertStatus(409)->assertJsonPath('errors.0.code', 'self_modification')
            ->assertJsonPath('message', 'Anda tidak bisa menurunkan peran, menonaktifkan, atau menghapus akun sendiri.');
        adminAccountPatch($this->super, $this->superAdmin, ['is_active' => false])
            ->assertStatus(409)->assertJsonPath('errors.0.code', 'self_modification');
        $this->super->json('DELETE', "/api/v1/admin/admins/{$this->superAdmin->id}")
            ->assertStatus(409)->assertJsonPath('errors.0.code', 'self_modification');

        $fresh = $this->superAdmin->refresh();
        expect($fresh->role)->toBe(AdminRole::SuperAdmin)->and($fresh->is_active)->toBeTrue()->and($fresh->trashed())->toBeFalse();
    });

    it('allows changing your own name', function () {
        adminAccountPatch($this->super, $this->superAdmin, ['name' => 'Nama Baru', 'role' => 'super_admin', 'is_active' => true])
            ->assertOk()->assertJsonPath('data.name', 'Nama Baru');
    });

    it('answers last_super_admin when the only active super admin would be removed by another path', function () {
        $only = $this->superAdmin;
        Admin::factory()->superAdmin()->create(['is_active' => false]);
        // Over HTTP the actor is always an active Super Admin, so this state only happens in a race
        // (the actor was deactivated meanwhile); the service decides on the locked rows.
        $actorAccount = Admin::factory()->superAdmin()->create(['is_active' => false]);

        $service = app(AdminAccounts::class);
        $request = Request::create('/');

        expect(fn () => $service->update($request, $actorAccount, $only, ['is_active' => false], 1))
            ->toThrow(AdminError::class, 'Minimal harus ada satu Super Admin aktif.');
        expect(fn () => $service->delete($request, $actorAccount, $only))
            ->toThrow(AdminError::class, 'Minimal harus ada satu Super Admin aktif.');
        expect(fn () => $service->update($request, $actorAccount, $only, ['role' => 'staff', 'branch_id' => $this->branch->id], 1))
            ->toThrow(AdminError::class);
        expect($only->refresh()->is_active)->toBeTrue()->and($only->role)->toBe(AdminRole::SuperAdmin);
    });
});

describe('authorization', function () {
    it('forbids staf and guests', function () {
        $staff = AdminBrowsers::staff($this, $staffAdmin, $this->branch);

        $staff->get('/api/v1/admin/admins')->assertForbidden();
        $staff->post('/api/v1/admin/admins', adminAccountPayload())->assertForbidden();
        $staff->json('PATCH', "/api/v1/admin/admins/{$this->superAdmin->id}", ['name' => 'X', 'version' => 1])->assertForbidden();
        $staff->json('DELETE', "/api/v1/admin/admins/{$this->superAdmin->id}")->assertForbidden();
        (new Browser($this))->get('/api/v1/admin/admins')->assertUnauthorized();
        $this->super->json('PATCH', '/api/v1/admin/admins/999999', ['name' => 'X Y', 'version' => 1])->assertNotFound();
    });
});
