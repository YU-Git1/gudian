import type { Plugin } from 'vite'

/** 两个入口均从站点根路径加载同一套静态资源。 */
export function webPage(): Plugin {
  return {
    name: 'gudian-web-page',
    apply: 'build',
    enforce: 'post',
    // file: 下浏览器不允许直接加载本地 ES 模块和二进制文件。保留双击及分件参数。
    transformIndexHtml() {
      return [{
        tag: 'script',
        injectTo: 'head-prepend',
        children: String.raw`if (location.protocol === 'file:') {
  const offline = new URL(location.href)
  offline.pathname = offline.pathname.replace(/\/(?:dist\/)?(?:share\/)?[^/]*$/, '/dist-offline/index.html')
  location.replace(offline)
}`,
      }]
    },
    generateBundle(_, bundle) {
      const page = bundle['index.html']
      if (page?.type !== 'asset') throw new Error('未生成站点首页')
      this.emitFile({ type: 'asset', fileName: 'share/index.html', source: page.source })
    },
  }
}
