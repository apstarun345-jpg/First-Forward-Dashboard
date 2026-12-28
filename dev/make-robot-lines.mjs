// Makes voice-data/robot-lines.bin + .json: the robot's everyday lines that hold no name or figure, in its natural voice.
// Usage: node dev/make-robot-lines.mjs <folder with the voice engine> <file with one line of speech per row, as FF.mascot._lines() gives it>
// The folder is filled by createRobotVoice(...).start() (robot-voice.js). Needs ffmpeg with MP3.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRobotVoice, lineKey } from '../robot-voice.js';
const root = new URL('..', import.meta.url).pathname, [dir, list] = process.argv.slice(2);
const v = createRobotVoice({ dir, engineFile: path.join(root, 'robot-voice-engine.js'), dataDir: path.join(root, 'voice-data') }); await v.start();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lines-')), index = {}, parts = []; let at = 0;
for (const line of [...new Set(fs.readFileSync(list, 'utf8').split('\n').map((x) => x.trim()).filter(Boolean))]) {
  const { body } = await v.speak(line, 0.96), a = path.join(tmp, 'a'), b = path.join(tmp, 'b.mp3'); fs.writeFileSync(a, body);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', a, '-ac', '1', '-ar', '24000', '-b:a', '48k', '-write_xing', '0', '-map_metadata', '-1', b]); const m = fs.readFileSync(b); index[lineKey(line)] = [at, m.length]; parts.push(m); at += m.length;
}
fs.writeFileSync(path.join(root, 'voice-data/robot-lines.bin'), Buffer.concat(parts)); fs.writeFileSync(path.join(root, 'voice-data/robot-lines.json'), JSON.stringify(index)); console.log(parts.length, 'lines,', at, 'bytes'); v.close(); process.exit(0);
