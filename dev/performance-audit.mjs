// Read-only source inventory. These are file sizes/static counts, NOT browser/Lighthouse timings.
// Usage: node dev/performance-audit.mjs [output.json]
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const root = fileURLToPath(new URL('..', import.meta.url));
const read = (name) => fs.readFile(path.join(root, name), 'utf8');
const html = await read('index.html');
const lazy = await read('lazy.js');
const strip = (s) => s.replace(/[?#].*$/, '').replace(/^\.\//, '').replace(/^\//, '');
const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => strip(m[1]));
const styles = [...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"/g)].map((m) => strip(m[1]));
const definitions = {};
// Dependency literals contain explanatory comments with semicolons; remove those before extraction.
const dependencySource = lazy.replace(/\/\/[^\n]*/g, '');
for (const name of ['INSIGHT_DEPS', 'PROFILE_DEPS', 'SUMMARY_DEPS', 'GROUPS', 'WARM', 'WARM_TOUCH', 'SHELL_WAVES']) {
  const pattern = new RegExp('  const ' + name + ' = ([\\s\\S]*?);');
  const match = pattern.exec(dependencySource);
  if (match) definitions[name] = vm.runInNewContext('(' + match[1] + ')', definitions, { timeout: 1000 });
}
const memo = new Map();
async function file(name) {
  if (memo.has(name)) return memo.get(name);
  try {
    const data = await fs.readFile(path.join(root, name));
    const text = data.toString('utf8');
    const result = { name, bytes: data.length, gzipBytes: zlib.gzipSync(data, { level: 6 }).length,
      mutationObserverSites: (text.match(/new MutationObserver\s*\(/g) || []).length,
      intervalSites: (text.match(/\bsetInterval\s*\(/g) || []).length };
    memo.set(name, result); return result;
  } catch { return { name, missing: true, bytes: 0, gzipBytes: 0 }; }
}
async function group(names) {
  const files = await Promise.all([...new Set(names)].map(file));
  return { files: files.length, bytes: files.reduce((s, f) => s + f.bytes, 0), gzipBytes: files.reduce((s, f) => s + f.gzipBytes, 0), assets: files };
}
const eagerJs = await group(scripts), eagerCss = await group(styles);
const warm = await group((definitions.WARM || []).map((n) => n + '.js'));
const shellNames = (definitions.SHELL_WAVES || []).flat().map((n) => n + '.js');
const shell = await group(shellNames);
const shellDefault = await group(shellNames.filter((n) => n !== 'mascot.js'));
// Mirror ensure() dependency expansion, including its conditional drill helpers.
const kpiRegistering = new Set(['performance', 'agentBoard', 'gvpages', 'newAgents', 'targets', 'settings']);
const dependencies = (page) => {
  const names = [...(definitions.GROUPS[page] || [])];
  if (names.some((name) => kpiRegistering.has(name))) names.push('kpiDetail', 'stockAge');
  return names.map((name) => name + '.js');
};
const expandedWarm = await group((definitions.WARM || []).flatMap(dependencies));
const combinedConfiguredJs = await group([...scripts, ...shellDefault.assets.map((f) => f.name), ...expandedWarm.assets.map((f) => f.name)]);
const pageGroups = {};
for (const [name, deps] of Object.entries(definitions.GROUPS || {})) {
  pageGroups[name] = await group(dependencies(name));
}
const extraNames = ['ui-plus', 'ui-extra', 'icons', 'styleguide', 'janitor', 'look', 'ui-motion', 'wow', 'ux2', 'fx', 'ux3', 'ux4', 'champions', 'npci-colors', 'settings-ux'];
const stylingEnhancers = await group(extraNames.map((n) => n + '.js').filter((n) => scripts.includes(n)));
const sw = await read('sw.js');
const extras = vm.runInNewContext('(' + /const SHELL_EXTRA = (\[[^;]+\]);/.exec(sw)[1] + ')');
const swExtra = await group(extras.map(strip));
const cssText = (await Promise.all(styles.map(read))).join('\n');
const result = {
  sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  sourceWorkingTreeMayIncludeUncommittedChanges: true,
  kind: 'static source audit; gzip level 6 estimates, not actual network transfer or execution cost',
  eagerJs, eagerCss, stylingEnhancers, desktopWarmDirectFiles: warm, desktopWarmExpanded: expandedWarm,
  shellWavesConfigured: shell, shellWavesDefault: shellDefault, combinedConfiguredJs, serviceWorkerExtras: swExtra,
  css: { importantDeclarations: (cssText.match(/!important\b/g) || []).length, keyframes: (cssText.match(/@(?:-webkit-)?keyframes\b/g) || []).length },
  pageGroups,
  biggestReferencedJs: [...memo.values()].filter((f) => f.name.endsWith('.js')).sort((a, b) => b.bytes - a.bytes).slice(0, 15),
  eagerObserverSites: eagerJs.assets.reduce((s, f) => s + f.mutationObserverSites, 0),
  eagerIntervalSites: eagerJs.assets.reduce((s, f) => s + f.intervalSites, 0)
};
const json = JSON.stringify(result, null, 2);
if (process.argv[2]) await fs.writeFile(process.argv[2], json + '\n');
else console.log(json);
