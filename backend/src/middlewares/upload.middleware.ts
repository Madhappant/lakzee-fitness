import multer from 'multer';
import path from 'path';
import fs from 'fs';
import type { Request } from 'express';
import { v2 as cloudinary } from 'cloudinary';

// Ensure uploads directory exists for local fallback
const uploadDir = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

const sanitizeImageExt = (originalName: string, mimeType: string) => {
  const ext = path.extname(originalName).toLowerCase();
  if (ALLOWED_EXTENSIONS.has(ext)) return ext;
  if (mimeType === 'image/png') return '.png';
  if (mimeType === 'image/webp') return '.webp';
  if (mimeType === 'image/gif') return '.gif';
  return '.jpg';
};

/**
 * Minimal Multer StorageEngine streaming uploads directly to Cloudinary v2
 * without relying on unmaintained multer-storage-cloudinary (which pins cloudinary < 2).
 */
class CloudinaryStreamStorage implements multer.StorageEngine {
  _handleFile(
    _req: Request,
    file: Express.Multer.File,
    callback: (error?: unknown, info?: Partial<Express.Multer.File>) => void
  ): void {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: 'lakzee_profiles',
        allowed_formats: ['jpg', 'png', 'jpeg', 'webp'],
      },
      (error, result) => {
        if (error || !result) {
          callback(error || new Error('Cloudinary upload failed'));
          return;
        }
        callback(null, {
          path: result.secure_url,
          filename: result.public_id,
          size: result.bytes,
        });
      }
    );
    file.stream.pipe(uploadStream);
  }

  _removeFile(
    _req: Request,
    file: Express.Multer.File,
    callback: (error: Error | null) => void
  ): void {
    if (!file.filename) {
      callback(null);
      return;
    }
    cloudinary.uploader.destroy(file.filename, (err) => {
      callback(err instanceof Error ? err : null);
    });
  }
}

let storage: multer.StorageEngine;

if (process.env.CLOUDINARY_URL || (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET)) {
  if (process.env.CLOUDINARY_CLOUD_NAME) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  storage = new CloudinaryStreamStorage();
} else {
  // Fallback to local disk storage
  storage = multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
      const safeExt = sanitizeImageExt(file.originalname, file.mimetype);
      cb(null, file.fieldname + '-' + uniqueSuffix + safeExt);
    }
  });
}

const fileFilter = (req: any, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  if (ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type. Only JPEG, PNG, WebP, and GIF images are allowed.'));
  }
};

export const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter
});
