<?php

namespace App\Http\Controllers\Api\V1\Admin\Users;

use App\Domain\Admin\MasterData\MasterDataAudit;
use App\Domain\Customer\Admin\CustomerAdminActions;
use App\Exceptions\ApiValidationException;
use App\Http\Controllers\Api\V1\Admin\MasterData\AdminController;
use App\Http\Requests\Admin\Bookings\ReasonRequest;
use App\Http\Requests\Admin\Users\UpdateCustomerRequest;
use App\Http\Requests\Customer\CustomerRules;
use App\Http\Resources\Admin\Users\CustomerPresenter;
use App\Models\Booking;
use App\Models\Customer;
use App\Support\ApiResponse;
use App\Support\Query\CollectionQuery;
use App\Support\Query\QuerySpec;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Customer accounts in the admin panel. Every admin may read (customers are not branch-scoped,
 * their rental history is); only Super Admin may change them (route middleware).
 */
final class CustomerController extends AdminController
{
    public const HISTORY_LIMIT = 50;

    public function __construct(
        private readonly CustomerAdminActions $actions,
        private readonly MasterDataAudit $audit,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $spec = new QuerySpec(
            audience: QuerySpec::AUDIENCE_ADMIN,
            sorts: ['name' => 'name', 'created_at' => 'created_at', 'last_login_at' => 'last_login_at'],
            defaultSort: '-created_at',
            searchColumns: ['name', 'email', 'phone'],
            filters: [
                'status' => function (Builder $query, mixed $value): void {
                    match ($value) {
                        'active' => $query->where('is_blocked', false),
                        'blocked' => $query->where('is_blocked', true),
                        default => throw ApiValidationException::single('filter.status', 'invalid', 'Status tidak dikenal.'),
                    };
                },
            ],
            tieBreakers: ['id'],
        );

        $page = CollectionQuery::fromRequest($request, $spec)->paginate(Customer::query()->withCount('bookings'));

        return ApiResponse::paginated(
            $page,
            array_map(static fn (Customer $customer): array => CustomerPresenter::listItem($customer), $page->items()),
            'Pelanggan berhasil diambil.',
        );
    }

    public function show(Request $request, Customer $customer): JsonResponse
    {
        return ApiResponse::ok($this->detail($request, $customer), 'Pelanggan berhasil diambil.');
    }

    public function revealLicense(Request $request, Customer $customer): JsonResponse
    {
        $this->audit->record($request, $this->admin($request), 'customer', 'license_revealed', $customer);

        return ApiResponse::ok(['license_number' => $customer->license_number], 'Nomor SIM ditampilkan.');
    }

    public function update(UpdateCustomerRequest $request, Customer $customer): JsonResponse
    {
        try {
            $customer = $this->actions->update($request, $this->admin($request), $customer, $request->values(), $request->integer('version'));
        } catch (UniqueConstraintViolationException $exception) {
            if (str_contains($exception->getMessage(), 'customers_email_lower_unique')) {
                throw ValidationException::withMessages(['email' => CustomerRules::EMAIL_TAKEN_MESSAGE]);
            }

            throw $exception;
        }

        return ApiResponse::ok($this->detail($request, $customer), 'Data pelanggan disimpan.');
    }

    public function block(ReasonRequest $request, Customer $customer): JsonResponse
    {
        $customer = $this->actions->block($request, $this->admin($request), $customer, $request->reason());

        return ApiResponse::ok($this->detail($request, $customer), 'Pelanggan diblokir.');
    }

    public function unblock(Request $request, Customer $customer): JsonResponse
    {
        $customer = $this->actions->unblock($request, $this->admin($request), $customer);

        return ApiResponse::ok($this->detail($request, $customer), 'Pelanggan diaktifkan kembali.');
    }

    public function destroy(Request $request, Customer $customer): JsonResponse
    {
        $this->actions->delete($request, $this->admin($request), $customer);

        return ApiResponse::ok(null, 'Pelanggan dihapus dan datanya dianonimkan.');
    }

    /** @return array<string, mixed> */
    private function detail(Request $request, Customer $customer): array
    {
        $history = Booking::query()->visibleTo($this->admin($request))->where('bookings.customer_id', $customer->id);
        $bookings = (clone $history)
            ->with(['car' => fn ($query) => $query->withTrashed(), 'car.brand', 'branch'])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(self::HISTORY_LIMIT)
            ->get();

        return CustomerPresenter::detail($customer, $bookings, $history->count());
    }
}
