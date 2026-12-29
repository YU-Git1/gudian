import { categoryOf, parts, type Category } from './parts.ts'

export type SoloGroup = Exclude<Category, 'bone' | 'teeth'>
export type DentalMode = 'arch' | 'spread'

export function isOnlyGroup(hidden: ReadonlySet<string>, group: SoloGroup) {
  return parts.every(p => hidden.has(p.id) === (categoryOf(p) !== group))
}

export function isAllGroup(hidden: ReadonlySet<string>, group: SoloGroup) {
  return parts.every(p => categoryOf(p) !== group || !hidden.has(p.id))
}

export function dentalMode(hidden: ReadonlySet<string>, spread: boolean) {
  const teeth = parts.filter(p => p.fdi)
  const full = teeth.every(p => !hidden.has(p.id))
  if (spread && full) return 'spread'
  // 仅看牙列只在画面只剩恒牙时成立；叠加肌肉等其它分类后不再算牙列模式。
  if (full && hidden.size === parts.length - teeth.length) return 'arch'
  if (hidden.size === 0) return 'all'
  return ''
}

export function hideExcept(ids: Iterable<string>) {
  const visible = new Set(ids)
  return new Set(parts.filter(part => !visible.has(part.id)).map(part => part.id))
}

export function changeVisibility(hidden: ReadonlySet<string>, ids: string[], hide: boolean) {
  const result = new Set(hidden)
  for (const id of ids) {
    if (hide) result.add(id)
    else result.delete(id)
  }
  return result.size === parts.length ? null : result
}
