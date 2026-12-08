const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const game = path.join(root, "game");
const packageJson = JSON.parse(fs.readFileSync(path.join(game, "package.json"), "utf8"));
const packageLock = JSON.parse(fs.readFileSync(path.join(game, "package-lock.json"), "utf8"));
const repositoryReadme = fs.readFileSync(path.join(root, "README.md"), "utf8");
const gameReadme = fs.readFileSync(path.join(game, "README.md"), "utf8");
const releasePath = path.join(game, "docs", "PRODUCTION_RELEASE_1.17.0.md");

test("release package and lockfile versions are synchronized", () => {
  assert.equal(packageJson.version, "1.17.0");
  assert.equal(packageLock.version, packageJson.version);
  assert.equal(packageLock.packages[""].version, packageJson.version);
});

test("repository and game documentation identify the same release", () => {
  assert.match(repositoryReadme, new RegExp(`\\*\\*Version\\*\\* \\| \\*\\*${packageJson.version}\\*\\*`));
  assert.match(repositoryReadme, /game\/docs\/PRODUCTION_RELEASE_1\.16\.1\.md/);
  assert.match(gameReadme, new RegExp(`\\*\\*Version ${packageJson.version}\\*\\*`));
  assert.match(gameReadme, /PRODUCTION_RELEASE_1\.16\.1\.md/);
  assert.ok(fs.existsSync(releasePath), "versioned release record must exist");
});

test("release record distinguishes candidate verification from live deployment", () => {
  const release = fs.readFileSync(releasePath, "utf8");
  assert.match(release, /Browser acceptance and release gates/);
  assert.match(release, /GitHub Pages deployment workflow/);
  assert.match(release, /does not claim that the candidate has merged/);
});
