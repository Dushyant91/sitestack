import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';

function firefoxManifestPlugin(outDir: string): Plugin {
  return {
    name: 'sitestack-firefox-manifest',
    closeBundle() {
      const manifestPath = path.resolve(__dirname, outDir, 'manifest.json');
      if (!fs.existsSync(manifestPath)) {
        throw new Error(`Expected manifest.json not found at ${manifestPath}`);
      }

      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

      // Firefox MV3 uses background.scripts (event page) rather than service_worker
      manifest.background = {
        scripts: ['service-worker.js'],
        type: 'module',
      };

      manifest.browser_specific_settings = {
        gecko: {
          id: 'sitestack@sitestack.dev',
          strict_min_version: '140.0',
          data_collection_permissions: {
            required: ['none'],
          },
        },
        gecko_android: {
          strict_min_version: '142.0',
        },
      };

      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
    },
  };
}

export default defineConfig(({ mode }) => {
  const isFirefox = mode === 'firefox';
  const outDir = isFirefox ? 'dist-firefox' : 'dist';

  return {
    plugins: [react(), ...(isFirefox ? [firefoxManifestPlugin(outDir)] : [])],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      outDir,
      emptyOutDir: true,
      sourcemap: isFirefox ? false : true,
      rollupOptions: {
        input: {
          popup: path.resolve(__dirname, 'popup/index.html'),
          canvas: path.resolve(__dirname, 'canvas.html'),
          'service-worker': path.resolve(__dirname, 'src/extension/background/service-worker.ts'),
          'isolated-probe': path.resolve(__dirname, 'src/extension/content/isolated-probe.ts'),
          'main-probe': path.resolve(__dirname, 'src/extension/content/main-probe.ts'),
          'network-probe': path.resolve(__dirname, 'src/extension/content/network-probe.ts'),
        },
        output: {
          entryFileNames: (chunkInfo) => {
            if (
              chunkInfo.name === 'service-worker' ||
              chunkInfo.name === 'isolated-probe' ||
              chunkInfo.name === 'main-probe' ||
              chunkInfo.name === 'network-probe'
            ) {
              return '[name].js';
            }
            return 'assets/[name]-[hash].js';
          },
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash].[ext]',
          format: 'es',
        },
      },
    },
  };
});
