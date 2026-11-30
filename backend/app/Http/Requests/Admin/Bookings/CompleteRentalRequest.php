<?php

namespace App\Http\Requests\Admin\Bookings;

use Illuminate\Foundation\Http\FormRequest;

class CompleteRentalRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('condition_notes'))) {
            $this->merge(['condition_notes' => trim($this->input('condition_notes'))]);
        }
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'odometer_end' => ['required', 'integer', 'min:0', 'max:2000000'],
            'condition_notes' => ['required', 'string', 'max:2000'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'odometer_end.*' => 'Kilometer akhir wajib diisi (0–2.000.000)',
            'condition_notes.*' => 'Catatan kondisi wajib diisi (maksimal 2000 karakter)',
        ];
    }
}
