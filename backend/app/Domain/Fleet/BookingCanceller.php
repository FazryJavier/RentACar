<?php

namespace App\Domain\Fleet;

use App\Domain\Admin\MasterData\MasterDataAudit;
use App\Domain\Booking\BookingStateMachine;
use App\Enums\ActorType;
use App\Enums\BookingStatus;
use App\Models\Admin;
use App\Models\Booking;
use Illuminate\Http\Request;

/**
 * Cancels a booking on behalf of an admin: status, reason, status history and audit.
 * Call inside the caller's transaction with the booking row locked.
 */
final class BookingCanceller
{
    public function __construct(
        private readonly MasterDataAudit $audit,
        private readonly BookingStateMachine $states,
    ) {}

    public function cancelByAdmin(Request $request, Booking $booking, Admin $admin, string $reason): void
    {
        $from = $booking->status;

        $this->states->transition($booking, BookingStatus::Cancelled, ActorType::Admin, $admin->id, $reason);

        $this->audit->record($request, $admin, 'booking', 'cancelled', $booking, [
            'status' => [$from->value, BookingStatus::Cancelled->value],
            'status_reason' => [null, $reason],
        ]);
    }
}
