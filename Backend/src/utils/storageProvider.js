import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import { AppError } from './AppError.js';

export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]);

export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export function buildTenantStorageKey(tenantId, originalName = 'document.bin') {
  const ext = path.extname(originalName).toLowerCase().replace(/[^a-z0-9.]/g, '');
  const safeName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  return `${String(tenantId)}/${safeName}`;
}

class LocalStorageProvider {
  constructor() {
    this.name = 'local';
    this.rootDir = path.resolve(process.cwd(), process.env.LOCAL_UPLOAD_DIR || 'uploads/documents');
  }

  resolveSafePath(storageKey) {
    const cleanKey = String(storageKey).replace(/^\/+/, '');
    const target = path.resolve(this.rootDir, cleanKey);
    if (!target.startsWith(this.rootDir)) {
      throw new AppError('Invalid storage path', 400, 'INVALID_STORAGE_KEY');
    }
    return target;
  }

  async putObject({ storageKey, buffer }) {
    const targetPath = this.resolveSafePath(storageKey);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    await fs.promises.writeFile(targetPath, buffer);
    return { provider: this.name, storage_key: storageKey };
  }

  async getObjectBuffer(storageKey) {
    const targetPath = this.resolveSafePath(storageKey);
    if (!fs.existsSync(targetPath)) {
      throw new AppError('Stored document file not found', 404, 'FILE_NOT_FOUND');
    }
    return fs.promises.readFile(targetPath);
  }

  async deleteObject(storageKey) {
    if (!storageKey) return;
    const targetPath = this.resolveSafePath(storageKey);
    if (fs.existsSync(targetPath)) {
      await fs.promises.unlink(targetPath);
    }
  }
}

class S3StorageProvider {
  constructor() {
    this.name = 's3';
    this.bucket = process.env.AWS_S3_BUCKET;
    if (!this.bucket) {
      throw new AppError('AWS_S3_BUCKET is required when STORAGE_PROVIDER=s3', 500, 'STORAGE_MISCONFIGURED');
    }
    this.client = new S3Client({
      region: process.env.AWS_REGION || 'ap-south-1',
      ...(process.env.AWS_S3_ENDPOINT ? { endpoint: process.env.AWS_S3_ENDPOINT, forcePathStyle: true } : {}),
    });
  }

  async putObject({ storageKey, buffer, mimeType }) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: buffer,
        ContentType: mimeType || 'application/octet-stream',
        ServerSideEncryption: 'AES256',
      })
    );
    return { provider: this.name, storage_key: storageKey };
  }

  async getObjectBuffer(storageKey) {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      })
    );
    const chunks = [];
    for await (const chunk of res.Body) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  async deleteObject(storageKey) {
    if (!storageKey) return;
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      })
    );
  }
}

class GridFSStorageProvider {
  constructor() {
    this.name = 'gridfs';
    this.bucketName = process.env.GRIDFS_BUCKET || 'travel_document_files';
  }

  getBucket() {
    if (!mongoose.connection?.db) {
      throw new AppError('MongoDB connection is not ready for GridFS storage', 500, 'STORAGE_MISCONFIGURED');
    }
    return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
      bucketName: this.bucketName,
    });
  }

  async putObject({ storageKey, buffer, mimeType, metadata = {} }) {
    const bucket = this.getBucket();
    return new Promise((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(storageKey, {
        contentType: mimeType || 'application/octet-stream',
        metadata: {
          ...metadata,
          storageKey,
          mimeType: mimeType || 'application/octet-stream',
        },
      });
      uploadStream.on('error', reject);
      uploadStream.on('finish', () => {
        resolve({
          provider: this.name,
          storage_key: String(uploadStream.id),
        });
      });
      Readable.from(buffer).pipe(uploadStream);
    });
  }

  async getObjectBuffer(storageKey) {
    const bucket = this.getBucket();
    let fileId;
    try {
      fileId = new mongoose.Types.ObjectId(String(storageKey));
    } catch {
      throw new AppError('Invalid GridFS file identifier', 404, 'FILE_NOT_FOUND');
    }
    return new Promise((resolve, reject) => {
      const chunks = [];
      const downloadStream = bucket.openDownloadStream(fileId);
      downloadStream.on('data', (chunk) => chunks.push(chunk));
      downloadStream.on('error', (err) => {
        if (err?.code === 'ENOENT' || /FileNotFound/i.test(String(err?.message))) {
          reject(new AppError('Stored document file not found in database', 404, 'FILE_NOT_FOUND'));
        } else {
          reject(err);
        }
      });
      downloadStream.on('end', () => resolve(Buffer.concat(chunks)));
    });
  }

  async deleteObject(storageKey) {
    if (!storageKey) return;
    const bucket = this.getBucket();
    let fileId;
    try {
      fileId = new mongoose.Types.ObjectId(String(storageKey));
    } catch {
      return;
    }
    try {
      await bucket.delete(fileId);
    } catch (err) {
      if (!/FileNotFound/i.test(String(err?.message))) {
        throw err;
      }
    }
  }
}

export function getStorageProvider(providerOverride = null) {
  const mode = String(
    providerOverride || process.env.STORAGE_DRIVER || process.env.STORAGE_PROVIDER || 'gridfs'
  ).toLowerCase();
  if (mode === 's3') {
    return new S3StorageProvider();
  }
  if (mode === 'local') {
    return new LocalStorageProvider();
  }
  return new GridFSStorageProvider();
}
