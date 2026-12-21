import { defineConfig } from 'astro/config';
import { assetVersions } from './scripts/asset-versions.mjs';

// Static site for GitHub Pages at the user-site root.
export default defineConfig({
  site: 'https://anish25012.github.io',
  output: 'static',
  integrations: [assetVersions()],
});
