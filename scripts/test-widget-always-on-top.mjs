import assert from 'node:assert/strict'
import test from 'node:test'
import { assertWidgetAlwaysOnTop } from './lib/widget-always-on-top.mjs'

const visible = (alwaysOnTop = true) => ({ id: 5, visible: true, alwaysOnTop })

// Virtual time lets the inspector deliver even a burst of observations before
// the requested sampling interval has passed. Use the real polling loop.
function fixture(windowsAt, times = []) {
  let elapsed = 0
  const reads = []
  const messages = []
  const run = () => assertWidgetAlwaysOnTop({
    widgetId: 5,
    now: () => elapsed,
    pause: ms => { elapsed = times[reads.length] ?? elapsed + ms },
    readWidgets: timeoutMs => {
      reads.push(elapsed)
      assert.equal(timeoutMs, Math.ceil(1500 - elapsed))
      return windowsAt(elapsed)
    },
    log: message => messages.push(message),
  })
  return { run, reads, messages }
}

test('a stable widget needs three fresh spaced reads and finishes promptly', async () => {
  const { run, reads, messages } = fixture(() => [visible()])
  await run()
  assert.deepEqual(reads, [0, 40, 80])
  assert.match(messages[0], /80ms\[#5=true\]/)
})

// Visible getter observations from the two Linux/Openbox traces, in ms
// relative to show. Each starts with several true readings before the dip.
const traces = [
  {
    times: [0, 3.503, 3.54, 3.567, 4.189, 4.247, 6.097, 7.72, 7.786, 8.847, 10.769,
      16.207, 32.507, 64.012, 71.902, 77.667, 128.188, 256.425, 512.876, 736.373],
    dip: 7.72, recovery: 16.207, verified: 128.188,
  },
  {
    times: [0, 4.228, 4.255, 4.275, 4.287, 15.259, 15.334, 24.007, 24.063,
      26.818, 32.003, 63.855, 118.181, 120.751, 128.656, 129.093, 257.055, 514.18, 786.557],
    dip: 24.007, recovery: 26.818, verified: 257.055,
  },
]

for (const { times, dip, recovery, verified } of traces) {
  test(`Openbox dip at ${dip} ms resets the streak until three spaced true reads`, async () => {
    const { run, reads, messages } = fixture(t => [visible(t < dip || t >= recovery)], times)
    await run()
    assert.equal(reads.at(-1), verified)
    assert.match(messages[0], /#5=false.*#5=true/)
  })
}

for (const [name, reportsTrue] of [
  ['always false', () => false],
  ['several early true readings then permanently false', t => t < 24],
  ['only two consecutive true readings at a time', t => t % 120 !== 0],
]) {
  test(`${name} fails within the deadline`, async () => {
    const { run, reads, messages } = fixture(t => [visible(reportsTrue(t))], [0, 4, 8, 24, 40])
    await assert.rejects(run, /A widget must float above other applications/)
    assert.ok(reads.at(-1) >= 1460 && reads.at(-1) < 1500)
    assert.match(messages[0], /#5=false/)
  })
}

for (const [name, changed, reason] of [
  ['disappears', [], /exactly one widget/],
  ['hides', [{ ...visible(), visible: false }], /became hidden/],
  ['is replaced', [{ ...visible(), id: 6 }], /was replaced/],
  ['gains a companion', [visible(), { ...visible(), id: 6 }], /exactly one widget/],
]) {
  test(`fails immediately if the widget ${name}, even for one read`, async () => {
    const { run, reads } = fixture(t => t === 40 ? changed : [visible()])
    await assert.rejects(run, reason)
    assert.deepEqual(reads, [0, 40])
  })
}

test('a slow inspector cannot deliver a passing third reading after expiry', async () => {
  let elapsed = 0
  await assert.rejects(assertWidgetAlwaysOnTop({
    widgetId: 5,
    now: () => elapsed,
    pause: ms => { elapsed += ms },
    readWidgets: timeoutMs => {
      if (elapsed === 80) elapsed += timeoutMs + 1
      return [visible()]
    },
    log: () => {},
  }), /A widget must float above other applications/)
  assert.equal(elapsed, 1501)
})

test('inspector errors propagate with timing diagnostics', async () => {
  const { run, reads, messages } = fixture(t => {
    if (t > 0) throw new Error('inspector disconnected')
    return [visible(false)]
  })
  await assert.rejects(run, /inspector disconnected/)
  assert.deepEqual(reads, [0, 40])
  assert.match(messages[0], /after 40ms.*0ms\[#5=false\]/)
})
