<?php

namespace App\Domain\Booking;

/** Validated checkout data (renter phone normalised to 62…, license upper-case). */
final readonly class CreateBookingInput
{
    public function __construct(
        public string $car,
        public string $branch,
        public string $pickupAt,
        public string $returnAt,
        public string $renterName,
        public string $renterPhone,
        public ?string $renterLicenseNumber,
        public ?string $notes,
        public string $priceToken,
    ) {}

    /** Canonical form for the idempotency hash: same data → same hash, whatever the key order. */
    public function canonical(): string
    {
        $fields = [
            'branch' => $this->branch,
            'car' => $this->car,
            'notes' => $this->notes,
            'pickup_at' => $this->pickupAt,
            'price_token' => $this->priceToken,
            'renter_license_number' => $this->renterLicenseNumber,
            'renter_name' => $this->renterName,
            'renter_phone' => $this->renterPhone,
            'return_at' => $this->returnAt,
        ];

        return json_encode($fields, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    public function hash(): string
    {
        return hash('sha256', $this->canonical());
    }
}
