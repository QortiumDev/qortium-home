export const I2PD_SAM_MAX_REPLY_BYTES = 512

export function isValidI2pdSamHelloReplyLine(value: Buffer) {
  if (value.byteLength < 1 || value.byteLength > I2PD_SAM_MAX_REPLY_BYTES) return false
  const line = value.at(-1) === 0x0d ? value.subarray(0, -1) : value
  return line.byteLength > 0 && line.every((byte) => byte >= 0x20 && byte <= 0x7e) &&
    /^HELLO REPLY RESULT=OK VERSION=3\.[0-3]$/.test(line.toString('ascii'))
}

// On a cold start i2pd can spend three minutes retrying reseeds before
// starting SAM. It checks that budget between batches of network attempts,
// so leave time for the final batch. This applies only to explicit starts.
const SAM_START_TIMEOUT_MS = 5 * 60_000
const SAM_RETRY_INTERVAL_MS = 1_000

export async function waitForI2pdSam(
  checkOwnership: (remainingMs: number) => Promise<void> | void,
  probe: () => Promise<boolean>,
  clock = {
    now: () => performance.now(),
    sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  },
): Promise<boolean> {
  const deadline = clock.now() + SAM_START_TIMEOUT_MS
  while (clock.now() < deadline) {
    await checkOwnership(Math.max(0, deadline - clock.now()))
    if (await probe()) {
      // The process may have exited while a different bridge answered.
      await checkOwnership(Math.max(0, deadline - clock.now()))
      return true
    }
    const remaining = deadline - clock.now()
    if (remaining > 0) await clock.sleep(Math.min(remaining, SAM_RETRY_INTERVAL_MS))
  }
  return false
}
