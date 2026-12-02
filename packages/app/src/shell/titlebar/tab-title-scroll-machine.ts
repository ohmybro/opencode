export const TAB_TITLE_SCROLL_DELAY_MS = 1_000

export const TAB_TITLE_SCROLL_TURN_DELAY_MS = 1_200

export const TAB_TITLE_SCROLL_SPEED = 24

type Direction = "forward" | "backward"

export type TabTitleScrollState =
  | { readonly status: "idle" }
  | {
      readonly status: "waiting"
      readonly paused: boolean
      readonly direction: Direction
      readonly delay: number
    }
  | { readonly status: "scrolling"; readonly paused: boolean; readonly direction: Direction }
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
  | { readonly type: "delay.start"; readonly duration: number }
  | { readonly type: "delay.cancel" }
  | { readonly type: "animation.start"; readonly direction: Direction }
  | { readonly type: "animation.pause" }
  | { readonly type: "animation.resume" }
  | { readonly type: "animation.cancel" }

export type TabTitleScrollTransition = {
  readonly state: TabTitleScrollState
  readonly effects: readonly TabTitleScrollEffect[]
}

export const INITIAL_TAB_TITLE_SCROLL_STATE: TabTitleScrollState = Object.freeze({ status: "idle" })

const NONE: readonly TabTitleScrollEffect[] = Object.freeze([])

const DELAY_CANCEL: readonly TabTitleScrollEffect[] = Object.freeze([{ type: "delay.cancel" }])

const RESET: readonly TabTitleScrollEffect[] = Object.freeze([{ type: "delay.cancel" }, { type: "animation.cancel" }])

const RESTART: readonly TabTitleScrollEffect[] = Object.freeze([
  ...RESET,
  { type: "delay.start", duration: TAB_TITLE_SCROLL_DELAY_MS },
])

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
      state: {
        status: "waiting",
        paused: event.paused,
        direction: "forward",
        delay: TAB_TITLE_SCROLL_DELAY_MS,
      },
      effects: event.paused ? RESET : RESTART,
    }
  }

  if (event.type === "pause.changed") {
    if (state.status !== "waiting" && state.status !== "scrolling") return { state, effects: NONE }

    if (state.paused === event.paused) return { state, effects: NONE }

    const paused = { ...state, paused: event.paused }

    if (state.status === "waiting") {
      return {
        state: paused,
        effects: event.paused ? DELAY_CANCEL : [{ type: "delay.start", duration: state.delay }],
      }
    }

    return { state: paused, effects: [event.paused ? { type: "animation.pause" } : { type: "animation.resume" }] }
  }

  if (event.type === "delay.elapsed") {
    if (state.status !== "waiting" || state.paused) return { state, effects: NONE }

    return {
      state: { status: "scrolling", paused: false, direction: state.direction },
      effects: [{ type: "animation.start", direction: state.direction }],
    }
  }

  if (state.status !== "scrolling") return { state, effects: NONE }

  return {
    state: {
      status: "waiting",
      paused: false,
      direction: state.direction === "forward" ? "backward" : "forward",
      delay: TAB_TITLE_SCROLL_TURN_DELAY_MS,
    },
    effects: [{ type: "delay.start", duration: TAB_TITLE_SCROLL_TURN_DELAY_MS }],
  }
}
