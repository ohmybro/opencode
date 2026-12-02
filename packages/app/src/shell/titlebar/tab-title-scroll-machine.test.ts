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

const scrolling = () =>
  replay([
    { type: "layout.changed", overflow: true, enabled: true, paused: false },
    { type: "delay.elapsed" },
  ]).state

describe("tab title scroll machine", () => {
  test("waits before revealing an overflowing title", () => {
    const result = transitionTabTitleScroll(INITIAL_TAB_TITLE_SCROLL_STATE, {
      type: "layout.changed",
      overflow: true,
      enabled: true,
      paused: false,
    })

    expect(result.state).toEqual({ status: "waiting", paused: false })
    expect(result.effects).toContainEqual({ type: "delay.start" })
  })

  test("stays idle when reduced motion disables scrolling", () => {
    const result = replay([
      { type: "layout.changed", overflow: true, enabled: false, paused: false },
      { type: "delay.elapsed" },
    ])

    expect(result.state).toEqual({ status: "idle" })
    expect(result.effects).not.toContainEqual({ type: "delay.start" })
    expect(result.effects).not.toContainEqual({ type: "animation.start" })
  })

  test("starts the animation when the initial delay ends", () => {
    const waiting = replay([{ type: "layout.changed", overflow: true, enabled: true, paused: false }]).state
    const result = transitionTabTitleScroll(waiting, { type: "delay.elapsed" })

    expect(result).toEqual({ state: { status: "scrolling", paused: false }, effects: [{ type: "animation.start" }] })
  })

  test("holds the initial delay while the tab is or remains paused", () => {
    const waiting = transitionTabTitleScroll(INITIAL_TAB_TITLE_SCROLL_STATE, {
      type: "layout.changed",
      overflow: true,
      enabled: true,
      paused: true,
    })

    expect(waiting.state).toEqual({ status: "waiting", paused: true })
    expect(waiting.effects).not.toContainEqual({ type: "delay.start" })
    expect(transitionTabTitleScroll(waiting.state, { type: "delay.elapsed" })).toEqual({
      state: waiting.state,
      effects: [],
    })
  })

  test("cancels and restarts the initial delay when paused", () => {
    const waiting = replay([{ type: "layout.changed", overflow: true, enabled: true, paused: false }]).state
    const paused = transitionTabTitleScroll(waiting, { type: "pause.changed", paused: true })
    const resumed = transitionTabTitleScroll(paused.state, { type: "pause.changed", paused: false })

    expect(paused.state).toEqual({ status: "waiting", paused: true })
    expect(paused.effects).toEqual([{ type: "delay.cancel" }])
    expect(resumed.state).toEqual({ status: "waiting", paused: false })
    expect(resumed.effects).toEqual([{ type: "delay.start" }])
  })

  test("pauses and resumes a moving title without restarting it", () => {
    const paused = transitionTabTitleScroll(scrolling(), { type: "pause.changed", paused: true })
    const resumed = transitionTabTitleScroll(paused.state, { type: "pause.changed", paused: false })

    expect(paused.state).toEqual({ status: "scrolling", paused: true })
    expect(paused.effects).toEqual([{ type: "animation.pause" }])
    expect(resumed.state).toEqual({ status: "scrolling", paused: false })
    expect(resumed.effects).toEqual([{ type: "animation.resume" }])
  })

  test("stays at the end after the title has fully appeared", () => {
    const ended = transitionTabTitleScroll(scrolling(), { type: "animation.finished" })

    expect(ended).toEqual({ state: { status: "ended" }, effects: [] })
    expect(transitionTabTitleScroll(ended.state, { type: "pause.changed", paused: true })).toEqual({
      state: ended.state,
      effects: [],
    })
  })

  test("cancels a moving title when overflow or motion preference changes", () => {
    const stopped = replay([{ type: "layout.changed", overflow: false, enabled: true, paused: false }], scrolling())
    const reduced = replay([{ type: "layout.changed", overflow: true, enabled: false, paused: false }], scrolling())

    expect(stopped.state).toEqual({ status: "idle" })
    expect(reduced.state).toEqual({ status: "idle" })

    for (const result of [stopped, reduced]) {
      expect(result.effects).toContainEqual({ type: "animation.cancel" })
      expect(result.effects).not.toContainEqual({ type: "animation.start" })
    }
  })

  test("restarts from the beginning after a new layout", () => {
    const result = transitionTabTitleScroll(scrolling(), {
      type: "layout.changed",
      overflow: true,
      enabled: true,
      paused: false,
    })

    expect(result.state).toEqual({ status: "waiting", paused: false })
    expect(result.effects).toContainEqual({ type: "animation.cancel" })
    expect(result.effects.at(-1)).toEqual({ type: "delay.start" })
  })

  test("ignores late events after disposal", () => {
    const disposed = transitionTabTitleScroll(scrolling(), { type: "disposed" })
    const next = transitionTabTitleScroll(disposed.state, { type: "delay.elapsed" })

    expect(disposed.state).toEqual({ status: "disposed" })
    expect(next).toEqual({ state: disposed.state, effects: [] })
  })
})
