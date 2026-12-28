import type { MessageBoxOptions } from 'electron'
import type { HomeV2TransportMaintenanceDependencyResult as Result } from './home-v2-transport-maintenance-contract.js'
import { QORTIUM_CORE_DESCRIPTOR } from './core-network-descriptor.js'

type Review = {
  reviewId: string
  peerPort: number
  dataPort: number
  preference: boolean
  confirmed: boolean
  ipAllowed: boolean
  eligible: boolean
  restartRequired: boolean
  peerMapped: boolean
  dataMapped: boolean
}

type Target = { identity: string; apiKey: string }
type Operations = {
  target(): Promise<Target | null>
  ask(options: MessageBoxOptions): Promise<number>
  request: typeof fetch
}

function parseReview(value: unknown): Review | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Review
  if (typeof v.reviewId !== 'string' || !/^[0-9a-f-]{36}$/i.test(v.reviewId) ||
    ![v.peerPort, v.dataPort].every(n => Number.isInteger(n) && n > 0 && n <= 65535) ||
    v.peerPort === v.dataPort ||
    ![v.confirmed, v.preference, v.ipAllowed, v.eligible, v.restartRequired, v.peerMapped, v.dataMapped]
      .every(flag => typeof flag === 'boolean') ||
    (v.confirmed && !v.preference) || v.eligible !== (v.confirmed && v.ipAllowed)) return null
  return v
}

// Only the main process sees the API key and the single-revision review. The
// renderer may ask to open this dialog, never choose a response or a target.
export async function reviewUpnp(ops: Operations): Promise<Result> {
  const target = await ops.target()
  const blocked = { code: 'target-changed', kind: 'blocked', warning: null } as const
  if (!target) return blocked
  const request = async (body?: string) => {
    const response = await ops.request(QORTIUM_CORE_DESCRIPTOR.localApi.url + '/admin/upnp', {
      method: body ? 'POST' : 'GET',
      headers: { 'X-API-KEY': target.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000), body,
    })
    return response.ok ? await response.json() : null
  }
  const current = async () => {
    const next = await ops.target()
    return next?.identity === target.identity && next.apiKey === target.apiKey
  }
  const review = parseReview(await request())
  if (!review) return { code: 'status-unavailable', kind: 'blocked', warning: null }
  const canEnable = review.ipAllowed && !review.confirmed
  const choices = ['Keep current settings']
  if (canEnable) choices.push('Allow both ports')
  if (review.preference) choices.push('Disable UPnP')
  // Like the tray and close dialog, this native main-process prompt uses
  // English. The transport panel and its notices use the renderer catalogs.
  const choice = await ops.ask({
    type: 'question', title: 'Qortium Core · UPnP', buttons: choices,
    defaultId: 0, cancelId: 0, noLink: true,
    message: 'Automatic port forwarding for this Core profile',
    detail: [
      'Allowing both TCP ports lets Core ask your router to accept incoming connections from the internet.',
      'Configured TCP ports — peer ' + review.peerPort + ', data ' + review.dataPort + '.',
      'Current router mappings reported by Core — peer ' + (review.peerMapped ? 'yes' : 'no') +
        ', data ' + (review.dataMapped ? 'yes' : 'no') + '.',
      review.eligible ? 'Confirmed. Core will request both mappings on its next start.' : !review.ipAllowed
        ? 'Direct IP is off. Core will skip forwarding on its next start.' + (review.confirmed ? ' Your confirmation is retained.' : '')
        : review.preference ? 'Awaiting confirmation. Core will skip forwarding unless you allow both ports.'
          : 'UPnP is disabled for the next Core start.',
      review.restartRequired ? 'Restart pending. Current mappings can still be active on earlier ports.' : '',
      'Changes apply after restarting Core. Disabling UPnP clears confirmation. Choose Keep current settings to close without saving.',
    ].filter(Boolean).join('\n\n'),
  })
  if (choice === 0) {
    // Keep and Escape never write. Restore a deferred restart after Home
    // reopens only if the same Core still reports that pending revision.
    if (!review.restartRequired) return { code: null, kind: 'completed', warning: null }
    if (!await current()) return blocked
    const pending = parseReview(await request())
    if (pending?.reviewId !== review.reviewId || !await current()) return blocked
    return { code: null, kind: 'completed', warning: pending.restartRequired ? 'restart-required' : null }
  }
  if (!Number.isInteger(choice) || choice < 1 || choice >= choices.length || !await current()) return blocked
  const confirm = canEnable && choice === 1
  const { reviewId, peerPort, dataPort } = review
  const uncertain = { code: 'action-unconfirmed', kind: 'unconfirmed', warning: null } as const
  try {
    const result = await request(JSON.stringify({ reviewId, peerPort, dataPort, decision: confirm ? 'confirm' : 'disable' }))
    if (result?.saved !== true || !await current()) return uncertain
    const after = parseReview(await request())
    if (!after || after.reviewId === reviewId || after.peerPort !== peerPort || after.dataPort !== dataPort ||
      after.confirmed !== confirm || after.preference !== confirm || after.eligible !== confirm ||
      !after.restartRequired) return uncertain
    return { code: null, kind: 'completed', warning: 'restart-required' }
  } catch {
    return uncertain // A write may have succeeded. Never automatically retry it.
  }
}
