<?php

namespace App\Http\Controllers\Api\V1\Admin\Users;

use App\Enums\ActorType;
use App\Exceptions\ApiValidationException;
use App\Http\Controllers\Api\V1\Admin\MasterData\AdminController;
use App\Models\AuditLog;
use App\Support\ApiResponse;
use App\Support\Audit\AuditSanitizer;
use App\Support\Query\CollectionQuery;
use App\Support\Query\QuerySpec;
use App\Support\Query\WibDate;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** The audit log, read-only (Super Admin only, route middleware). Output is sanitised. */
final class AuditLogController extends AdminController
{
    public const ACTION_PATTERN = '/^[a-z_.]{1,60}$/';

    public function index(Request $request): JsonResponse
    {
        $spec = new QuerySpec(
            audience: QuerySpec::AUDIENCE_ADMIN,
            sorts: ['created_at' => 'audit_logs.created_at'],
            defaultSort: '-created_at',
            filters: [
                'action' => function (Builder $query, mixed $value): void {
                    if (! is_string($value) || preg_match(self::ACTION_PATTERN, $value) !== 1) {
                        throw ApiValidationException::single('filter.action', 'invalid', 'Aksi hanya boleh berisi huruf kecil, titik, dan garis bawah (maksimal 60).');
                    }
                    $query->where('audit_logs.action', 'like', str_replace('_', '\_', $value).'%');
                },
                'actor_type' => function (Builder $query, mixed $value): void {
                    $type = is_string($value) ? ActorType::tryFrom($value) : null;
                    if ($type === null) {
                        throw ApiValidationException::single('filter.actor_type', 'invalid', 'Jenis pelaku tidak dikenal.');
                    }
                    $query->where('audit_logs.actor_type', $type->value);
                },
                'admin_id' => function (Builder $query, mixed $value): void {
                    if (! is_string($value) || ! ctype_digit($value)) {
                        throw ApiValidationException::single('filter.admin_id', 'invalid', 'Admin tidak valid.');
                    }
                    $query->where('audit_logs.actor_type', ActorType::Admin->value)->where('audit_logs.actor_id', (int) $value);
                },
                'from' => fn (Builder $query, mixed $value) => $query->where('audit_logs.created_at', '>=', WibDate::startOfDay($value, 'filter.from')),
                'to' => fn (Builder $query, mixed $value) => $query->where('audit_logs.created_at', '<', WibDate::startOfDay($value, 'filter.to')->addDay()),
            ],
            tieBreakers: ['-audit_logs.id'],
        );

        $query = AuditLog::query()
            ->leftJoin('admins', function (JoinClause $join): void {
                $join->on('admins.id', '=', 'audit_logs.actor_id')->where('audit_logs.actor_type', ActorType::Admin->value);
            })
            ->leftJoin('customers', function (JoinClause $join): void {
                $join->on('customers.id', '=', 'audit_logs.actor_id')->where('audit_logs.actor_type', ActorType::Customer->value);
            })
            ->select('audit_logs.*')
            ->selectRaw('coalesce(admins.name, customers.name) as actor_name');

        $page = CollectionQuery::fromRequest($request, $spec)->paginate($query);

        return ApiResponse::paginated(
            $page,
            array_map(static fn (AuditLog $log): array => self::item($log), $page->items()),
            'Log audit berhasil diambil.',
        );
    }

    /** @return array<string, mixed> */
    private static function item(AuditLog $log): array
    {
        $actorName = $log->getAttribute('actor_name');

        return [
            'id' => $log->id,
            'action' => $log->action,
            'actor' => [
                'type' => $log->actor_type->value,
                'id' => $log->actor_id,
                'name' => is_string($actorName) ? $actorName : null,
            ],
            'subject' => $log->subject_type === null ? null : ['type' => self::subjectType($log->subject_type), 'id' => $log->subject_id],
            'changes' => AuditSanitizer::clean($log->changes),
            'meta' => AuditSanitizer::clean($log->meta),
            'ip_address' => $log->ip_address,
            'created_at' => $log->created_at->utc()->toIso8601ZuluString(),
        ];
    }

    /** Stored as the model class (`App\Models\CarPhoto`); the API exposes `car_photo`. */
    private static function subjectType(string $type): string
    {
        return Str::snake(class_basename($type));
    }
}
