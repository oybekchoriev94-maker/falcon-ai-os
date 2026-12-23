// Fayl yuklagandan keyin tenant konteksti saqlanishi kerak (aks holda RLS bo'sh natija qaytaradi).
import { describe, it, expect } from 'vitest';
import express from 'express';
import multer from 'multer';
import request from 'supertest';
import { bindTenantDbContext, getTenantDbContext, keepUploadContext } from '../backend/request-tenant-context.js';

describe('keepUploadContext', () => {
  it('multipart so\'rovdan keyin handler o\'z klinikasi kontekstida ishlaydi', async () => {
    const upload = keepUploadContext(multer({ storage: multer.memoryStorage() }));
    const app = express();
    app.post('/x', (req, res, next) => bindTenantDbContext('t1', res, next), upload.single('audio'),
      (req, res) => res.json({ tenant: getTenantDbContext(), size: req.file.size }));
    const r = await request(app).post('/x').attach('audio', Buffer.alloc(1000), 'a.webm');
    expect(r.body).toEqual({ tenant: 't1', size: 1000 });
  });
});
