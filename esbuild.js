const esbuild = require('esbuild');
const path = require('path');

const watch = process.argv.includes('--watch');
const production = process.argv.includes('--production');

/** @type {import('esbuild').BuildOptions} */
const shared = {
  bundle: true,
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
};

const extensionBuild = {
  ...shared,
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  external: ['vscode', 'uiohook-napi'],
};

const helperBuild = {
  ...shared,
  entryPoints: ['src/native/helper/main.ts'],
  outfile: 'dist/native-helper.js',
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  external: ['uiohook-napi'],
};

const webviewBuild = {
  ...shared,
  entryPoints: ['src/webview/main.ts'],
  outfile: 'dist/webview.js',
  platform: 'browser',
  format: 'iife',
  target: 'es2020',
};

async function run() {
  const builds = [extensionBuild, helperBuild, webviewBuild];
  if (watch) {
    const contexts = await Promise.all(builds.map((options) => esbuild.context(options)));
    await Promise.all(contexts.map((context) => context.watch()));
    console.log(`[esbuild] watching ${builds.map((b) => path.basename(b.outfile ?? '')).join(', ')}`);
  } else {
    await Promise.all(builds.map((options) => esbuild.build(options)));
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
