'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repositoryRoot = path.resolve(__dirname, '../..');
const hubPath = path.join(repositoryRoot, 'auto-3d-city-builder', 'index.html');
// 2.0.0: the three former standalone mini-games run as activities inside the
// shared Babylon runtime. The hub links to the published runtime with an
// activity parameter, and the old mg-* pages are redirect stubs that send the
// player into that runtime. Nothing links to the retired viewer anymore.
const ACTIVITIES = ['fishing', 'gathering', 'scout'];
const SLUGS = {fishing: 'mg-fish', gathering: 'mg-cook', scout: 'mg-scout'};

test('Auto-3D City Builder hub links only to the published Babylon runtime and existing routes', () => {
  const html = fs.readFileSync(hubPath, 'utf8');
  const hrefs = [...html.matchAll(/href=["']([^"'#]+)["']/g)].map(match => match[1]);
  const localHrefs = hrefs.filter(href => !/^(?:[a-z]+:)?\/\//i.test(href) && !href.startsWith('mailto:'));

  assert.ok(localHrefs.includes('../babylon-preview.html'), 'hub must launch the Babylon production game');
  for (const activity of ACTIVITIES) {
    assert.ok(localHrefs.includes('../babylon-preview.html?activity=' + activity),
      activity + ' activity route must remain available in the Babylon runtime');
  }
  assert.ok(!localHrefs.some(href => href.includes('viewer/open_world.html')),
    'hub must not link to the retired viewer');

  for (const href of localHrefs) {
    const targetPath = href.split('?')[0];
    if (targetPath === '../babylon-preview.html') {
      const viteConfig = path.join(repositoryRoot, 'game', 'babylon-preview', 'vite.config.mjs');
      const pagesBuilder = path.join(repositoryRoot, 'game', 'tools', 'build_pages.py');
      assert.ok(fs.existsSync(viteConfig), 'Babylon runtime build entry must exist');
      assert.ok(fs.readFileSync(pagesBuilder, 'utf8').includes('babylon-preview.html'),
        'Pages builder must emit the production Babylon route');
      continue;
    }
    const target = path.resolve(path.dirname(hubPath), decodeURIComponent(targetPath));
    assert.ok(target.startsWith(path.join(repositoryRoot, 'auto-3d-city-builder') + path.sep),
      'hub links must not escape the project hub: ' + href);
    assert.ok(fs.existsSync(target), 'hub link target must exist in the repository: ' + href);
    assert.ok(fs.statSync(target).isFile(), 'hub link target must be a file: ' + href);
  }
});

test('standalone mini-game pages redirect into the published Babylon runtime, not the retired viewer', () => {
  for (const activity of ACTIVITIES) {
    const slug = SLUGS[activity];
    const file = path.join(repositoryRoot, 'auto-3d-city-builder', 'minigames', slug, 'index.html');
    const html = fs.readFileSync(file, 'utf8');
    const destination = '../../../babylon-preview.html?activity=' + activity;
    assert.ok(html.includes(destination), slug + ' must redirect to the Babylon ' + activity + ' activity');
    assert.ok(html.includes('location.replace'), slug + ' must replace into the Babylon runtime');
    assert.ok(!html.includes('viewer/open_world.html'),
      slug + ' must not navigate to the retired viewer');
    assert.ok(!html.includes('<canvas id="c"'),
      slug + ' must not run its own standalone canvas anymore');
    // The redirect is written for the deployed Pages layout, where the stub
    // lives at auto-3d-city-builder/minigames/<slug>/ and the runtime at
    // the site root; resolving it there must land on babylon-preview.html.
    const deployedStub = path.posix.join('auto-3d-city-builder', 'minigames', slug, 'index.html');
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(deployedStub), destination));
    assert.equal(resolved, 'babylon-preview.html?activity=' + activity,
      slug + ' redirect must resolve to the published Babylon route in the deployed layout');
  }
});
