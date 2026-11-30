<?php

namespace App\Http\Controllers\Api\V1\Admin\Bookings;

use App\Domain\Booking\Admin\AdminBookingActions;
use App\Domain\Booking\Admin\BookingFlags;
use App\Domain\Booking\ExpireOverdueBookings;
use App\Enums\BookingStatus;
use App\Exceptions\ApiValidationException;
use App\Http\Controllers\Api\V1\Admin\MasterData\AdminController;
use App\Http\Requests\Admin\Bookings\CompleteRentalRequest;
use App\Http\Requests\Admin\Bookings\ReasonRequest;
use App\Http\Requests\Admin\Bookings\StartRentalRequest;
use App\Http\Resources\Admin\Bookings\AdminBookingPresenter;
use App\Models\Booking;
use App\Support\ApiResponse;
use App\Support\Query\CollectionQuery;
use App\Support\Query\QuerySpec;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Bookings in the admin panel; Staf only see their branch (others are 404). */
final class BookingController extends AdminController
{
    public function __construct(private readonly AdminBookingActions $actions) {}

    public function index(Request $request, ExpireOverdueBookings $expiry): JsonResponse
    {
        $admin = $this->admin($request);
        $expiry->all();

        $spec = new QuerySpec(
            audience: QuerySpec::AUDIENCE_ADMIN,
            sorts: ['pickup_at' => 'bookings.pickup_at', 'created_at' => 'bookings.created_at'],
            defaultSort: '-created_at',
            searchColumns: ['bookings.code', 'bookings.renter_name', 'customers.email'],
            filters: [
                'status' => function (Builder $query, mixed $value): void {
                    $statuses = is_array($value) ? $value : explode(',', (string) $value);
                    $valid = array_values(array_intersect($statuses, BookingStatus::values()));
                    if ($valid === []) {
                        throw ApiValidationException::single('filter.status', 'invalid', 'Status tidak dikenal.');
                    }
                    $query->whereIn('bookings.status', $valid);
                },
                'branch_id' => function (Builder $query, mixed $value) use ($admin): void {
                    if ($admin->isSuperAdmin() && is_numeric($value)) {
                        $query->where('bookings.branch_id', (int) $value);
                    }
                },
                'pickup_from' => fn (Builder $query, mixed $value) => $query->where('bookings.pickup_at', '>=', $this->wibDate($value, 'filter.pickup_from')),
                'pickup_to' => fn (Builder $query, mixed $value) => $query->where('bookings.pickup_at', '<', $this->wibDate($value, 'filter.pickup_to')->addDay()),
                'flag' => function (Builder $query, mixed $value): void {
                    if (! is_string($value) || ! in_array($value, BookingFlags::FLAGS, true)) {
                        throw ApiValidationException::single('filter.flag', 'invalid', 'Penanda tidak dikenal.');
                    }
                    BookingFlags::apply($query, $value);
                },
            ],
            tieBreakers: ['bookings.id'],
        );

        $query = Booking::query()
            ->visibleTo($admin)
            ->join('customers', 'customers.id', '=', 'bookings.customer_id')
            ->select('bookings.*')
            ->with(AdminBookingPresenter::relations());

        $page = CollectionQuery::fromRequest($request, $spec)->paginate($query);

        return ApiResponse::paginated(
            $page,
            array_map(static fn (Booking $booking): array => AdminBookingPresenter::listItem($booking), $page->items()),
            'Pemesanan berhasil diambil.',
        );
    }

    public function show(Request $request, int $booking): JsonResponse
    {
        return $this->detail(Booking::findVisibleOrFail($booking, $this->admin($request)), 'Pemesanan berhasil diambil.');
    }

    public function revealLicense(Request $request, int $booking): JsonResponse
    {
        $license = $this->actions->revealLicense($request, $this->admin($request), $booking);

        return ApiResponse::ok(['license_number' => $license], 'Nomor SIM ditampilkan.');
    }

    public function start(StartRentalRequest $request, int $booking): JsonResponse
    {
        $model = $this->actions->start($request, $this->admin($request), $booking, (int) $request->validated('odometer_start'));

        return $this->detail($model, 'Pemesanan ditandai berjalan.');
    }

    public function complete(CompleteRentalRequest $request, int $booking): JsonResponse
    {
        $model = $this->actions->complete(
            $request,
            $this->admin($request),
            $booking,
            (int) $request->validated('odometer_end'),
            (string) $request->validated('condition_notes'),
        );

        return $this->detail($model, 'Pemesanan ditandai selesai.');
    }

    public function cancel(ReasonRequest $request, int $booking): JsonResponse
    {
        return $this->detail($this->actions->cancel($request, $this->admin($request), $booking, $request->reason()), 'Pemesanan dibatalkan.');
    }

    public function reject(ReasonRequest $request, int $booking): JsonResponse
    {
        return $this->detail($this->actions->reject($request, $this->admin($request), $booking, $request->reason()), 'Pemesanan ditolak.');
    }

    private function detail(Booking $booking, string $message): JsonResponse
    {
        $booking->unsetRelations();

        return ApiResponse::ok(AdminBookingPresenter::detail($booking->refresh()), $message);
    }

    private function wibDate(mixed $value, string $field): CarbonImmutable
    {
        if (! is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) !== 1) {
            throw ApiValidationException::single($field, 'invalid_format', 'Tanggal harus berformat YYYY-MM-DD.');
        }

        return CarbonImmutable::createFromFormat('Y-m-d', $value, 'Asia/Jakarta')->startOfDay()->utc();
    }
}
