import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { offlinePage } from './plugins/offline.ts'
import { webPage } from './plugins/web.ts'
import pkg from './package.json' with { type: 'json' }

const here = (name: string) => fileURLToPath(new URL(name, import.meta.url))

export default defineConfig(({ mode }) => {
  const offline = mode === 'offline'
  return {
    root: here('./src/'),
    base: offline ? './' : '/',
    publicDir: false,
    plugins: [vue(), offline ? offlinePage() : webPage()],
    define: {
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(pkg.version),
      // Vite 默认对 <link rel="icon"> 禁用自动内嵌。
      'import.meta.env.VITE_FAVICON': JSON.stringify('/assets/icons/logo.svg' + (offline ? '?inline' : '')),
    },
    build: {
      outDir: here(offline ? './dist-offline/' : './dist/'),
      emptyOutDir: true,
      target: 'es2020',
      assetsInlineLimit: offline ? () => true : 0,
      modulePreload: !offline,
      cssCodeSplit: !offline,
      license: offline ? false : { fileName: 'assets/licenses.md' },
      rolldownOptions: {
        output: {
          entryFileNames: 'assets/js/[name]-[hash].js',
          chunkFileNames: 'assets/js/[name]-[hash].js',
          assetFileNames({ names }) {
            const name = names[0] ?? ''
            if (name.endsWith('.bin')) {
              return name.includes('boneTexture') ? 'assets/textures/[name]-[hash][extname]' : 'assets/models/[name]-[hash][extname]'
            }
            if (name.endsWith('.jpg')) return 'assets/textures/[name]-[hash][extname]'
            if (name.endsWith('.svg') || name.endsWith('.png')) return 'assets/icons/[name]-[hash][extname]'
            return 'assets/[ext]/[name]-[hash][extname]'
          },
          codeSplitting: offline ? false : {
            groups: [
              { name: 'three', test: /[\\/]node_modules[\\/]three[\\/]build[\\/]/ },
              { name: 'three-addons', test: /[\\/]node_modules[\\/]three[\\/]examples[\\/]/, includeDependenciesRecursively: false },
              { name: 'vue', test: /[\\/]node_modules[\\/](?:vue|@vue)[\\/]/ },
              { name: 'atlas-data', test: /[\\/]assets[\\/]models[\\/].+\.json$/ },
            ],
          },
        },
      },
    },
  }
})
