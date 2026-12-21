import { createHash } from 'node:crypto';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rewriteAssetUrls } from '../src/site/assets.ts';

function publicVersions(root) {
  const versions = {};
  for (const file of globSync(['hero/**/*', 'fonts/**/*'], { cwd: root, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const path = join(file.parentPath, file.name);
    const url = '/' + relative(root, path).split(sep).join('/');
    versions[url] = createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 10);
  }
  return versions;
}

export function assetVersions() {
  const versions = publicVersions(fileURLToPath(new URL('../public/', import.meta.url)));
  return {
    name: 'asset-versions',
    hooks: {
      'astro:config:setup'({ updateConfig }) {
        updateConfig({
          vite: {
            define: { __ASSET_VERSIONS__: JSON.stringify(versions) },
            // Rewrite before Vite hashes CSS so changing a font also changes the stylesheet URL.
            plugins: [{
              name: 'version-public-css-urls',
              enforce: 'pre',
              apply: 'build',
              transform(code, id) {
                if (id.endsWith('.css')) return rewriteAssetUrls(code, versions);
              },
            }],
          },
        });
      },
      'astro:build:done'({ dir }) {
        const root = fileURLToPath(dir);
        for (const name of globSync('**/*.html', { cwd: root, exclude: ['google*.html'] })) {
          const path = join(root, name);
          const html = readFileSync(path, 'utf8');
          const rewritten = rewriteAssetUrls(html, versions);
          if (rewritten !== html) writeFileSync(path, rewritten);
        }
      },
    },
  };
}
