import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

/** 仅用于离线交付，所有依赖必须能从一个 HTML 文件中读取。 */
export function offlinePage(): Plugin {
  return {
    name: 'gudian-offline-page',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) throw new Error('未取得构建资源')
        const files = Object.values(bundle)
        const script = files.find(file => file.type === 'chunk' && file.isEntry)
        const style = files.find(file => file.fileName.endsWith('.css'))
        if (script?.type !== 'chunk' || style?.type !== 'asset' || script.imports.length || script.dynamicImports.length) {
          throw new Error('离线页面需要一个独立脚本和一个样式文件')
        }
        const licenses = ['three', 'vue'].map(name => readFileSync(new URL('../node_modules/' + name + '/LICENSE', import.meta.url), 'utf8'))
        const code = script.code.replace(/<\/script/gi, '<\\/script')
        const page = html
          .replace(/^[ \t]*<script\b[^>]*\bsrc="[^"]+\.js"[^>]*><\/script>\r?\n?/m, '')
          .replace(/<link\b[^>]*\bhref="[^"]+\.css"[^>]*>/, () => `<style>${style.source}</style>`)
          .replace('</body>', () => `<!--\n${licenses.join('\n')}-->\n<script type="module">${code}</script>\n</body>`)
        delete bundle[script.fileName]
        delete bundle[style.fileName]
        if (!page.includes('<style>') || Object.keys(bundle).some(file => !file.endsWith('.html')) ||
          /<(script|link)\b[^>]*(src|href)="\.\//.test(page)) {
          throw new Error('发现未内联的脚本、样式或模型资源')
        }
        return page
      },
    },
  }
}
