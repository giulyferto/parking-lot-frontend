import type { Spot } from '../../types'

/** The numbers already used with `prefix`: "A-07" uses 7 for "A-", nothing for "". */
export function usedNumbers(codes: Iterable<string>, prefix: string): Set<number> {
  const used = new Set<number>()
  for (const code of codes) {
    if (!code.startsWith(prefix)) continue
    const digits = code.slice(prefix.length)
    if (/^\d+$/.test(digits)) used.add(Number(digits))
  }
  return used
}

/**
 * The lowest number from `from` up where `count` consecutive ones are free.
 * Gaps left by deleted bays are reused, but only when the whole row fits, so
 * a row's numbers never skip.
 */
export function firstFreeRun(used: ReadonlySet<number>, count: number, from = 1): number {
  let start = from
  for (let i = 0; i < count; i++) {
    if (used.has(start + i)) {
      start += i + 1
      i = -1
    }
  }
  return start
}

export interface CodeChange {
  spot: Spot
  code: string
}

/**
 * Closes the gaps in a floor's numbering: each prefix is renumbered from 1,
 * keeping the current order and zero-padding. Codes that don't end in a
 * number are left alone. Returns only the bays whose code changes.
 */
export function renumberPlan(spots: Spot[]): CodeChange[] {
  const groups = new Map<string, { spot: Spot; digits: string }[]>()
  for (const spot of spots) {
    const match = /^(.*?)(\d+)$/.exec(spot.code)
    if (!match) continue
    const group = groups.get(match[1]) ?? []
    group.push({ spot, digits: match[2] })
    groups.set(match[1], group)
  }
  const changes: CodeChange[] = []
  for (const [prefix, group] of groups) {
    const padded = group.some((g) => g.digits.length > 1 && g.digits.startsWith('0'))
    const width = padded ? Math.min(...group.map((g) => g.digits.length)) : 0
    group.sort((a, b) => Number(a.digits) - Number(b.digits) || a.spot.code.localeCompare(b.spot.code))
    group.forEach(({ spot }, i) => {
      const code = prefix + String(i + 1).padStart(width, '0')
      if (code !== spot.code) changes.push({ spot, code })
    })
  }
  return changes
}
