import 'dotenv/config';
import { connectPg, disconnectPg, q } from '../backend/db.js';

async function main() {
  await connectPg(process.env.DATABASE_URL, process.env.PLATFORM_DATABASE_URL);
  const tenantId = '72c8cd62-c451-4f9b-af86-fb51777c2821';
  
  const cats = await q(
    `SELECT category, COUNT(*) as count 
       FROM services_catalog 
      WHERE tenant_id = $1 AND active = TRUE 
      GROUP BY category 
      ORDER BY count DESC`,
    [tenantId]
  );
  console.log('Categories for Oqtosh:');
  console.table(cats);

  const sample = await q(
    `SELECT id, name, category, price, is_consultation 
       FROM services_catalog 
      WHERE tenant_id = $1 AND active = TRUE 
      ORDER BY category, name LIMIT 20`,
    [tenantId]
  );
  console.log('Sample services:');
  console.table(sample);

  await disconnectPg();
}

main().catch(console.error);
