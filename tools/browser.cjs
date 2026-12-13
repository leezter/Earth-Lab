// Resolve an existing Playwright installation; never download another browser stack.
const fs = require('node:fs');
const path = require('node:path');

function installedPlaywright() {
  if (process.env.PLAYWRIGHT_MODULE) return require(process.env.PLAYWRIGHT_MODULE);
  try { return require('playwright'); } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
  }
  const cache = path.join(process.env.LOCALAPPDATA || '', 'npm-cache', '_npx');
  if (fs.existsSync(cache)) {
    for (const entry of fs.readdirSync(cache).sort()) {
      const candidate = path.join(cache, entry, 'node_modules', 'playwright');
      if (fs.existsSync(path.join(candidate, 'package.json'))) return require(candidate);
    }
  }
  throw new Error('Set PLAYWRIGHT_MODULE to the existing Playwright module directory.');
}

module.exports = {
  chromium: installedPlaywright().chromium,
  executablePath: process.env.EDGE_EXECUTABLE || path.join(
    process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)',
    'Microsoft', 'Edge', 'Application', 'msedge.exe'),
};
