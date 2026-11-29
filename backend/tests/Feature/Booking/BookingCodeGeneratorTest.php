<?php

use App\Domain\Booking\BookingCodeGenerator;
use App\Http\Resources\Customer\BookingResource;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('uses the WIB date and four unambiguous characters', function () {
    // 30 Nov 2026 23:30 UTC is already 1 Dec in WIB.
    $code = app(BookingCodeGenerator::class)->generate(CarbonImmutable::parse('2026-11-30T23:30:00Z'));

    expect($code)->toMatch('/^RAC-261201-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}$/');
});

it('masks all but the last four characters of a license number', function () {
    expect(BookingResource::mask('123456789012'))->toBe('••••••••9012')
        ->and(BookingResource::mask('123'))->toBe('123');
});
