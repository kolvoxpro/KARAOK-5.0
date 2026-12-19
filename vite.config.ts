import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

/**
 * Unwraps top-level CSS @layer blocks in the production CSS bundle so older
 * Android projector WebViews (Chromium 80–98, e.g. HY300) apply all Tailwind v4
 * theme/base/utility rules instead of silently discarding them.
 */
function unwrapCssLayersPlugin(): Plugin {
  const unwrap = (input: string): string => {
    let out = '';
    let i = 0;
    while (i < input.length) {
      if (input.startsWith('@layer ', i)) {
        const semi = input.indexOf(';', i);
        const brace = input.indexOf('{', i);
        // Empty layer declaration like "@layer components;"
        if (semi !== -1 && (brace === -1 || semi < brace)) {
          i = semi + 1;
          continue;
        }
        if (brace !== -1) {
          let depth = 1;
          let j = brace + 1;
          while (j < input.length && depth > 0) {
            if (input[j] === '{') depth++;
            else if (input[j] === '}') depth--;
            j++;
          }
          out += input.slice(brace + 1, j - 1);
          i = j;
          continue;
        }
      }
      out += input[i];
      i++;
    }
    return out;
  };

  return {
    name: 'unwrap-css-layers-legacy-webview',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type === 'asset' && item.fileName.endsWith('.css') && typeof item.source === 'string') {
          item.source = unwrap(item.source);
        }
      }
    },
  };
}

export default defineConfig(({command}) => {
  if (command === 'build') {
    process.env.NODE_ENV = 'production';
  }
  return {
    plugins: [react(), tailwindcss(), unwrapCssLayersPlugin()],
    define: command === 'build'
      ? {'process.env.NODE_ENV': JSON.stringify('production')}
      : undefined,
    build: {
      target: 'es2018',
      cssTarget: 'chrome80',
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname ?? process.cwd(), '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
