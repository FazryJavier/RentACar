<?php

namespace App\Http\Requests\Admin\Users;

use App\Enums\AdminRole;
use App\Http\Requests\Customer\CustomerRules;
use App\Models\Admin;
use App\Rules\UniqueLowerName;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Create (POST) or update (PATCH) an admin account. Staf need a branch, Super Admins have none;
 * the password follows F-06 and is required only on create. On update, missing role and branch
 * fall back to the stored values so the role/branch rule is always checked.
 */
class AdminAccountRequest extends FormRequest
{
    public const EMAIL_TAKEN_MESSAGE = 'Email sudah dipakai admin lain';

    public const BRANCH_REQUIRED_MESSAGE = 'Cabang wajib dipilih untuk Staf';

    public const BRANCH_PROHIBITED_MESSAGE = 'Super Admin tidak terikat cabang';

    public function authorize(): bool
    {
        return true;
    }

    public function updating(): bool
    {
        return $this->isMethod('PATCH');
    }

    public function target(): ?Admin
    {
        $account = $this->route('account');

        return $account instanceof Admin ? $account : null;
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
        if ($this->input('password') === '' || $this->input('password') === null) {
            $data['password'] = null;
        }

        $target = $this->target();
        if ($target !== null && ! $this->has('role')) {
            $data['role'] = $target->role->value;
        }
        $role = $data['role'] ?? $this->input('role');
        if ($role === AdminRole::SuperAdmin->value && ! $this->has('branch_id')) {
            $data['branch_id'] = null;
        } elseif ($target !== null && ! $this->has('branch_id')) {
            $data['branch_id'] = $target->branch_id;
        }

        $this->merge($data);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $updating = $this->updating();
        $present = $updating ? 'sometimes' : 'required';

        return [
            'name' => [$present, ...CustomerRules::name()],
            'email' => [$present, 'bail', 'required', 'string', 'max:254', 'email:rfc', new UniqueLowerName('admins', self::EMAIL_TAKEN_MESSAGE, $this->target()?->id, 'email', true)],
            'password' => $updating
                ? ['nullable', 'string', 'min:8', 'max:72', 'regex:/[A-Za-z]/', 'regex:/\d/', 'confirmed']
                : CustomerRules::newPassword(null),
            'role' => ['required', Rule::enum(AdminRole::class)],
            'branch_id' => [
                'nullable',
                'integer',
                Rule::requiredIf(fn (): bool => $this->input('role') === AdminRole::Staff->value),
                Rule::prohibitedIf(fn (): bool => $this->input('role') === AdminRole::SuperAdmin->value),
                Rule::exists('branches', 'id'),
            ],
            'is_active' => ['sometimes', 'boolean'],
            'version' => [$updating ? 'required' : 'prohibited', 'integer', 'min:1'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            ...CustomerRules::messages(),
            'email.*' => CustomerRules::EMAIL_MESSAGE,
            'role.*' => 'Peran tidak dikenal',
            'branch_id.required' => self::BRANCH_REQUIRED_MESSAGE,
            'branch_id.prohibited' => self::BRANCH_PROHIBITED_MESSAGE,
            'branch_id.*' => 'Cabang tidak ditemukan',
            'is_active.*' => 'Status aktif tidak valid',
            'version.*' => 'Versi data wajib dikirim',
        ];
    }

    /**
     * The password must differ from the (new or stored) email.
     *
     * @return list<callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $password = $this->input('password');
                $email = $this->input('email', $this->target()?->email);
                if (is_string($password) && is_string($email) && mb_strtolower($password) === mb_strtolower($email)) {
                    $validator->errors()->add('password', CustomerRules::PASSWORD_SAME_AS_EMAIL_MESSAGE);
                }
            },
        ];
    }

    /** @return array<string, mixed> Validated account fields (password only when given). */
    public function values(): array
    {
        $data = $this->safe()->only(['name', 'email', 'role', 'branch_id', 'is_active']);
        if ($data['role'] ?? null) {
            $data['branch_id'] = $data['role'] === AdminRole::SuperAdmin->value ? null : ($data['branch_id'] ?? null);
        }

        $password = $this->validated('password');
        if (is_string($password) && $password !== '') {
            $data['password'] = $password;
        }

        return $data;
    }
}
