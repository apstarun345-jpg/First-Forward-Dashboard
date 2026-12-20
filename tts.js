// 🗣 v3.125.956 — Robot voice (server side): Azure Neural / ElevenLabs text-to-speech.
// Keys live only in Render env: AZURE_SPEECH_KEY + AZURE_SPEECH_REGION, ELEVENLABS_API_KEY
// (optional ELEVENLABS_VOICE_FEMALE / ELEVENLABS_VOICE_MALE). Audio is cached in memory so the
// same line is not charged twice. No key → status says so and the browser voice is used.
import crypto from 'node:crypto';

export const AZURE_VOICES = {
  'hi-IN-SwaraNeural': 'Swara · female, calm',
  'hi-IN-MadhurNeural': 'Madhur · male, warm',
  'hi-IN-AartiNeural': 'Aarti · female, bright',
  'hi-IN-ArjunNeural': 'Arjun · male, news style'
};
const EL_DEFAULT = { female: '21m00Tcm4TlvDq8rCzQ', male: 'pNInz6obpgDQGcFmaJgB' };   // ElevenLabs premade voices (multilingual model speaks Hindi)

export function createTts(env = process.env) {
  const cache = new Map();   // key → { buf, type, at }
  let cacheBytes = 0;
  const MAX_BYTES = 40 * 1024 * 1024;
  const used = { azure: 0, eleven: 0, cacheHits: 0, month: '' };
  const lastErr = { azure: '', eleven: '' };
  const az = () => ({ key: String(env.AZURE_SPEECH_KEY || '').trim(), region: String(env.AZURE_SPEECH_REGION || 'centralindia').trim().replace(/[^a-z0-9]/gi, '') });
  const el = () => String(env.ELEVENLABS_API_KEY || '').trim();
  const monthKey = () => new Date().toISOString().slice(0, 7);
  const count = (k, n) => { const m = monthKey(); if (used.month !== m) { used.month = m; used.azure = 0; used.eleven = 0; } used[k] += n; };
  const xml = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
  function put(k, v) {
    cache.set(k, v); cacheBytes += v.buf.length;
    while (cacheBytes > MAX_BYTES && cache.size) { const [ok, ov] = cache.entries().next().value; cache.delete(ok); cacheBytes -= ov.buf.length; }
  }
  function status() {
    return {
      azure: !!az().key, region: az().key ? az().region : '', eleven: !!el(),
      azureVoices: AZURE_VOICES, used: { month: used.month || monthKey(), azureChars: used.azure, elevenChars: used.eleven, cacheHits: used.cacheHits },
      err: { azure: lastErr.azure, eleven: lastErr.eleven }
    };
  }
  async function azure(text, o) {
    const { key, region } = az();
    if (!key) throw Object.assign(new Error('Azure key not set'), { code: 'nokey' });
    const voice = AZURE_VOICES[o.voice] ? o.voice : 'hi-IN-SwaraNeural';
    const rate = Math.round((Math.max(0.6, Math.min(1.5, Number(o.rate) || 1)) - 1) * 100);
    const pitch = Math.max(-10, Math.min(10, Math.round(Number(o.pitch) || 0))) * 2;
    const vol = Math.max(0, Math.min(100, Number(o.vol ?? 100)));
    const ssml = `<speak version="1.0" xml:lang="hi-IN"><voice name="${voice}"><prosody rate="${rate >= 0 ? '+' : ''}${rate}%" pitch="${pitch >= 0 ? '+' : ''}${pitch}%" volume="${vol}">${xml(text)}</prosody></voice></speak>`;
    const r = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST', signal: AbortSignal.timeout(20000),
      headers: { 'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3', 'User-Agent': 'ff-dashboard' },
      body: ssml
    });
    if (!r.ok) { const t = (await r.text().catch(() => '')).slice(0, 160); throw new Error(`Azure HTTP ${r.status}${r.status === 401 ? ' (key / region wrong)' : r.status === 429 ? ' (free limit reached)' : ''} ${t}`.trim()); }
    count('azure', text.length);
    return { buf: Buffer.from(await r.arrayBuffer()), type: 'audio/mpeg' };
  }
  async function eleven(text, o) {
    const key = el();
    if (!key) throw Object.assign(new Error('ElevenLabs key not set'), { code: 'nokey' });
    const g = o.voice === 'male' ? 'male' : 'female';
    const id = String((g === 'male' ? env.ELEVENLABS_VOICE_MALE : env.ELEVENLABS_VOICE_FEMALE) || EL_DEFAULT[g]).replace(/[^A-Za-z0-9]/g, '');
    const style = { calm: 0.1, news: 0.2, excited: 0.7, friendly: 0.4 }[o.style] ?? 0.4;
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${id}?output_format=mp3_44100_64`, {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.45, similarity_boost: 0.8, style, use_speaker_boost: true } })
    });
    if (!r.ok) { const t = (await r.text().catch(() => '')).slice(0, 160); throw new Error(`ElevenLabs HTTP ${r.status}${r.status === 401 ? ' (key wrong)' : ''} ${t}`.trim()); }
    count('eleven', text.length);
    return { buf: Buffer.from(await r.arrayBuffer()), type: 'audio/mpeg' };
  }
  /** speak({ engine: 'azure'|'eleven', voice, text, rate, pitch, vol, style }) → { buf, type, cached } */
  async function speak(o) {
    const text = String(o.text || '').replace(/\s+/g, ' ').trim().slice(0, 700);
    if (!text) throw new Error('No text');
    const engine = o.engine === 'eleven' ? 'eleven' : 'azure';
    const k = crypto.createHash('sha1').update(JSON.stringify([engine, o.voice, o.rate, o.pitch, o.vol, o.style, text])).digest('hex');
    const hit = cache.get(k);
    if (hit) { cache.delete(k); cache.set(k, hit); used.cacheHits++; return { ...hit, cached: true }; }
    try {
      const out = engine === 'eleven' ? await eleven(text, o) : await azure(text, o);
      lastErr[engine] = '';
      put(k, { ...out, at: Date.now() });
      return { ...out, cached: false };
    } catch (e) { if (e.code !== 'nokey') lastErr[engine] = String(e.message || e).slice(0, 200); throw e; }
  }
  return { speak, status };
}
