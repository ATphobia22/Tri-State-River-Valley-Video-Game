'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repositoryRoot = path.resolve(__dirname, '../..');
const hubPath = path.join(repositoryRoot, 'auto-3d-city-builder', 'index.html');

test('Auto-3D City Builder hub links only to published Babylon and existing mini-game routes', () => {
  const html = fs.readFileSync(hubPath, 'utf8');
  const hrefs = [...html.matchAll(/href=["']([^"'#]+)["']/g)].map(match => match[1]);
  const localHrefs = hrefs.filter(href => !/^(?:[a-z]+:)?\/\//i.test(href) && !href.startsWith('mailto:'));

  assert.ok(localHrefs.includes('../babylon-preview.html'), 'hub must launch the Babylon production game');
  assert.ok(localHrefs.includes('minigames/mg-fish/index.html'), 'fishing mini-game route must remain available');
  assert.ok(localHrefs.includes('minigames/mg-cook/index.html'), 'cooking mini-game route must remain available');
  assert.ok(localHrefs.includes('minigames/mg-scout/index.html'), 'Scout mini-game route must remain available');

  for (const href of localHrefs) {
    if (href === '../babylon-preview.html') {
      const viteConfig = path.join(repositoryRoot, 'game', 'babylon-preview', 'vite.config.mjs');
      const pagesBuilder = path.join(repositoryRoot, 'game', 'tools', 'build_pages.py');
      assert.ok(fs.existsSync(viteConfig), 'Babylon runtime build entry must exist');
      assert.ok(fs.readFileSync(pagesBuilder, 'utf8').includes('babylon-preview.html'),
        'Pages builder must emit the production Babylon route');
      continue;
    }
    const target = path.resolve(path.dirname(hubPath), decodeURIComponent(href.split('?')[0]));
    assert.ok(target.startsWith(path.join(repositoryRoot, 'auto-3d-city-builder') + path.sep),
      'hub links must not escape the project hub: ' + href);
    assert.ok(fs.existsSync(target), 'hub link target must exist in the repository: ' + href);
    assert.ok(fs.statSync(target).isFile(), 'hub link target must be a file: ' + href);
  }
});

test('standalone mini-games return to the published family hub, not the retired viewer', () => {
  for (const slug of ['mg-fish', 'mg-cook', 'mg-scout']) {
    const file = path.join(repositoryRoot, 'auto-3d-city-builder', 'minigames', slug, 'index.html');
    const html = fs.readFileSync(file, 'utf8');
    assert.match(html, /const returnUrl\\s*=\\s*new URLSearchParams\\(location\\.search\\)\\.get\\('return'\\)\\s*\\|\\|\\s*'\\.\\.\\/\\.\\.\\/'/,
      slug + ' must return to the family hub');
    assert.ok(!html.includes('viewer/open_world.html'),
      slug + ' must not navigate to the retired viewer');
  }
});
