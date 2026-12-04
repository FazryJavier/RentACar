<?php

namespace App\Http\Requests\Admin\Users;

use App\Domain\Customer\PhoneNumber;
use App\Http\Requests\Customer\CustomerRules;
use App\Models\Customer;
use App\Rules\UniqueLowerName;
use Illuminate\Foundation\Http\FormRequest;

/** A Super Admin edits a customer's profile (same rules as the customer's own profile). */
class UpdateCustomerRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $data = [];

        if (is_string($this->input('name'))) {
            $data['name'] = trim($this->input('name'));
        }
        if ($this->has('email')) {
            $data['email'] = CustomerRules::normalizeEmail($this->input('email'));
        }
        if (is_string($this->input('phone'))) {
            $data['phone'] = PhoneNumber::clean($this->input('phone'));
        }
        if (is_string($this->input('address'))) {
            $address = trim($this->input('address'));
            $data['address'] = $address === '' ? null : $address;
        }
        if (is_string($this->input('license_number'))) {
            $license = strtoupper((string) preg_replace('/[\s\-]/', '', $this->input('license_number')));
            $data['license_number'] = $license === '' ? null : $license;
        }

        $this->merge($data);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $customer = $this->route('customer');
        $id = $customer instanceof Customer ? $customer->id : null;

        return [
            'name' => ['sometimes', ...CustomerRules::name()],
            'email' => ['sometimes', 'bail', 'required', 'string', 'max:254', 'email:rfc', new UniqueLowerName('customers', CustomerRules::EMAIL_TAKEN_MESSAGE, $id, 'email', true)],
            'phone' => ['sometimes', ...CustomerRules::phone()],
            'address' => ['sometimes', 'nullable', 'string', 'max:255'],
            'license_number' => ['sometimes', 'nullable', 'string', 'regex:/^[A-Z0-9]{12,16}$/'],
            'version' => ['required', 'integer', 'min:1'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            ...CustomerRules::messages(),
            'version.*' => 'Versi data wajib dikirim.',
        ];
    }

    /** @return array<string, mixed> */
    public function values(): array
    {
        $data = $this->safe()->only(['name', 'email', 'phone', 'address', 'license_number']);
        if (isset($data['phone']) && is_string($data['phone'])) {
            $data['phone'] = PhoneNumber::normalize($data['phone']);
        }

        return $data;
    }
}
