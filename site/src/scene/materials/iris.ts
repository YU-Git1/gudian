import { DataTexture, LinearFilter, LinearMipmapLinearFilter } from 'three'
import left from '../../assets/textures/iris-left.jpg'
import right from '../../assets/textures/iris-right.jpg'

/** 三种渲染模式共用同一套纹理和 uniforms。图像解码前保留着色器的程序化虹膜。 */
function createIris(source: string, invalidate: () => void) {
  const image = new Image()
  const uIrisTex = { value: null as DataTexture | null }
  const uIrisOn = { value: 0 }
  image.onload = () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const context = canvas.getContext('2d')
    if (!context) return
    context.translate(0, 512)
    context.scale(1, -1)
    context.drawImage(image, 0, 0, 512, 512)
    const data = context.getImageData(0, 0, 512, 512).data
    const texture = new DataTexture(new Uint8Array(data.buffer), 512, 512)
    texture.minFilter = LinearMipmapLinearFilter
    texture.magFilter = LinearFilter
    texture.generateMipmaps = true
    texture.needsUpdate = true
    uIrisTex.value = texture
    uIrisOn.value = 1
    invalidate()
  }
  image.src = source
  return {
    uniforms: { uIrisTex, uIrisOn },
    dispose() {
      image.onload = null
      uIrisTex.value?.dispose()
    },
  }
}

export function createEyes(invalidate: () => void) {
  return { L: createIris(left, invalidate), R: createIris(right, invalidate) }
}

export type Eyes = ReturnType<typeof createEyes>
