<?php

namespace App\Http\Requests\Customer;

use App\Domain\Booking\CreateBookingInput;
use App\Domain\Customer\PhoneNumber;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Checkout data. The customer always comes from the session;
 * a `customer_id` in the body is never read.
 */
class CreateBookingRequest extends FormRequest
{
    public const KEY_FIELD = 'Idempotency-Key';

    private const SLUG = 'regex:/^[a-z0-9][a-z0-9-]{0,159}$/';

    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $data = [self::KEY_FIELD => $this->header(self::KEY_FIELD)];

        if (is_string($this->input('renter_name'))) {
            $data['renter_name'] = preg_replace('/\s+/u', ' ', trim($this->input('renter_name')));
        }
        if (is_string($this->input('renter_phone'))) {
            $data['renter_phone'] = PhoneNumber::clean($this->input('renter_phone'));
        }
        if (is_string($this->input('renter_license_number'))) {
            $license = strtoupper((string) preg_replace('/[\s\-]/', '', $this->input('renter_license_number')));
            $data['renter_license_number'] = $license === '' ? null : $license;
        }
        if (is_string($this->input('notes'))) {
            $notes = trim($this->input('notes'));
            $data['notes'] = $notes === '' ? null : $notes;
        }

        $this->merge($data);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            self::KEY_FIELD => ['required', 'string', 'uuid'],
            'car' => ['required', 'string', self::SLUG],
            'branch' => ['required', 'string', self::SLUG],
            'pickup_at' => ['required', 'string', 'max:40'],
            'return_at' => ['required', 'string', 'max:40'],
            'renter_name' => ['bail', 'required', 'string', 'min:2', 'max:100', "regex:/^[\\pL\\s.,'\\-]+$/u"],
            'renter_phone' => CustomerRules::phone(),
            'renter_license_number' => ['nullable', 'string', 'regex:/^[A-Z0-9]{12,16}$/'],
            'notes' => ['nullable', 'string', 'max:500'],
            'terms_accepted' => ['accepted'],
            'price_token' => ['required', 'string', 'max:200'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            self::KEY_FIELD.'.*' => 'Header Idempotency-Key wajib berisi UUID.',
            'car.*' => 'Mobil tidak ditemukan',
            'branch.*' => 'Cabang tidak ditemukan',
            'pickup_at.*' => 'Waktu ambil wajib diisi',
            'return_at.*' => 'Waktu kembali wajib diisi',
            'renter_name.*' => CustomerRules::NAME_MESSAGE,
            'renter_phone.*' => CustomerRules::PHONE_MESSAGE,
            'renter_license_number.*' => CustomerRules::LICENSE_MESSAGE,
            'notes.*' => 'Catatan maksimal 500 karakter',
            'terms_accepted.*' => 'Setujui syarat & ketentuan untuk melanjutkan',
            'price_token.*' => 'Rincian harga wajib dimuat ulang',
        ];
    }

    public function idempotencyKey(): string
    {
        return strtolower((string) $this->validated(self::KEY_FIELD));
    }

    public function toInput(): CreateBookingInput
    {
        /** @var array<string, string|null> $data */
        $data = $this->validated();

        return new CreateBookingInput(
            car: (string) $data['car'],
            branch: (string) $data['branch'],
            pickupAt: (string) $data['pickup_at'],
            returnAt: (string) $data['return_at'],
            renterName: (string) $data['renter_name'],
            renterPhone: PhoneNumber::normalize((string) $data['renter_phone']),
            renterLicenseNumber: $data['renter_license_number'] ?? null,
            notes: $data['notes'] ?? null,
            priceToken: (string) $data['price_token'],
        );
    }
}
