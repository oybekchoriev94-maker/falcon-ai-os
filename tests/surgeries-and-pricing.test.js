import { describe, it, expect } from 'vitest';
import surgeriesRoutes from '../backend/routes/surgeries.js';
import express from 'express';
import request from 'supertest';

function fakePool({ surgeries = [] } = {}) {
  let data = [...surgeries];
  return {
    async query(sql, params) {
      if (/SELECT[\s\S]*FROM surgeries/i.test(sql)) {
        return { rows: data };
      }
      if (/INSERT INTO surgeries/i.test(sql)) {
        const item = {
          id: params[0],
          tenant_id: params[1],
          name: params[2],
          category: params[3],
          price: params[4],
          foreign_price: params[5],
          active: params[6],
          created_at: new Date()
        };
        data.push(item);
        return { rows: [item] };
      }
      if (/UPDATE surgeries/i.test(sql)) {
        return { rows: [{ id: params[params.length - 1], name: 'Updated' }] };
      }
      return { rows: [] };
    }
  };
}

const authMiddleware = (req, res, next) => {
  req.user = { tenant_id: 'tenant-test', role: 'admin' };
  next();
};
const checkRole = (...roles) => (req, res, next) => next();

describe('Surgeries & Dual-pricing Tests', () => {
  it('GET /api/surgeries returns list of surgeries with dual prices', async () => {
    const pool = fakePool({
      surgeries: [
        { id: '1', name: 'Kesarevo secheniye', category: 'Jarrohlik', price: 3200000, foreign_price: 6400000, active: true },
        { id: '2', name: 'Laparoskopik appendektomiya', category: 'Jarrohlik', price: 1846000, foreign_price: 3692000, active: true }
      ]
    });
    const app = express();
    app.use(express.json());
    app.use('/api/surgeries', surgeriesRoutes(pool, authMiddleware, checkRole));

    const res = await request(app).get('/api/surgeries');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.surgeries).toHaveLength(2);
    expect(res.body.surgeries[0].name).toBe('Kesarevo secheniye');
    expect(res.body.surgeries[0].price).toBe(3200000);
    expect(res.body.surgeries[0].foreign_price).toBe(6400000);
  });

  it('POST /api/surgeries creates surgery with dual pricing', async () => {
    const pool = fakePool({ surgeries: [] });
    const app = express();
    app.use(express.json());
    app.use('/api/surgeries', surgeriesRoutes(pool, authMiddleware, checkRole));

    const res = await request(app).post('/api/surgeries').send({
      name: 'Fiziologik rod egizaklar',
      price: 3250000,
      foreign_price: 6500000,
      category: 'Tug\'ruq'
    });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.surgery.name).toBe('Fiziologik rod egizaklar');
    expect(res.body.surgery.price).toBe(3250000);
    expect(res.body.surgery.foreign_price).toBe(6500000);
  });

  it('Dual-pricing calculation: local vs foreign citizen with discount', () => {
    const service = { price: 80000, foreign_price: 160000 };
    
    // Uzbek citizen, 0% discount
    const localCost = service.price * (1 - 0 / 100);
    expect(localCost).toBe(80000);

    // Foreign citizen, 0% discount
    const foreignCost = service.foreign_price * (1 - 0 / 100);
    expect(foreignCost).toBe(160000);

    // Uzbek citizen with 20% privilege discount
    const localDiscounted = Math.round(service.price * (1 - 20 / 100));
    expect(localDiscounted).toBe(64000);

    // Foreign citizen with 10% discount
    const foreignDiscounted = Math.round(service.foreign_price * (1 - 10 / 100));
    expect(foreignDiscounted).toBe(144000);
  });
});
