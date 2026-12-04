<?php

namespace App\Http\Controllers\Api\V1\Admin\Users;

use App\Domain\Admin\AdminAccounts;
use App\Enums\AdminRole;
use App\Exceptions\ApiValidationException;
use App\Http\Controllers\Api\V1\Admin\MasterData\AdminController;
use App\Http\Requests\Admin\Users\AdminAccountRequest;
use App\Http\Resources\Admin\Users\AdminAccountPresenter;
use App\Models\Admin;
use App\Support\ApiResponse;
use App\Support\Query\CollectionQuery;
use App\Support\Query\QuerySpec;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** Admin accounts (Super Admin only, route middleware). */
final class AdminAccountController extends AdminController
{
    public function __construct(private readonly AdminAccounts $accounts) {}

    public function index(Request $request): JsonResponse
    {
        $viewer = $this->admin($request);
        $spec = new QuerySpec(
            audience: QuerySpec::AUDIENCE_ADMIN,
            sorts: ['name' => 'name', 'created_at' => 'created_at', 'last_login_at' => 'last_login_at'],
            defaultSort: 'name',
            searchColumns: ['name', 'email'],
            filters: [
                'role' => function (Builder $query, mixed $value): void {
                    $role = is_string($value) ? AdminRole::tryFrom($value) : null;
                    if ($role === null) {
                        throw ApiValidationException::single('filter.role', 'invalid', 'Peran tidak dikenal.');
                    }
                    $query->where('role', $role->value);
                },
                'branch_id' => function (Builder $query, mixed $value): void {
                    if (! is_string($value) || ! ctype_digit($value)) {
                        throw ApiValidationException::single('filter.branch_id', 'invalid', 'Cabang tidak valid.');
                    }
                    $query->where('branch_id', (int) $value);
                },
                'is_active' => function (Builder $query, mixed $value): void {
                    $flag = filter_var($value, FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE);
                    if ($flag === null) {
                        throw ApiValidationException::single('filter.is_active', 'invalid', 'Status aktif tidak valid.');
                    }
                    $query->where('is_active', $flag);
                },
            ],
            tieBreakers: ['id'],
        );

        $page = CollectionQuery::fromRequest($request, $spec)->paginate(Admin::query()->with('branch'));

        return ApiResponse::paginated(
            $page,
            array_map(static fn (Admin $admin): array => AdminAccountPresenter::item($admin, $viewer), $page->items()),
            'Akun admin berhasil diambil.',
        );
    }

    public function store(AdminAccountRequest $request): JsonResponse
    {
        $actor = $this->admin($request);
        $admin = $this->guardUniqueEmail(fn (): Admin => $this->accounts->create($request, $actor, $request->values()));

        return ApiResponse::created(AdminAccountPresenter::item($admin->refresh()->load('branch'), $actor), 'Akun admin dibuat.');
    }

    public function update(AdminAccountRequest $request, Admin $account): JsonResponse
    {
        $actor = $this->admin($request);
        $admin = $this->guardUniqueEmail(fn (): Admin => $this->accounts->update($request, $actor, $account, $request->values(), $request->integer('version')));

        return ApiResponse::ok(AdminAccountPresenter::item($admin->load('branch'), $actor), 'Akun admin disimpan.');
    }

    public function destroy(Request $request, Admin $account): JsonResponse
    {
        $this->accounts->delete($request, $this->admin($request), $account);

        return ApiResponse::ok(null, 'Akun admin dihapus.');
    }

    /**
     * @param  callable(): Admin  $write
     */
    private function guardUniqueEmail(callable $write): Admin
    {
        try {
            return $write();
        } catch (UniqueConstraintViolationException $exception) {
            if (str_contains($exception->getMessage(), 'admins_email_lower_unique')) {
                throw ValidationException::withMessages(['email' => AdminAccountRequest::EMAIL_TAKEN_MESSAGE]);
            }

            throw $exception;
        }
    }
}
