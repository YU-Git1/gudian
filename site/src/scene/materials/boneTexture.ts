import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils, RepeatWrapping } from 'three'

const size = 512
const index = (x: number, y: number) => (y & 511) * size + (x & 511)
const smooth = (t: number) => t * t * (3 - 2 * t)
const byte = (t: number) => Math.round(MathUtils.clamp(t, 0, 255))

// 固定种子使同一个分件在每次打开时都有相同的骨面纹理。
function sample(x: number, y: number, seed: number) {
  let value = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177)
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  value ^= value >>> 16
  return (value >>> 0) / 4294967295
}

function noise(u: number, v: number, width: number, height: number, seed: number) {
  const x = u * width, y = v * height
  const i = Math.floor(x), j = Math.floor(y)
  const fx = smooth(x - i), fy = smooth(y - j)
  const x0 = ((i % width) + width) % width, x1 = (x0 + 1) % width
  const y0 = ((j % height) + height) % height, y1 = (y0 + 1) % height
  const top = sample(x0, y0, seed), bottom = sample(x0, y1, seed)
  const a = top + (sample(x1, y0, seed) - top) * fx
  const b = bottom + (sample(x1, y1, seed) - bottom) * fx
  return a + (b - a) * fy
}

function fbm(u: number, v: number, width: number, height: number, octaves: number, seed: number) {
  let amplitude = 0.5, sum = 0, weight = 0
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * noise(u, v, width << i, height << i, seed + i * 31)
    weight += amplitude
    amplitude *= 0.5
  }
  return sum / weight
}

function pores() {
  const field = new Float32Array(size * size)
  for (let i = 0; i < 780; i++) {
    const x = size * sample(i, 0, 217), y = size * sample(i, 1, 217)
    const radius = 2.3 + 3.4 * sample(i, 2, 217) ** 2
    const aspect = 1 + 0.75 * sample(i, 3, 217)
    const angle = Math.PI * sample(i, 4, 217)
    const cos = Math.cos(angle), sin = Math.sin(angle)
    const depth = 0.25 + 0.75 * sample(i, 5, 217)
    for (let row = Math.ceil(y - radius); row <= y + radius; row++) {
      for (let col = Math.ceil(x - radius); col <= x + radius; col++) {
        const u = (col - x) / radius, v = (row - y) / radius
        const dx = u * cos + v * sin, dy = (v * cos - u * sin) * aspect
        const intensity = Math.max(0, 1 - dx * dx - dy * dy)
        const pixel = index(col, row)
        field[pixel] = Math.max(field[pixel], depth * intensity ** 3)
      }
    }
  }
  return field
}

/** R、B 存基色与粗糙度，G、A 存横纵两个方向上的高度差。 */
export function createBoneTexture(maxAnisotropy: number) {
  const field = pores()
  const pixels = new Uint8Array(size * size * 4)
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const u = col / size, v = row / size, i = index(col, row)
      const grain = fbm(u, v, 3, 3, 3, 7)
      const fine = fbm(u, v, 9, 9, 3, 41)
      const streak = fbm(u, v, 3, 9, 2, 83)
      const pore = field[i] * (0.25 + 0.75 * MathUtils.smoothstep(grain, 0.3, 0.72))
      const detail = fbm(u + 0.021 * fine, v + 0.031 * streak, 36, 83, 3, 311) - 0.5
      const value = 0.8 + 0.26 * (fine - 0.5) + 0.14 * (streak - 0.5) + 0.12 * detail - 0.18 * pore
      const roughness = 0.16 + 0.7 * MathUtils.smoothstep(grain, 0.4, 0.84) + 0.22 * (streak - 0.5) + 0.1 * pore
      pixels[i * 4] = byte(value * 255)
      pixels[i * 4 + 2] = byte(roughness * 255)
      field[i] = 0.34 * fine + 0.1 * grain + 0.21 * detail - 0.25 * pore
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const offset = index(x, y) * 4
      pixels[offset + 1] = byte(128 + 255 * (field[index(x + 1, y)] - field[index(x - 1, y)]))
      pixels[offset + 3] = byte(128 + 255 * (field[index(x, y + 1)] - field[index(x, y - 1)]))
    }
  }

  const texture = new DataTexture(pixels, size, size)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = Math.min(2, maxAnisotropy)
  texture.needsUpdate = true
  return texture
}
