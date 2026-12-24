export function closeOnBackdrop(event: MouseEvent) {
  const dialog = event.currentTarget as HTMLDialogElement
  if (event.target !== dialog) return
  const rect = dialog.getBoundingClientRect()
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
}

/** 仅读取部署页开头的版本元信息，兼容忽略 Range 的静态文件服务。 */
export async function deployedVersion(signal: AbortSignal) {
  const response = await fetch(location.pathname, {
    cache: 'no-store', headers: { Range: 'bytes=0-2047' }, signal,
  })
  if (!response.ok || !response.body) throw new Error('读取页面失败')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let html = ''
  try {
    while (html.length < 2048 && !html.includes('</head>')) {
      const { done, value } = await reader.read()
      if (done) break
      html += decoder.decode(value, { stream: true })
      const found = html.match(/name="application-version" content="([0-9.]+)"/)?.[1]
      if (found) return found
    }
    throw new Error('页面缺少版本号')
  } finally {
    await reader.cancel()
  }
}
