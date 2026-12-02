import { createEffect, onCleanup, untrack } from "solid-js"
import { createStore } from "solid-js/store"
import { observeReducedMotion, prefersReducedMotion } from "@opencode/ui/motion"
import {
  INITIAL_TAB_TITLE_SCROLL_STATE,
  TAB_TITLE_SCROLL_SPEED,
  transitionTabTitleScroll,
  type TabTitleScrollEffect,
  type TabTitleScrollEvent,
} from "./tab-title-scroll-machine"

export function createTabTitleScroll(options: {
  title: () => HTMLElement
  text: () => HTMLElement
  overflow: () => boolean
  paused: () => boolean
}) {
  const [environment, setEnvironment] = createStore({ visible: false, reduced: prefersReducedMotion() })
  let state = INITIAL_TAB_TITLE_SCROLL_STATE
  let animation: Animation | undefined
  let delay: ReturnType<typeof setTimeout> | undefined

  const dispatch = (event: TabTitleScrollEvent) => {
    const next = transitionTabTitleScroll(state, event)
    state = next.state
    next.effects.forEach(run)
  }

  const cancelDelay = () => {
    if (delay === undefined) return
    clearTimeout(delay)
    delay = undefined
  }

  const cancelAnimation = () => {
    if (!animation) return
    animation.onfinish = null
    animation.cancel()
    animation = undefined
  }

  const pauseStatus = () => options.paused() || !environment.visible

  const relayout = () =>
    dispatch({
      type: "layout.changed",
      overflow: options.overflow(),
      enabled: !environment.reduced,
      paused: pauseStatus(),
    })

  const run = (effect: TabTitleScrollEffect) => {
    if (effect.type === "delay.start") {
      cancelDelay()
      delay = setTimeout(() => {
        delay = undefined
        dispatch({ type: "delay.elapsed" })
      }, effect.duration)

      return
    }

    if (effect.type === "delay.cancel") return cancelDelay()

    if (effect.type === "animation.cancel") return cancelAnimation()

    if (effect.type === "animation.pause") return animation?.pause()

    if (effect.type === "animation.resume") return animation?.play()

    if (effect.type !== "animation.start") return
    cancelAnimation()
    const title = options.title()
    const text = options.text()

    if (!title || !text) return
    const distance = text.scrollWidth - title.clientWidth

    if (distance <= 1) {
      dispatch({ type: "animation.finished" })

      return
    }

    // Transform the text instead of driving scrollLeft per frame, so the browser can animate it on the compositor.
    const direction = getComputedStyle(title).direction === "rtl" ? 1 : -1
    const end = distance * direction
    const from = effect.direction === "backward" ? end : 0
    const to = effect.direction === "backward" ? 0 : end
    animation = text.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], {
      duration: (distance / TAB_TITLE_SCROLL_SPEED) * 1_000,
      easing: "linear",
      fill: "forwards",
    })
    animation.onfinish = () => dispatch({ type: "animation.finished" })
  }

  // Hover, focus and viewport visibility pause the current animation; they do not reset its position.
  createEffect(() => {
    const overflow = options.overflow()
    const reduced = environment.reduced

    dispatch({
      type: "layout.changed",
      overflow,
      enabled: !reduced,
      paused: untrack(pauseStatus),
    })
  })

  createEffect(() => dispatch({ type: "pause.changed", paused: pauseStatus() }))

  createEffect(() => {
    onCleanup(observeReducedMotion(() => setEnvironment("reduced", prefersReducedMotion())))
  })

  createEffect(() => {
    const title = options.title()

    if (!title) return

    if (typeof IntersectionObserver === "undefined") {
      setEnvironment("visible", true)

      return
    }

    const observer = new IntersectionObserver((entries) => {
      setEnvironment("visible", entries.some((entry) => entry.isIntersecting))
    })

    observer.observe(title)
    onCleanup(() => observer.disconnect())
  })

  onCleanup(() => dispatch({ type: "disposed" }))

  return { relayout: () => untrack(relayout) }
}
