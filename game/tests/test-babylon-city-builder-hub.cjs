'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repositoryRoot = path.resolve(__dirname, '../..');
const hubPath = path.join(repositoryRoot, 'auto-3d-city-builder', 'index.html');

test('activity hub routes every minigame into the published Babylon runtime', () => {
  const html = fs.readFileSync(hubPath, 'utf8');
  const hrefs = [...html.matchAll(/href=["']([^"'#]+)["']/g)].map(match => match[1]);
  const localHrefs = hrefs.filter(href => !/^(?:[a-z]+:)?\/\//i.test(href) && !href.startsWith('mailto:'));

  assert.ok(localHrefs.includes('../babylon-preview.html'), 'hub must launch the Babylon production game');
  for (const activity of ['fishing', 'gathering', 'scout']) {
    const route = '../babylon-preview.html?activity=' + activity;
    assert.ok(localHrefs.includes(route), activity + ' must enter the shared Babylon activity');
  }

  const viteConfig = path.join(repositoryRoot, 'game', 'babylon-preview', 'vite.config.mjs');
  const pagesBuilder = path.join(repositoryRoot, 'game', 'tools', 'build_pages.py');
  assert.ok(fs.existsSync(viteConfig), 'Babylon runtime build entry must exist');
  assert.ok(fs.readFileSync(pagesBuilder, 'utf8').includes('babylon-preview.html'),
    'Pages builder must emit the production Babylon route');
});

test('former standalone minigame URLs redirect into the shared Babylon activities', () => {
  const routes = { 'mg-fish': 'fishing', 'mg-cook': 'gathering', 'mg-scout': 'scout' };
  for (const [slug, activity] of Object.entries(routes)) {
    const file = path.join(repositoryRoot, 'auto-3d-city-builder', 'minigames', slug, 'index.html');
    const html = fs.readFileSync(file, 'utf8');
    assert.ok(html.includes('activity=' + activity), slug + ' must retain its activity deep link');
    assert.ok(html.includes('location.replace'), slug + ' must redirect into Babylon');
    assert.ok(html.includes('shared family wallet'), slug + ' must explain shared progression');
    assert.ok(!html.includes('<canvas'), slug + ' must not ship an isolated legacy canvas game');
    assert.ok(!html.includes('viewer/open_world.html'),
      slug + ' must not navigate to the retired viewer');
  }
});
