// Reuse the browser's canonical REPORT/EIR parsers without a browser, login or UI.
// Only trusted, local application scripts run in this context. Not a sandbox for user code.
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const names = ['config', 'util', 'data', 'model', 'store', 'gv', 'performance', 'dispatchPlanner', 'tagRequest'];
let scripts;
export async function buildTagSnapshot(settings, readSheet) {
  scripts ||= Promise.all(names.map(async (name) => new vm.Script(await readFile(new URL(`./${name}.js`, import.meta.url), 'utf8'), { filename: `${name}.js` })));
  const timers = new Set();
  const noop = () => {};
  const document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener: noop,
    createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop }), head: { appendChild: noop },
    documentElement: { style: { setProperty: noop } } };
  const ctx = vm.createContext({ console, URL, URLSearchParams, AbortController, document,
    location: { pathname: '/tag-request', search: '', hash: '' }, navigator: {},
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    addEventListener: noop, removeEventListener: noop,
    setInterval: () => ({ unref: noop }), clearInterval: noop,
    setTimeout: (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; },
    clearTimeout: (t) => { clearTimeout(t); timers.delete(t); }
  });
  ctx.window = ctx;
  try {
    for (const script of await scripts) script.runInContext(ctx, { timeout: 10000 });
    const F = ctx.FF;
    F.config.apply(JSON.parse(JSON.stringify(settings)));
    // Same limited REPORT path used by the employee form: no GV Master/raw inventory preload.
    F.config.proxyPath = '/api/public/gviz';
    F.auth = { user: null, can: () => true };
    F.publicForm = { config: {} };
    const jobs = new Map(), errors = [];
    F.data.query = (sheet, tq, opts = {}) => {
      const cfg = F.config.sheetByName(sheet);
      const range = opts.range !== undefined ? opts.range : (cfg && cfg.range) || '';
      const params = new URLSearchParams({ id: F.config.sheetIdFor(cfg), tq: tq || '' });
      if (opts.gid || (cfg && cfg.gid)) params.set('gid', String(opts.gid || cfg.gid));
      else params.set('sheet', (cfg && cfg.tab) || sheet);
      if (range) params.set('range', range);
      if (opts.headers !== undefined) params.set('headers', String(opts.headers));
      const key = params.toString();
      if (!jobs.has(key)) jobs.set(key, Promise.resolve().then(() => readSheet(params)).then((body) => F.data.parseGviz(body)).catch((e) => { errors.push(e); throw e; }));
      return jobs.get(key);
    };
    const snapshot = await F.pages.tagRequest.buildSnapshot();
    // UI parsers tolerate failed sources; a nightly publication must not.
    if (errors.length) throw new Error(`Snapshot source failed: ${errors[0].message}`);
    return JSON.parse(JSON.stringify(snapshot));
  } finally { for (const t of timers) clearTimeout(t); }
}
