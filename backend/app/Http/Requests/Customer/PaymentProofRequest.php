<?php

namespace App\Http\Requests\Customer;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Only checks that a file was sent: size and type are checked from the file content by
 * PaymentProofValidator, which answers 422 (too large) or 415 (wrong type).
 */
class PaymentProofRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['proof' => ['required', 'file']];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['proof.*' => 'Pilih file bukti transfer (JPG, PNG, atau PDF maksimal 2 MB)'];
    }
}
