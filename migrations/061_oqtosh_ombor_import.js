/**
 * Migratsiya 061: Oqtosh Klinikasi ombori (258 ta real yozuv) va operatsiya sarf normalari.
 *
 * MANBA: klinikaning ombor ro'yxati (258 qator) va talabnomalar:
 *   - Kesarcha kesish (PROTOCOL-CS-01), Tabiiy tug'ruq (PROTOCOL-ND-01) — tug'ruqxona,
 *   - Laparoskopiya (GYN-LAP-01), Laparotomiya (GYN-OPEN-01) — ginekologiya.
 * Ma'lumot: migrations/seed-data/oqtosh_ombor_258.json
 *
 * - Bir xil nomli qatorlar bitta tovarga birlashtiriladi, har bir qator alohida partiya
 *   (IMPORT-<SKU>) bo'ladi; cost_price = o'rtacha tortilgan narx. Yaroqlilik muddati manbada yo'q.
 * - Norma: operatsiya nomi bo'yicha `procedure_material_norms` (sarf FEFO bilan yechiladi).
 * Xavfsiz: tenant topilmasa o'tkazib yuboradi; takror ishga tushsa mavjudlarini o'zgartirmaydi.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TENANT_ID = '72c8cd62-c451-4f9b-af86-fb51777c2821';
const here = path.dirname(fileURLToPath(import.meta.url));

function loadData() {
  return JSON.parse(fs.readFileSync(path.join(here, 'seed-data', 'oqtosh_ombor_258.json'), 'utf8'));
}

async function findTenant(knex) {
  return knex('tenants')
    .where('id', TENANT_ID)
    .orWhereRaw("lower(name) = 'oqtosh klinikasi'")
    .first('id');
}

export async function up(knex) {
  if (!(await knex.schema.hasTable('inventory_items'))) return;
  const tenant = await findTenant(knex);
  if (!tenant) {
    console.log('[061] Oqtosh Klinikasi topilmadi, ombor yuklanmadi');
    return;
  }
  const { items, protocols } = loadData();
  const hasBarcode = await knex.schema.hasColumn('inventory_items', 'barcode');
  const idByIndex = [];
  let added = 0;

  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    const stock = it.lots.reduce((s, l) => s + Number(l.qty || 0), 0);
    const row = {
      tenant_id: tenant.id,
      name: it.name.slice(0, 255),
      sku: it.sku,
      category: it.category,
      unit: it.unit,
      current_stock: stock,
      cost_price: it.cost,
    };
    if (hasBarcode && it.barcode) row.barcode = it.barcode;
    const ins = await knex('inventory_items')
      .insert(row)
      .onConflict(['tenant_id', 'sku'])
      .ignore()
      .returning('id');
    let id;
    if (ins.length) {
      id = ins[0].id ?? ins[0];
      added++;
      const batches = it.lots
        .filter((l) => Number(l.qty) > 0)
        .map((l) => ({
          tenant_id: tenant.id,
          item_id: id,
          batch_number: `IMPORT-${l.sku}`,
          quantity: l.qty,
        }));
      if (batches.length) {
        await knex('inventory_batches').insert(batches).onConflict(['tenant_id', 'item_id', 'batch_number']).ignore();
      }
    } else {
      const ex = await knex('inventory_items').where({ tenant_id: tenant.id, sku: it.sku }).first('id');
      id = ex?.id;
    }
    idByIndex[idx] = id;
  }

  let norms = 0;
  if (await knex.schema.hasTable('procedure_material_norms')) {
    for (const p of protocols) {
      for (const [idx, qty] of p.norms) {
        const itemId = idByIndex[idx];
        if (!itemId) continue;
        const r = await knex('procedure_material_norms')
          .insert({ tenant_id: tenant.id, procedure_name: p.name, item_id: itemId, standard_quantity: qty })
          .onConflict(['tenant_id', 'procedure_name', 'item_id'])
          .ignore()
          .returning('id');
        norms += r.length;
      }
    }
  }
  console.log(`[061] Oqtosh ombori: ${added}/${items.length} tovar, ${norms} ta norma qo'shildi`);
}

export async function down(knex) {
  if (!(await knex.schema.hasTable('inventory_items'))) return;
  const tenant = await findTenant(knex);
  if (!tenant) return;
  const { items, protocols } = loadData();
  const skus = items.map((i) => i.sku);
  if (await knex.schema.hasTable('procedure_material_norms')) {
    await knex('procedure_material_norms')
      .where('tenant_id', tenant.id)
      .whereIn('procedure_name', protocols.map((p) => p.name))
      .whereIn('item_id', knex('inventory_items').where('tenant_id', tenant.id).whereIn('sku', skus).select('id'))
      .del();
  }
  // Faqat harakati yo'q tovarlarni o'chiramiz
  await knex('inventory_items')
    .where('tenant_id', tenant.id)
    .whereIn('sku', skus)
    .whereNotExists(function () {
      this.select(knex.raw('1')).from('inventory_transactions as t').whereRaw('t.item_id = inventory_items.id');
    })
    .del();
}
