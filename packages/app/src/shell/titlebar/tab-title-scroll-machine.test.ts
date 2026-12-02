import { describe, expect, test } from "bun:test"
import {
  INITIAL_TAB_TITLE_SCROLL_STATE,
  transitionTabTitleScroll,
  type TabTitleScrollEffect,
  type TabTitleScrollEvent,
  type TabTitleScrollState,
} from "./tab-title-scroll-machine"

function replay(events: TabTitleScrollEvent[], state: TabTitleScrollState = INITIAL_TAB_TITLE_SCROLL_STATE) {
  return events.reduce<{ state: TabTitleScrollState; effects: TabTitleScrollEffect[] }>(
    (acc, event) => {
      const next = transitionTabTitleScroll(acc.state, event)

      return { state: next.state, effects: [...acc.effects, ...next.effects] }
    },
    { state, effects: [] },
  )
}

const layout = { type: "layout.changed", overflow: true, enabled: true, paused: false } as const

const scrolling = () => replay([layout, { type: "delay.elapsed" }]).state

const reverseScrolling = () =>
  replay([layout, { type: "delay.elapsed" }, { type: "animation.finished" }, { type: "delay.elapsed" }]).state

describe("tab title scroll machine", () => {
  test("waits before revealing an overflowing title", () => {
    const result = transitionTabTitleScroll(INITIAL_TAB_TITLE_SCROLL_STATE, layout)

    expect(result.state).toEqual({
      status: "waiting",
      paused: false,
      direction: "forward",
      delay: 1_000,
    })
    expect(result.effects).toContainEqual({ type: "delay.start", duration: 1_000 })
  })

  test("stays idle when reduced motion disables scrolling", () => {
    const result = replay([
      { type: "layout.changed", overflow: true, enabled: false, paused: false },
      { type: "delay.elapsed" },
    ])

    expect(result.state).toEqual({ status: "idle" })
    expect(result.effects).not.toContainEqual({ type: "delay.start", duration: 1_000 })
    expect(result.effects).not.toContainEqual({ type: "animation.start", direction: "forward" })
  })

  test("starts the forward animation when the initial delay ends", () => {
    const waiting = replay([layout]).state
    const result = transitionTabTitleScroll(waiting, { type: "delay.elapsed" })

    expect(result).toEqual({
      state: { status: "scrolling", paused: false, direction: "forward" },
      effects: [{ type: "animation.start", direction: "forward" }],
    })
  })

  test("holds the initial delay while the tab is or remains paused", () => {
    const waiting = transitionTabTitleScroll(INITIAL_TAB_TITLE_SCROLL_STATE, { ...layout, paused: true })

    expect(waiting.state).toEqual({
      status: "waiting",
      paused: true,
      direction: "forward",
      delay: 1_000,
    })
    expect(waiting.effects).not.toContainEqual({ type: "delay.start", duration: 1_000 })
    expect(transitionTabTitleScroll(waiting.state, { type: "delay.elapsed" })).toEqual({
      state: waiting.state,
      effects: [],
    })
  })

  test("cancels and restarts the initial delay when paused", () => {
    const waiting = replay([layout]).state
    const paused = transitionTabTitleScroll(waiting, { type: "pause.changed", paused: true })
    const resumed = transitionTabTitleScroll(paused.state, { type: "pause.changed", paused: false })

    expect(paused.state).toEqual({ status: "waiting", paused: true, direction: "forward", delay: 1_000 })
    expect(paused.effects).toEqual([{ type: "delay.cancel" }])
    expect(resumed.state).toEqual({ status: "waiting", paused: false, direction: "forward", delay: 1_000 })
    expect(resumed.effects).toEqual([{ type: "delay.start", duration: 1_000 }])
  })

  test("pauses and resumes a moving title without restarting it", () => {
    const paused = transitionTabTitleScroll(scrolling(), { type: "pause.changed", paused: true })
    const resumed = transitionTabTitleScroll(paused.state, { type: "pause.changed", paused: false })

    expect(paused.state).toEqual({ status: "scrolling", paused: true, direction: "forward" })
    expect(paused.effects).toEqual([{ type: "animation.pause" }])
    expect(resumed.state).toEqual({ status: "scrolling", paused: false, direction: "forward" })
    expect(resumed.effects).toEqual([{ type: "animation.resume" }])
  })

  test("pauses at each end and alternates direction forever", () => {
    const forward = transitionTabTitleScroll(scrolling(), { type: "animation.finished" })

    expect(forward).toEqual({
      state: { status: "waiting", paused: false, direction: "backward", delay: 1_200 },
      effects: [{ type: "delay.start", duration: 1_200 }],
    })
    const backward = transitionTabTitleScroll(forward.state, { type: "delay.elapsed" })
    expect(backward).toEqual({
      state: { status: "scrolling", paused: false, direction: "backward" },
      effects: [{ type: "animation.start", direction: "backward" }],
    })
    const home = transitionTabTitleScroll(backward.state, { type: "animation.finished" })
    expect(home).toEqual({
      state: { status: "waiting", paused: false, direction: "forward", delay: 1_200 },
      effects: [{ type: "delay.start", duration: 1_200 }],
    })
    expect(transitionTabTitleScroll(home.state, { type: "delay.elapsed" })).toEqual({
      state: { status: "scrolling", paused: false, direction: "forward" },
      effects: [{ type: "animation.start", direction: "forward" }],
    })
  })

  test("keeps the end pause and reverse direction when resumed", () => {
    const waiting = replay([layout, { type: "delay.elapsed" }, { type: "animation.finished" }]).state
    const paused = transitionTabTitleScroll(waiting, { type: "pause.changed", paused: true })
    const resumed = transitionTabTitleScroll(paused.state, { type: "pause.changed", paused: false })

    expect(paused.state).toEqual({ status: "waiting", paused: true, direction: "backward", delay: 1_200 })
    expect(resumed.state).toEqual({ status: "waiting", paused: false, direction: "backward", delay: 1_200 })
    expect(resumed.effects).toEqual([{ type: "delay.start", duration: 1_200 }])
  })

  test("pauses and resumes a reverse animation", () => {
    const paused = transitionTabTitleScroll(reverseScrolling(), { type: "pause.changed", paused: true })
    const resumed = transitionTabTitleScroll(paused.state, { type: "pause.changed", paused: false })

    expect(paused.state).toEqual({ status: "scrolling", paused: true, direction: "backward" })
    expect(paused.effects).toEqual([{ type: "animation.pause" }])
    expect(resumed.state).toEqual({ status: "scrolling", paused: false, direction: "backward" })
    expect(resumed.effects).toEqual([{ type: "animation.resume" }])
  })

  test("cancels a moving title when overflow or motion preference changes", () => {
    const stopped = replay([{ type: "layout.changed", overflow: false, enabled: true, paused: false }], scrolling())
    const reduced = replay([{ type: "layout.changed", overflow: true, enabled: false, paused: false }], scrolling())

    expect(stopped.state).toEqual({ status: "idle" })
    expect(reduced.state).toEqual({ status: "idle" })

    for (const result of [stopped, reduced]) {
      expect(result.effects).toContainEqual({ type: "animation.cancel" })
      expect(result.effects).not.toContainEqual({ type: "animation.start", direction: "forward" })
    }
  })

  test("restarts forward after a new layout", () => {
    const result = transitionTabTitleScroll(reverseScrolling(), layout)

    expect(result.state).toEqual({ status: "waiting", paused: false, direction: "forward", delay: 1_000 })
    expect(result.effects).toContainEqual({ type: "animation.cancel" })
    expect(result.effects.at(-1)).toEqual({ type: "delay.start", duration: 1_000 })
  })

  test("ignores finish, pause and delay events outside their phases", () => {
    const idle = transitionTabTitleScroll(INITIAL_TAB_TITLE_SCROLL_STATE, { type: "animation.finished" })
    const waiting = transitionTabTitleScroll(replay([layout]).state, { type: "animation.finished" })

    expect(idle).toEqual({ state: INITIAL_TAB_TITLE_SCROLL_STATE, effects: [] })
    expect(waiting.effects).toEqual([])
    expect(waiting.state).toMatchObject({ status: "waiting", direction: "forward" })
  })

  test("ignores late events after disposal", () => {
    const disposed = transitionTabTitleScroll(scrolling(), { type: "disposed" })
    const next = transitionTabTitleScroll(disposed.state, { type: "animation.finished" })

    expect(disposed.state).toEqual({ status: "disposed" })
    expect(next).toEqual({ state: disposed.state, effects: [] })
  })
})
