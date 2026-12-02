export const TAB_TITLE_SCROLL_DELAY_MS = 1_000

export const TAB_TITLE_SCROLL_SPEED = 24

export type TabTitleScrollState =
  | { readonly status: "idle" }
  | { readonly status: "waiting"; readonly paused: boolean }
  | { readonly status: "scrolling"; readonly paused: boolean }
  | { readonly status: "ended" }
  | { readonly status: "disposed" }

export type TabTitleScrollEvent =
  | {
      readonly type: "layout.changed"
      readonly overflow: boolean
      readonly enabled: boolean
      readonly paused: boolean
    }
  | { readonly type: "pause.changed"; readonly paused: boolean }
  | { readonly type: "delay.elapsed" }
  | { readonly type: "animation.finished" }
  | { readonly type: "disposed" }

export type TabTitleScrollEffect =
  | { readonly type: "delay.start" }
  | { readonly type: "delay.cancel" }
  | { readonly type: "animation.start" }
  | { readonly type: "animation.pause" }
  | { readonly type: "animation.resume" }
  | { readonly type: "animation.cancel" }

export type TabTitleScrollTransition = {
  readonly state: TabTitleScrollState
  readonly effects: readonly TabTitleScrollEffect[]
}

export const INITIAL_TAB_TITLE_SCROLL_STATE: TabTitleScrollState = Object.freeze({ status: "idle" })

const NONE: readonly TabTitleScrollEffect[] = Object.freeze([])

const DELAY_START: readonly TabTitleScrollEffect[] = Object.freeze([{ type: "delay.start" }])

const DELAY_CANCEL: readonly TabTitleScrollEffect[] = Object.freeze([{ type: "delay.cancel" }])

const RESET: readonly TabTitleScrollEffect[] = Object.freeze([{ type: "delay.cancel" }, { type: "animation.cancel" }])

const RESTART: readonly TabTitleScrollEffect[] = Object.freeze([...RESET, { type: "delay.start" }])

export function transitionTabTitleScroll(
  state: TabTitleScrollState,
  event: TabTitleScrollEvent,
): TabTitleScrollTransition {
  if (state.status === "disposed") return { state, effects: NONE }

  if (event.type === "disposed") return { state: { status: "disposed" }, effects: RESET }

  if (event.type === "layout.changed") {
    if (!event.overflow || !event.enabled) {
      if (state.status === "idle") return { state, effects: NONE }

      return { state: { status: "idle" }, effects: RESET }
    }

    return {
      state: { status: "waiting", paused: event.paused },
      effects: event.paused ? RESET : RESTART,
    }
  }

  if (event.type === "pause.changed") {
    if (state.status !== "waiting" && state.status !== "scrolling") return { state, effects: NONE }

    if (state.paused === event.paused) return { state, effects: NONE }

    const paused = { ...state, paused: event.paused }

    if (state.status === "waiting") {
      return { state: paused, effects: event.paused ? DELAY_CANCEL : DELAY_START }
    }

    return { state: paused, effects: [event.paused ? { type: "animation.pause" } : { type: "animation.resume" }] }
  }

  if (event.type === "delay.elapsed") {
    if (state.status !== "waiting" || state.paused) return { state, effects: NONE }

    return { state: { status: "scrolling", paused: false }, effects: [{ type: "animation.start" }] }
  }

  if (state.status !== "scrolling") return { state, effects: NONE }

  return { state: { status: "ended" }, effects: NONE }
}
