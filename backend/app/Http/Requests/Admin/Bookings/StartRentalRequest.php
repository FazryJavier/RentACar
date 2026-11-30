<?php

namespace App\Http\Requests\Admin\Bookings;

use Illuminate\Foundation\Http\FormRequest;

class StartRentalRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['odometer_start' => ['required', 'integer', 'min:0', 'max:2000000']];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['odometer_start.*' => 'Kilometer awal wajib diisi (0–2.000.000)'];
    }
}
