<?php

namespace App\Domain\Media;

use App\Domain\Booking\PaymentError;
use finfo;

/**
 * Accepts a payment proof only when its *content* is JPG, PNG or PDF (magic bytes and finfo
 * must agree) and at most 2 MB. Polyglots (an image that also carries a PDF/ZIP/HTML/PHP
 * payload, or an image that does not decode) and PDFs with active content are rejected.
 */
final class PaymentProofValidator
{
    public const MAX_BYTES = 2_097_152;

    private const SIGNATURES = [
        'image/jpeg' => "\xFF\xD8\xFF",
        'image/png' => "\x89PNG\r\n\x1A\n",
        'application/pdf' => '%PDF-',
    ];

    /** Payloads that must never appear inside an image. */
    private const IMAGE_FORBIDDEN = ['%PDF-', "PK\x03\x04", '<?php', '<script', '<html', '<svg'];

    /** PDF features that run code or open other content. */
    private const PDF_FORBIDDEN = ['/JavaScript', '/JS', '/Launch', '/EmbeddedFile', '/OpenAction', '/AA', '<?php', '<script'];

    /** Returns the detected MIME type. */
    public function validate(string $bytes): string
    {
        if (strlen($bytes) > self::MAX_BYTES) {
            throw PaymentError::fileTooLarge();
        }

        $mime = $this->detect($bytes);
        $finfo = (new finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
        if ($mime === null || $finfo !== $mime) {
            throw PaymentError::invalidFileType();
        }

        $mime === 'application/pdf' ? $this->checkPdf($bytes) : $this->checkImage($bytes, $mime);

        return $mime;
    }

    private function detect(string $bytes): ?string
    {
        foreach (self::SIGNATURES as $mime => $signature) {
            if (str_starts_with($bytes, $signature)) {
                return $mime;
            }
        }

        return null;
    }

    private function checkImage(string $bytes, string $mime): void
    {
        $info = @getimagesizefromstring($bytes);
        if ($info === false || $info['mime'] !== $mime) {
            throw PaymentError::invalidFileType();
        }

        $body = substr($bytes, 8);
        foreach (self::IMAGE_FORBIDDEN as $needle) {
            if (stripos($body, $needle) !== false) {
                throw PaymentError::invalidFileType();
            }
        }
    }

    private function checkPdf(string $bytes): void
    {
        foreach (self::PDF_FORBIDDEN as $needle) {
            // Name objects end at a delimiter: `/JS` must not match `/JSON`-like names.
            $pattern = str_starts_with($needle, '/')
                ? '#'.preg_quote($needle, '#').'(?![A-Za-z0-9])#'
                : '#'.preg_quote($needle, '#').'#i';
            if (preg_match($pattern, $bytes) === 1) {
                throw PaymentError::invalidFileType();
            }
        }
    }
}
