import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

// Openbox can report true at show, false while mapping the window (observed
// up to 24 ms later), then true. Count only fresh, spaced reads after the
// control probe. Repeated immediate reads could all precede that transition.
const SAMPLE_GAP_MS = 40
const REQUIRED_READINGS = 3
const TIMEOUT_MS = 1500

export async function assertWidgetAlwaysOnTop({
  widgetId, readWidgets, log, now = () => performance.now(), pause = delay,
}) {
  const start = now()
  const deadline = start + TIMEOUT_MS
  const samples = []
  let streak = 0
  let lastCounted

  try {
    for (;;) {
      const remaining = deadline - now()
      if (remaining <= 0) break
      // Cap the inspector call too. Its default timeout exceeds this whole check.
      const widgets = await readWidgets(Math.ceil(remaining))
      const at = now()
      const states = widgets.map(w => `#${w.id}=${w.visible ? w.alwaysOnTop : 'hidden'}`)
      samples.push(`${Math.round(at - start)}ms[${states.join(',')}]`)
      assert.equal(widgets.length, 1, 'Expected exactly one widget while checking always-on-top.')
      const [widget] = widgets
      assert.equal(widget.id, widgetId, 'The widget was replaced while checking always-on-top.')
      assert.equal(widget.visible, true, 'The widget became hidden while checking always-on-top.')
      if (at >= deadline) break

      if (widget.alwaysOnTop !== true) {
        streak = 0
      } else if (streak === 0 || at - lastCounted >= SAMPLE_GAP_MS) {
        lastCounted = at
        if (++streak === REQUIRED_READINGS) return
      }
      if (deadline - at <= SAMPLE_GAP_MS) break
      await pause(SAMPLE_GAP_MS)
    }
    assert.fail('A widget must float above other applications.')
  } finally {
    log(`always-on-top widget ${widgetId} after ${Math.round(now() - start)}ms: ${samples.join(' ')}`)
  }
}
