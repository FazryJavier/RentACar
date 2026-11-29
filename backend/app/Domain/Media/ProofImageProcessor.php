<?php

namespace App\Domain\Media;

use Intervention\Image\ImageManager;

/**
 * Re-encodes a proof image in its own format (JPEG → JPEG, PNG → PNG), auto-oriented and scaled
 * down to at most 2000 px. GD writes no EXIF/XMP/IPTC, so metadata such as GPS is removed.
 */
final class ProofImageProcessor
{
    public const MAX_SIDE = 2000;

    public const JPEG_QUALITY = 85;

    public function process(string $bytes, string $mime): string
    {
        ini_set('memory_limit', '512M');

        $image = ImageManager::gd(autoOrientation: true, decodeAnimation: false)->read($bytes);
        $image->scaleDown(width: self::MAX_SIDE, height: self::MAX_SIDE);

        return $mime === 'image/png'
            ? (string) $image->toPng()
            : (string) $image->toJpeg(quality: self::JPEG_QUALITY);
    }
}
