<?php

use App\Support\Audit\AuditSanitizer;
use App\Support\Masking;

it('masks phones to the first 4 and last 3 characters', function (?string $value, ?string $masked) {
    expect(Masking::phone($value))->toBe($masked);
})->with([
    'full number' => ['6281234567890', '6281••••••890'],
    'eight characters' => ['62812345', '6281•345'],
    'seven characters' => ['6281234', '•••••••'],
    'placeholder' => ['-', '•'],
    'empty' => ['', ''],
    'null' => [null, null],
]);

it('masks licences to the last 4 characters', function (?string $value, ?string $masked) {
    expect(Masking::license($value))->toBe($masked);
})->with([
    'twelve' => ['123456789012', '••••••••9012'],
    'four' => ['AB12', 'AB12'],
    'short' => ['A1', 'A1'],
    'empty' => ['', null],
    'null' => [null, null],
]);

it('hides values under secret keys at any depth and keeps the rest', function () {
    $clean = AuditSanitizer::clean([
        'name' => ['Lama', 'Baru'],
        'license_number' => ['123456789012', '998877665544'],
        'nested' => ['Password' => 'rahasia', 'token' => ['a' => 'b'], 'ok' => 1],
        'renter_license_number' => null,
    ]);

    expect($clean)->toBe([
        'name' => ['Lama', 'Baru'],
        'license_number' => ['•', '•'],
        'nested' => ['Password' => '•', 'token' => ['a' => '•'], 'ok' => 1],
        'renter_license_number' => '•',
    ])->and(AuditSanitizer::clean(null))->toBeNull();
});
