<?php

namespace Database\Seeders\Demo;

use Illuminate\Http\UploadedFile;
use RuntimeException;

/**
 * Demo photos and 3D models listed in `manifest.json` (see the README next to it). Entries in
 * the optional, git-ignored `private/manifest.json` replace public entries of the same kind and car.
 */
final class DemoAssets
{
    public const LICENSES = [
        'CC0-1.0', 'CC-BY-2.0', 'CC-BY-3.0', 'CC-BY-4.0', 'CC-BY-SA-2.0', 'CC-BY-SA-3.0', 'CC-BY-SA-4.0',
    ];

    public const KINDS = ['photo', 'model', 'poster', 'condition_photo'];

    private const MIME = ['jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'glb' => 'model/gltf-binary'];

    /** @var array<string, array<string, mixed>> keyed by "kind:car" for photo/model/condition_photo, "poster:file" for posters */
    private array $entries = [];

    public function __construct(private readonly string $directory)
    {
        $this->load($directory, required: true);
        $this->load($directory.DIRECTORY_SEPARATOR.'private', required: false);
    }

    public static function defaultDirectory(): string
    {
        $configured = config('seeding.demo_assets_path');

        return is_string($configured) && trim($configured) !== '' ? $configured : database_path('seeders/assets');
    }

    /**
     * Reads and checks a manifest.
     *
     * @return list<array<string, mixed>>
     */
    public static function readManifest(string $directory): array
    {
        $path = $directory.DIRECTORY_SEPARATOR.'manifest.json';
        $decoded = json_decode((string) file_get_contents($path), true, 16, JSON_THROW_ON_ERROR);
        if (! is_array($decoded) || ! is_array($decoded['assets'] ?? null)) {
            throw new RuntimeException("Demo asset manifest {$path} has no \"assets\" list.");
        }

        $entries = [];
        foreach ($decoded['assets'] as $index => $entry) {
            if (! is_array($entry)) {
                throw new RuntimeException("Demo asset #{$index} in {$path} is not an object.");
            }
            foreach (['file', 'kind', 'car', 'title', 'author', 'source_url', 'license'] as $field) {
                if (! is_string($entry[$field] ?? null) || trim($entry[$field]) === '') {
                    throw new RuntimeException("Demo asset #{$index} in {$path} is missing \"{$field}\".");
                }
            }
            $file = $entry['file'];
            if (basename($file) !== $file || ! is_file($directory.DIRECTORY_SEPARATOR.$file)) {
                throw new RuntimeException("Demo asset file {$file} listed in {$path} does not exist.");
            }
            if (! in_array($entry['kind'], self::KINDS, true)) {
                throw new RuntimeException("Demo asset {$file} has an unknown kind \"{$entry['kind']}\".");
            }
            if (! in_array($entry['license'], self::LICENSES, true)) {
                throw new RuntimeException("Demo asset {$file} has a licence that is not allowed: {$entry['license']}.");
            }
            $entries[] = [...$entry, 'path' => $directory.DIRECTORY_SEPARATOR.$file];
        }

        return $entries;
    }

    /** @return array<string, mixed>|null */
    public function photo(string $car): ?array
    {
        return $this->entries["photo:{$car}"] ?? null;
    }

    /** @return array<string, mixed>|null */
    public function model(string $car): ?array
    {
        return $this->entries["model:{$car}"] ?? null;
    }

    /** @return array<string, mixed>|null */
    public function conditionPhoto(string $car): ?array
    {
        return $this->entries["condition_photo:{$car}"] ?? null;
    }

    /** @return array<string, mixed>|null */
    public function poster(string $file): ?array
    {
        return $this->entries["poster:{$file}"] ?? null;
    }

    /** @param array<string, mixed> $entry */
    public static function upload(array $entry): UploadedFile
    {
        $path = (string) $entry['path'];
        $extension = strtolower(pathinfo($path, PATHINFO_EXTENSION));

        return new UploadedFile($path, basename($path), self::MIME[$extension] ?? 'application/octet-stream', null, true);
    }

    /**
     * The credit stored with a model, as `CarModelStore::save()` expects it.
     *
     * @param  array<string, mixed>  $entry
     * @return array{source_name: string, source_url: ?string, license: string, is_illustrative: bool}
     */
    public static function credit(array $entry): array
    {
        return [
            'source_name' => (string) $entry['author'],
            'source_url' => (string) $entry['source_url'],
            'license' => (string) $entry['license'],
            'is_illustrative' => true,
        ];
    }

    private function load(string $directory, bool $required): void
    {
        if (! is_file($directory.DIRECTORY_SEPARATOR.'manifest.json')) {
            if ($required) {
                throw new RuntimeException("Demo asset manifest not found in {$directory}.");
            }

            return;
        }

        foreach (self::readManifest($directory) as $entry) {
            $key = $entry['kind'] === 'poster' ? "poster:{$entry['file']}" : "{$entry['kind']}:{$entry['car']}";
            $this->entries[$key] = $entry;
        }
    }

    public function directory(): string
    {
        return $this->directory;
    }
}
