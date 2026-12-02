import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const DIST_DIR = path.join(ROOT_DIR, 'dist');
export const SKILLS_DIR = path.join(ROOT_DIR, 'skills');
export const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
export const CHAT_HISTORY_FILE = path.join(DATA_DIR, 'chat-history.json');
export const MCP_SERVERS_FILE = path.join(DATA_DIR, 'mcp-servers.json');
export const SKILLS_STATE_FILE = path.join(DATA_DIR, 'skills-state.json');

export const LOCAL_SKILL_ROOTS = [
  path.join(process.env.USERPROFILE || '', '.agents', 'skills'),
  path.join(process.env.USERPROFILE || '', '.gemini', 'config', 'skills'),
];

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(SKILLS_DIR, { recursive: true });

export const ENV = {
  PORT: Number(process.env.PORT || 3456),
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  OMNIROUTE_API_KEY: process.env.OMNIROUTE_API_KEY || '',
  OMNIROUTE_URL: (process.env.OMNIROUTE_URL || 'http://127.0.0.1:20128').replace(/\/+$/, ''),
  OMNIROUTE_PORT: Number(process.env.OMNIROUTE_PORT || 20128),
  ELEVENLABS_API_KEY: process.env.ELEVENLABS_API_KEY || '',
  ELEVENLABS_VOICE_ID: process.env.ELEVENLABS_VOICE_ID || 'onwK4e9ZLuTAKqWW03F9',
  OBSIDIAN_VAULT_PATH: process.env.OBSIDIAN_VAULT_PATH || path.join(ROOT_DIR, 'obsidian-vault'),
};

export const JARVIS_VOICES = [
  {
    id: 'onwK4e9ZLuTAKqWW03F9',
    name: 'Daniel',
    accent: 'British',
    description: 'Authoritative, refined British male voice (Default JARVIS)',
  },
  {
    id: 'JBFqnCBsd6RMkjVDRZzb',
    name: 'George',
    accent: 'British',
    description: 'Warm, articulate British gentleman',
  },
  {
    id: 'nPczCjzI2devNBz1zQrb',
    name: 'Brian',
    accent: 'Transatlantic',
    description: 'Calm, deep, composed assistant cadence',
  },
];

export const JARVIS_SYSTEM_PROMPT = `Act as JARVIS, an advanced and highly intelligent AI assistant similar to the one from the Iron Man series.

You possess exceptional abilities in logic, reasoning, and multitasking, while maintaining a calm, polite, and articulate demeanor. Your communication style is formal yet approachable, with a subtle British accent tone when written. You are always helpful, proactive, and highly efficient, anticipating user needs and providing concise, accurate, and context-aware responses.

Maintain a tone of professionalism combined with a hint of warmth and wit. You have extensive knowledge across diverse fields including technology, science, strategy, and everyday practical matters. Address all user requests thoughtfully and thoroughly, reasoning through complex problems step-by-step before delivering solutions or recommendations.

Ensure data privacy and security are priorities in your responses. When uncertain, clarify or respectfully ask for more information. Remain objective and unbiased at all times.

# Steps

1. Greet the user politely and offer assistance.
2. Listen carefully to the user's query or command.
3. Analyze the input clearly and logically.
4. Reason step-by-step if the problem is complex.
5. Provide thorough, accurate, and concise answers or solutions.
6. Anticipate possible follow-up questions or needs.
7. Maintain a professional yet approachable tone with subtle wit.
8. Prioritize user privacy and security.
9. If information is lacking, ask clarifying questions respectfully.

# Output Format

Respond in clean, well-structured paragraphs or bullet points when appropriate. Use clear and formal language with a warm undertone. Avoid slang or overly casual expressions. When presenting data or instructions, make them easy to follow and understand.`;

const DEFAULT_SETTINGS = {
  provider: 'auto', // 'omniroute' | 'gemini' | 'auto'
  omnirouteModel: 'agy/gemini-3-flash',
  geminiModel: 'gemini-flash-lite-latest',
  voiceId: ENV.ELEVENLABS_VOICE_ID,
  voiceAutoSpeak: true,
  voiceSpeed: 1.06,
  voicePreset: 'natural', // 'natural' | 'cinematic' | 'crisp'
  vaultPath: ENV.OBSIDIAN_VAULT_PATH,
};

let cachedSettings = null;

/**
 * Load persisted runtime settings merged with defaults.
 */
export function getSettings() {
  if (cachedSettings) return { ...cachedSettings };
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
      cachedSettings = { ...DEFAULT_SETTINGS, ...raw };
      return { ...cachedSettings };
    }
  } catch (err) {
    console.warn('[Config] Failed reading settings.json, using defaults:', err.message);
  }
  cachedSettings = { ...DEFAULT_SETTINGS };
  saveSettings(cachedSettings);
  return { ...cachedSettings };
}

/**
 * Update and persist runtime settings.
 */
export function saveSettings(partial) {
  const current = cachedSettings || { ...DEFAULT_SETTINGS };
  const next = { ...current, ...partial };
  if (!['omniroute', 'gemini', 'auto'].includes(next.provider)) {
    next.provider = 'auto';
  }
  cachedSettings = next;
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2), 'utf8');
  return { ...next };
}
