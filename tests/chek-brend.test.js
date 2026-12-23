import { describe, it, expect } from 'vitest';
import { renderReceiptHtml } from '../backend/routes/cashier.js';

const base = { receipt_number: 1, clinic_name: 'Sinov', patient_name: 'Bemor', amount: 1000, method: 'Naqd', items: [] };

describe('chek: ijtimoiy tarmoqlar', () => {
  it('kiritilgan bo\'lsa chek ostida chiqadi va xavfsiz yoziladi', () => {
    expect(renderReceiptHtml({ ...base, clinic_socials: '@oqtosh_klinika' })).toContain('@oqtosh_klinika');
    expect(renderReceiptHtml({ ...base, clinic_socials: '<b>x' })).not.toContain('<b>x');
  });
});
