// Azizaning qaysi javoblariga ovoz hali yozilmagan (yoki matni o'zgargan).
//   docker compose exec -T app node scripts/aziza-voice-list.js
// Har qator: <fayl nomi>.mp3 <TAB> o'qiladigan matn. Tayyor fayllar /app/voice-recordings/aziza ga qo'yiladi.
import 'dotenv/config';
import { connectPg, unsafeQuery } from '../backend/db.js';
import { clipId, findClip, toSpeech } from '../backend/services/aziza-voice.js';
import { SPOKEN } from '../ai/agents/midwife-agent.js';

await connectPg(process.env.DATABASE_URL, process.env.PLATFORM_DATABASE_URL);
const rows = await unsafeQuery.q(
  "SELECT title, content FROM aziza_knowledge_base WHERE is_active = true AND triage_hint IS DISTINCT FROM 'red' ORDER BY title"
);
for (const text of [...Object.values(SPOKEN), ...rows.map((r) => r.content)]) {
  if (!(await findClip(text))) console.log(`${clipId(text)}.mp3\t${toSpeech(text)}`);
}
process.exit(0);
