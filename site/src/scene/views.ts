import { Vector3 } from 'three'

export const views = {
  front: [0, 0, 1],
  third: [0.5, 0, 0.8660254],
  oblique: [1, 0, 1],
  side: [1, 0, 0],
  back: [0, 0, -1],
  top: [0, 1, 0],
  bottom: [0, -1, 0],
} as const

export type View = keyof typeof views

export const viewNames: Record<View, string> = {
  front: '正面', third: '1/3 侧', oblique: '3/4 侧', side: '侧面', back: '背面', top: '顶面', bottom: '底面',
}

export const viewIds = Object.keys(views) as View[]
const directions = viewIds.map(id => new Vector3(...views[id]).normalize())

export function matchView(direction: Vector3): View | null {
  const index = directions.findIndex(vector => vector.dot(direction) > 0.99995)
  return viewIds[index] ?? null
}
