import crypto from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { POST_IMAGE_MAX_BYTES } from '@amhuman/shared';
import { AppError } from './errors';

const POST_IMAGE_DIR = path.resolve(process.cwd(), process.env.POST_IMAGE_DIR ?? 'uploads/posts');

const MIME_TO_EXTENSION = new Map<string, string>([
    ['image/jpeg', 'jpg'],
    ['image/png', 'png'],
    ['image/webp', 'webp'],
]);

const DATA_URL_PREFIX = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/;
const BASE64_PAYLOAD = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

async function ensurePostImageDirectory(): Promise<void> {
    await fs.mkdir(POST_IMAGE_DIR, { recursive: true });
}

function getExtensionForMimeType(mimeType: string): string {
    const extension = MIME_TO_EXTENSION.get(mimeType.toLowerCase());
    if (!extension) {
        throw new AppError('Post image must be a JPEG, PNG, or WebP file', 415);
    }
    return extension;
}

function validateImageBuffer(buffer: Buffer): void {
    if (buffer.length === 0) {
        throw new AppError('Post image cannot be empty', 400);
    }

    if (buffer.length > POST_IMAGE_MAX_BYTES) {
        throw new AppError('Post image exceeds the 2MB size limit', 413);
    }
}

export function getPostImageRootDirectory(): string {
    return POST_IMAGE_DIR;
}

export async function savePostImageBuffer(buffer: Buffer, mimeType: string): Promise<string> {
    validateImageBuffer(buffer);
    const extension = getExtensionForMimeType(mimeType);
    await ensurePostImageDirectory();

    const filename = `${crypto.randomUUID()}.${extension}`;
    const filepath = path.join(POST_IMAGE_DIR, filename);
    await fs.writeFile(filepath, buffer);

    return `/uploads/posts/${filename}`;
}

export async function savePostImageBase64(imageBase64: string): Promise<string> {
    const trimmed = imageBase64.trim();
    const match = DATA_URL_PREFIX.exec(trimmed);

    if (!match) {
        throw new AppError('imageBase64 must be a data URL for a JPEG, PNG, or WebP image', 400);
    }

    const [, mimeType, encoded] = match;
    if (!BASE64_PAYLOAD.test(encoded)) {
        throw new AppError('imageBase64 contains invalid base64 data', 400);
    }
    const buffer = Buffer.from(encoded, 'base64');
    return savePostImageBuffer(buffer, mimeType);
}
