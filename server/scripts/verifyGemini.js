import { verifyGeminiHealth } from '../services/gemini.js';

const res = await verifyGeminiHealth({ probeGenerate: true });
console.log(JSON.stringify(res, null, 2));
if (!res.ok) process.exit(1);
