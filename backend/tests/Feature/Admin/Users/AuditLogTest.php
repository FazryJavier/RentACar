<?php

use App\Enums\ActorType;
use App\Models\Admin;
use App\Models\AuditLog;
use App\Models\Branch;
use App\Models\CarPhoto;
use App\Models\Customer;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\AdminBrowsers;
use Tests\Support\Browser;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-03T01:00:00Z'));
    $this->super = AdminBrowsers::superAdmin($this, $this->superAdmin);
    AuditLog::query()->delete(); // drop the login rows written above, if any
});

/** @param array<string, mixed> $extra */
function auditLogRow(string $action, string $createdAtUtc, array $extra = []): AuditLog
{
    $log = AuditLog::factory()->create(['action' => $action, ...$extra]);
    $log->forceFill(['created_at' => CarbonImmutable::parse($createdAtUtc)])->save();

    return $log;
}

it('lists newest first with actor names and pagination', function () {
    $customer = Customer::factory()->create(['name' => 'Budi Santoso']);
    $first = auditLogRow('system.customer.anonymized', '2026-12-01T01:00:00Z');
    $second = auditLogRow('customer.profile.updated', '2026-12-02T01:00:00Z', [
        'actor_type' => ActorType::Customer, 'actor_id' => $customer->id,
    ]);
    $third = auditLogRow('admin.customer.blocked', '2026-12-02T01:00:00Z', [
        'actor_type' => ActorType::Admin, 'actor_id' => $this->superAdmin->id,
        'subject_type' => $customer->getMorphClass(), 'subject_id' => $customer->id,
        'changes' => ['is_blocked' => [false, true]], 'meta' => ['x' => 1], 'ip_address' => '203.0.113.10',
    ]);

    $response = $this->super->get('/api/v1/admin/audit-logs?per_page=10')->assertOk();

    expect($response->json('data.*.id'))->toBe([$third->id, $second->id, $first->id])
        ->and($response->json('meta.total'))->toBe(3)
        ->and($response->json('data.0'))->toBe([
            'id' => $third->id,
            'action' => 'admin.customer.blocked',
            'actor' => ['type' => 'admin', 'id' => $this->superAdmin->id, 'name' => $this->superAdmin->name],
            'subject' => ['type' => 'customer', 'id' => $customer->id],
            'changes' => ['is_blocked' => [false, true]],
            'meta' => ['x' => 1],
            'ip_address' => '203.0.113.10',
            'created_at' => '2026-12-02T01:00:00Z',
        ])
        ->and($response->json('data.1.actor.name'))->toBe('Budi Santoso')
        ->and($response->json('data.2.actor'))->toBe(['type' => 'system', 'id' => null, 'name' => null])
        ->and($response->json('data.2.subject'))->toBeNull();
});

it('exposes the subject as a short type, never the model class', function () {
    auditLogRow('admin.car.photo_deleted', '2026-12-02T01:00:00Z', [
        'subject_type' => CarPhoto::class, 'subject_id' => 7,
    ]);

    $this->super->get('/api/v1/admin/audit-logs')
        ->assertOk()
        ->assertJsonPath('data.0.subject', ['type' => 'car_photo', 'id' => 7]);
});

it('keeps the names of deleted actors', function () {
    $gone = Admin::factory()->staff(Branch::factory()->create())->create(['name' => 'Mantan Staf']);
    auditLogRow('admin.booking.cancelled', '2026-12-02T01:00:00Z', ['actor_type' => ActorType::Admin, 'actor_id' => $gone->id]);
    $gone->delete();

    expect($this->super->get('/api/v1/admin/audit-logs')->json('data.0.actor.name'))->toBe('Mantan Staf');
});

it('filters by action prefix, admin and actor type', function () {
    $other = Admin::factory()->superAdmin()->create();
    $mine = auditLogRow('admin.customer.blocked', '2026-12-02T01:00:00Z', ['actor_type' => ActorType::Admin, 'actor_id' => $this->superAdmin->id]);
    auditLogRow('admin.customer.updated', '2026-12-02T01:00:00Z', ['actor_type' => ActorType::Admin, 'actor_id' => $other->id]);
    auditLogRow('admin.customers_x', '2026-12-02T01:00:00Z', ['actor_type' => ActorType::Admin, 'actor_id' => $this->superAdmin->id]);
    auditLogRow('admin.brand.created', '2026-12-02T01:00:00Z', ['actor_type' => ActorType::Admin, 'actor_id' => $this->superAdmin->id]);
    $system = auditLogRow('system.customer.anonymized', '2026-12-02T01:00:00Z');

    expect($this->super->get("/api/v1/admin/audit-logs?filter[action]=admin.customer.&filter[admin_id]={$this->superAdmin->id}")->json('data.*.id'))->toBe([$mine->id])
        ->and($this->super->get('/api/v1/admin/audit-logs?filter[action]=admin.customer')->json('meta.total'))->toBe(3)
        ->and($this->super->get('/api/v1/admin/audit-logs?filter[action]=admin.customer_')->json('meta.total'))->toBe(0)
        ->and($this->super->get('/api/v1/admin/audit-logs?filter[actor_type]=system')->json('data.*.id'))->toBe([$system->id]);
});

it('filters whole WIB days', function () {
    // 00:30 WIB on 2 Dec.
    $row = auditLogRow('admin.customer.blocked', '2026-12-01T17:30:00Z');

    expect($this->super->get('/api/v1/admin/audit-logs?filter[from]=2026-12-02&filter[to]=2026-12-02')->json('data.*.id'))->toBe([$row->id])
        ->and($this->super->get('/api/v1/admin/audit-logs?filter[to]=2026-12-01')->json('meta.total'))->toBe(0)
        ->and($this->super->get('/api/v1/admin/audit-logs?filter[from]=2026-12-03')->json('meta.total'))->toBe(0);
});

it('rejects invalid filters with 422', function (string $query, string $field) {
    $this->super->get("/api/v1/admin/audit-logs?{$query}")
        ->assertUnprocessable()
        ->assertJsonPath('errors.0.field', $field);
})->with([
    ['filter[action]=admin%25', 'filter.action'],
    ['filter[action]=Admin.x', 'filter.action'],
    ['filter[actor_type]=robot', 'filter.actor_type'],
    ['filter[admin_id]=abc', 'filter.admin_id'],
    ['filter[from]=02-12-2026', 'filter.from'],
    ['filter[to]=2026-02-31', 'filter.to'],
]);

it('hides secret values in changes and meta', function () {
    auditLogRow('admin.customer.updated', '2026-12-02T01:00:00Z', [
        'changes' => ['license_number' => ['123456789012', '998877665544'], 'phone' => ['1', '2']],
        'meta' => ['token' => 'abc'],
    ]);

    $response = $this->super->get('/api/v1/admin/audit-logs')->assertOk();

    expect($response->json('data.0.changes'))->toEqual(['license_number' => ['•', '•'], 'phone' => ['1', '2']])
        ->and($response->json('data.0.meta'))->toBe(['token' => '•'])
        ->and($response->getContent())->not->toContain('123456789012');
});

it('is read-only and forbidden to staf and guests', function () {
    $staff = AdminBrowsers::staff($this, $staffAdmin, Branch::factory()->create());

    $staff->get('/api/v1/admin/audit-logs')->assertForbidden();
    (new Browser($this))->get('/api/v1/admin/audit-logs')->assertUnauthorized();
    $this->super->post('/api/v1/admin/audit-logs')->assertStatus(405);
});
