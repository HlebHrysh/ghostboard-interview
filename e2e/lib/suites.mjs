import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function normalizeTierValue(tier) {
  if (tier === 'smoke') return 'smoke';
  const num = Number(tier);
  if ([1, 2, 3, 4].includes(num)) return String(num);
  return String(tier).toLowerCase();
}

export function parseTierSelection(tierArg = 'all', { includeSmoke = false } = {}) {
  const tokens = String(tierArg)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (tokens.length === 0 || tokens.includes('all')) {
    const selected = new Set(['1', '2', '3', '4']);
    if (includeSmoke || tokens.includes('smoke')) {
      selected.add('smoke');
    }
    return selected;
  }

  const selected = new Set();
  for (const tok of tokens) {
    if (tok === 'smoke' || tok === '1' || tok === '2' || tok === '3' || tok === '4') {
      selected.add(tok);
    } else {
      throw new Error(`Invalid --tier value "${tok}". Expected smoke, 1, 2, 3, 4, or all.`);
    }
  }
  return selected;
}

function buildFilterMatcher(filterArg) {
  if (!filterArg) return () => true;
  const raw = String(filterArg).trim();
  if (!raw) return () => true;

  if (raw.startsWith('/') && raw.lastIndexOf('/') > 0) {
    const lastSlash = raw.lastIndexOf('/');
    const pattern = raw.slice(1, lastSlash);
    const flags = (raw.slice(lastSlash + 1) || 'i').replace(/[gy]/g, '');
    let re;
    try {
      re = new RegExp(pattern, flags);
    } catch (err) {
      throw new Error(`Invalid --filter regex "${raw}": ${err?.message || String(err)}`);
    }
    return (t) => {
      const hay = [t.id, t.name, t.feature, t.file, ...(t.tags || [])].filter(Boolean).join(' ');
      return re.test(hay);
    };
  }

  const needle = raw.toLowerCase();
  return (t) => {
    const hay = [t.id, t.name, t.feature, t.file, ...(t.tags || [])]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(needle);
  };
}

export async function discoverSuites(suitesDir) {
  if (!fs.existsSync(suitesDir)) {
    return [];
  }

  const entries = fs
    .readdirSync(suitesDir, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith('.mjs'))
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b));

  const allTests = [];
  const seenIds = new Set();

  for (const filename of entries) {
    const fullPath = path.join(suitesDir, filename);
    const mod = await import(pathToFileURL(fullPath).href);
    const tests = mod.tests ?? mod.default;
    if (!Array.isArray(tests)) {
      throw new Error(`Suite file ${filename} must export a "tests" array.`);
    }

    for (const item of tests) {
      if (!item || typeof item !== 'object') {
        throw new Error(`Invalid test entry in ${filename}: expected object.`);
      }
      if (!item.id || typeof item.id !== 'string') {
        throw new Error(`Test entry in ${filename} is missing string "id".`);
      }
      if (seenIds.has(item.id)) {
        throw new Error(`Duplicate test id "${item.id}" found in ${filename}.`);
      }
      seenIds.add(item.id);

      const tier = normalizeTierValue(item.tier);
      if (!['smoke', '1', '2', '3', '4'].includes(tier)) {
        throw new Error(`Test "${item.id}" in ${filename} has invalid tier "${item.tier}".`);
      }
      if (!item.name || typeof item.name !== 'string') {
        throw new Error(`Test "${item.id}" in ${filename} is missing string "name".`);
      }
      if (typeof item.run !== 'function') {
        throw new Error(`Test "${item.id}" in ${filename} is missing "run(ctx)" function.`);
      }

      allTests.push({
        id: item.id,
        tier,
        feature: item.feature || 'General',
        name: item.name,
        tags: Array.isArray(item.tags) ? item.tags : [],
        file: filename,
        run: item.run,
      });
    }
  }

  return allTests;
}

export function filterTests(tests, { tier = 'all', includeSmoke = false, filter = '' } = {}) {
  const selectedTiers = parseTierSelection(tier, { includeSmoke });
  const matchesFilter = buildFilterMatcher(filter);
  return tests.filter((t) => selectedTiers.has(t.tier) && matchesFilter(t));
}
