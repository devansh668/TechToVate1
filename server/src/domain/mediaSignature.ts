/**
 * Pure domain magic-byte signature detector.
 * Inspects file magic bytes instead of trusting client Content-Type header (Page 14 / Page 20).
 */
export function detectImageMimeType(buffer: Buffer, originalName: string): string | null {
  if (buffer.length < 4) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  // SVG: text XML containing <svg and rejecting <script / executable handlers
  const ext = originalName.toLowerCase().split('.').pop();
  if (ext === 'svg') {
    const head = buffer.subarray(0, 4096).toString('utf8').trim();
    const lower = head.toLowerCase();
    if (
      (lower.startsWith('<svg') || lower.startsWith('<?xml')) &&
      lower.includes('<svg') &&
      !lower.includes('<script') &&
      !lower.includes('javascript:') &&
      !/on\w+\s*=/.test(lower)
    ) {
      return 'image/svg+xml';
    }
  }

  return null;
}
