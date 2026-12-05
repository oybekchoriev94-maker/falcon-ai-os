import fs from 'fs';

const content = fs.readFileSync('C:/Projects/falcon-ai-os/migrations/054_digimed_oqtosh_services_and_wards.js', 'utf8');
const counts = {};
const regex = /"category":\s*"([^"]+)"/g;
let m;
while ((m = regex.exec(content)) !== null) {
  counts[m[1]] = (counts[m[1]] || 0) + 1;
}
console.log('Category counts from migration 054:');
console.log(JSON.stringify(counts, null, 2));
