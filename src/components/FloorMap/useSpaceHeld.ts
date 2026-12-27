import { useEffect, useState, type RefObject } from 'react'
import { isTyping } from './floorPlanEditor/useKeyboardShortcuts'

/**
 * True while the space bar is held with the pointer over `ref` - the usual
 * "grab the canvas" modifier. Elsewhere on the page space keeps its normal job.
 */
export function useSpaceHeld(ref: RefObject<SVGSVGElement | null>, enabled: boolean): boolean {
  const [held, setHeld] = useState(false)

  useEffect(() => {
    if (!enabled) return
    let down = false
    const set = (on: boolean) => {
      down = on
      setHeld(on)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || isTyping(e.target)) return
      if (!down && !ref.current?.matches(':hover')) return
      // Also stops page scroll and re-pressing the last clicked toolbar button.
      e.preventDefault()
      if (!down) set(true)
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !down) return
      e.preventDefault()
      set(false)
    }
    const onBlur = () => set(false)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      setHeld(false)
    }
  }, [ref, enabled])

  return held
}
