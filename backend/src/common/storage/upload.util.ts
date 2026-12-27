import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';
import { BadRequestException } from '@nestjs/common';

export const ALLOWED_FLOOR_PLAN_MIMES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/svg+xml': '.svg',
  'application/pdf': '.pdf',
};

export const ALLOWED_EVIDENCE_IMAGE_MIMES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export const ALLOWED_VOICE_MIMES: Record<string, string> = {
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/wav': '.wav',
};

function getUploadRoot(): string {
  return process.env.STORAGE_LOCAL_PATH ?? path.resolve(process.cwd(), 'uploads');
}

function validateMagicBytes(mime: string, buffer: Buffer): void {
  if (buffer.length < 4) {
    throw new BadRequestException('Uploaded file is empty or corrupted.');
  }
  if (mime === 'image/png' && !buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) {
    throw new BadRequestException('File signature does not match PNG.');
  }
  if (mime === 'image/jpeg' && !(buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)) {
    throw new BadRequestException('File signature does not match JPEG.');
  }
  if (mime === 'application/pdf' && buffer.subarray(0, 4).toString('ascii') !== '%PDF') {
    throw new BadRequestException('File signature does not match PDF.');
  }
  if (mime === 'image/svg+xml') {
    const head = buffer.subarray(0, 512).toString('utf8').toLowerCase();
    if (!head.includes('<svg')) {
      throw new BadRequestException('Uploaded SVG file is missing <svg> root element.');
    }
    if (head.includes('<script')) {
      throw new BadRequestException('Active <script> tags are not allowed inside SVG floor plans.');
    }
  }
}

export async function saveTenantUpload(params: {
  tenantId: string;
  category: 'floor-plans' | 'patrol-photos' | 'incident-photos' | 'incident-audio';
  mimeType: string;
  buffer: Buffer;
  allowedMimes: Record<string, string>;
  maxSizeBytes?: number;
}): Promise<{ publicUrl: string; diskPath: string; sizeBytes: number }> {
  const ext = params.allowedMimes[params.mimeType];
  if (!ext) {
    throw new BadRequestException(`Unsupported file MIME type: ${params.mimeType}`);
  }
  const maxBytes = params.maxSizeBytes ?? Number(process.env.MAX_UPLOAD_SIZE_MB ?? 15) * 1024 * 1024;
  if (params.buffer.length > maxBytes) {
    throw new BadRequestException(`File exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024)}MB).`);
  }

  validateMagicBytes(params.mimeType, params.buffer);

  // Strict tenant-scoped directory isolation preventing path traversal
  const safeTenantId = params.tenantId.replace(/[^a-zA-Z0-9-]/g, '');
  const filename = `${crypto.randomUUID()}${ext}`;
  const targetDir = path.join(getUploadRoot(), safeTenantId, params.category);
  await fs.mkdir(targetDir, { recursive: true });
  const diskPath = path.join(targetDir, filename);
  await fs.writeFile(diskPath, params.buffer);

  return {
    publicUrl: `/uploads/${safeTenantId}/${params.category}/${filename}`,
    diskPath,
    sizeBytes: params.buffer.length,
  };
}

/**
 * Decodes and saves a base64-encoded watermarked live photo (JPEG/PNG/WebP).
 */
export async function saveBase64PatrolPhoto(
  tenantId: string,
  dataUrlOrBase64: string,
): Promise<string> {
  let mimeType = 'image/jpeg';
  let rawBase64 = dataUrlOrBase64.trim();

  const dataUrlMatch = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(rawBase64);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1];
    rawBase64 = dataUrlMatch[2];
  }

  const buffer = Buffer.from(rawBase64, 'base64');
  const saved = await saveTenantUpload({
    tenantId,
    category: 'patrol-photos',
    mimeType,
    buffer,
    allowedMimes: ALLOWED_EVIDENCE_IMAGE_MIMES,
    maxSizeBytes: 5 * 1024 * 1024,
  });
  return saved.publicUrl;
}
