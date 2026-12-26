import assert from 'node:assert/strict'
import {
  I2PD_SAM_MAX_REPLY_BYTES,
  isValidI2pdSamHelloReplyLine,
  waitForI2pdSam,
} from './i2pd-sam-protocol.js'

for (const reply of [
  'HELLO REPLY RESULT=OK VERSION=3.0',
  'HELLO REPLY RESULT=OK VERSION=3.1',
  'HELLO REPLY RESULT=OK VERSION=3.2',
  'HELLO REPLY RESULT=OK VERSION=3.3\r',
]) {
  assert.equal(isValidI2pdSamHelloReplyLine(Buffer.from(reply, 'ascii')), true)
}
for (const reply of [
  '',
  'HELLO REPLY RESULT=OK',
  'HELLO REPLY RESULT=OK VERSION=2.0',
  'HELLO REPLY RESULT=OK VERSION=3.4',
  'HELLO REPLY RESULT=I2P_ERROR VERSION=3.3',
  'HELLO REPLY VERSION=3.3 RESULT=OK',
  'HELLO REPLY RESULT=OK VERSION=3.3 EXTRA=value',
  'HELLO REPLY RESULT=OK VERSION=3.3\nsecond line',
  'HELLO REPLY RESULT=OK VERSION=3.3\u0000',
]) {
  assert.equal(isValidI2pdSamHelloReplyLine(Buffer.from(reply, 'utf8')), false)
}
assert.equal(
  isValidI2pdSamHelloReplyLine(Buffer.alloc(I2PD_SAM_MAX_REPLY_BYTES + 1, 0x41)),
  false,
)

// Exercise the cold reseed window and the deadline without a real sleep.
let elapsed = 0
const clock = {
  now: () => elapsed,
  sleep: async (ms: number) => { elapsed += ms },
}
let checks = 0
const checkOwnership = () => { checks++ }
assert.equal(await waitForI2pdSam(checkOwnership, async () => elapsed >= 181_000, clock), true)
assert.equal(elapsed, 181_000)
assert.equal(checks, 183) // before every probe and after the successful reply

elapsed = 0
assert.equal(await waitForI2pdSam(checkOwnership, async () => false, clock), false)
assert.equal(elapsed, 300_000)

elapsed = 0
await assert.rejects(waitForI2pdSam((remainingMs) => {
  assert.equal(remainingMs, 300_000 - elapsed)
  if (elapsed > 0) throw new Error('stop requested')
}, async () => false, clock), /stop requested/)
assert.equal(elapsed, 1_000)

let owned = true
await assert.rejects(waitForI2pdSam(() => {
  if (!owned) throw new Error('ownership lost')
}, async () => {
  owned = false
  return true
}, clock), /ownership lost/)

console.log('i2pd SAM protocol tests passed.')
