import type {
  HomeV2TransportMaintenanceStatus,
  HomeV2TransportMode,
} from '../../home-v2-live/core-manager-client'
import {
  transportModeActionFor,
  type HomeV2TransportMaintenance,
} from '../../home-v2-live/transport-maintenance-controller'
import { t } from '../../i18n'
import { useScopedIds } from './dom-ids'
import { CoreProgressBar } from './HomeV2NodeCoreSection'

type SettableTransportMode = Exclude<HomeV2TransportMode, 'unknown'>

export function routerStatusMessage(status: HomeV2TransportMaintenanceStatus) {
  if (status.issue === 'manager-unavailable' || status.issue === 'status-unavailable') {
    return t('home2.transportMaintenance.status.unavailable')
  }
  if (status.core.install === 'missing') {
    return t('home2.transportMaintenance.status.coreMissing')
  }
  if (status.core.install === 'unknown') {
    return t('home2.transportMaintenance.status.coreUnknown')
  }
  if (status.core.runtime === 'running' && (
    status.router.maintenance === 'install' ||
    status.router.maintenance === 'migrate' ||
    status.router.maintenance === 'update'
  )) {
    return t('home2.transportMaintenance.status.coreRunning')
  }
  if (status.core.runtime === 'unknown') {
    return t('home2.transportMaintenance.status.coreUnknown')
  }
  if (status.router.state === 'external-running') {
    return t('home2.transportMaintenance.status.externalRunning')
  }
  if (status.router.state === 'managed-running') {
    if (status.router.sam !== 'ready') {
      return t('home2.transportMaintenance.status.managedRunningSamUnavailable')
    }
    return status.router.maintenance === 'update'
      ? t('home2.transportMaintenance.status.managedRunningUpdate')
      : t('home2.transportMaintenance.status.managedRunning')
  }
  if (status.router.state === 'managed-stopped') {
    return status.router.maintenance === 'update'
      ? t('home2.transportMaintenance.status.managedStoppedUpdate')
      : t('home2.transportMaintenance.status.managedStopped')
  }
  if (status.router.state === 'missing') {
    return t('home2.transportMaintenance.status.missing')
  }
  if (status.router.state === 'unsupported') {
    return t('home2.transportMaintenance.status.unsupported')
  }
  if (status.issue === 'version-unavailable') {
    return t('home2.transportMaintenance.status.versionUnavailable')
  }
  return t('home2.transportMaintenance.status.unavailable')
}

export function samStatusMessage(status: HomeV2TransportMaintenanceStatus) {
  if (status.router.sam === 'ready') {
    return t('home2.transportMaintenance.status.samReady')
  }
  if (status.router.sam === 'unavailable') {
    return t('home2.transportMaintenance.status.samUnavailable')
  }
  return t('home2.transportMaintenance.status.samUnknown')
}

function modeDescription(mode: SettableTransportMode) {
  if (mode === 'direct-only') return t('home2.transportMaintenance.mode.directOnlyDescription')
  if (mode === 'i2p-only') return t('home2.transportMaintenance.mode.i2pOnlyDescription')
  return t('home2.transportMaintenance.mode.directAndI2pDescription')
}

export function ensureLabel(status: HomeV2TransportMaintenanceStatus) {
  if (status.router.maintenance === 'install') {
    return t('home2.transportMaintenance.router.installAndStart')
  }
  return t('home2.transportMaintenance.router.start')
}

/**
 * The i2p router / transport-mode panel. It owns no state: the controller is
 * instantiated once per app and passed in, so this panel and the dashboard tile
 * share one router status, one busy flag and one notice.
 */
export function TransportMaintenancePanel({
  maintenance: transport,
}: {
  readonly maintenance?: HomeV2TransportMaintenance
}) {
  const id = useScopedIds()
  if (!transport?.available) return null
  const {
    busy,
    confirmRestart,
    currentMode,
    initialLoadFailed,
    modeAllowed,
    modeChanged,
    notice,
    progress,
    refresh,
    restartRequired,
    run,
    selectedMode,
    setSelectedMode,
    stale,
    status,
  } = transport

  if (!status) {
    return (
      <section className="home-v2-core-maintenance home-v2-transport-maintenance"
        aria-busy={!initialLoadFailed} aria-labelledby={id('transport-maintenance-title')}>
        <div className="home-v2-settings-panel__heading">
          <h3 id={id('transport-maintenance-title')}>{t('home2.transportMaintenance.title')}</h3>
          {initialLoadFailed ? (
            <>
              <p className="home-v2-core-notice" role="alert">
                {t('home2.transportMaintenance.status.unavailable')}
              </p>
              <button className="home-v2-secondary-button" type="button" onClick={() => void refresh()}>
                {t('home2.transportMaintenance.retry')}
              </button>
            </>
          ) : <p role="status">{t('home2.transportMaintenance.loading')}</p>}
        </div>
      </section>
    )
  }

  const routerVersion = status.router.version ?? (
    status.router.state === 'missing' ? t('common.notInstalled') : t('common.unavailable')
  )

  return (
    <section className="home-v2-core-maintenance home-v2-transport-maintenance"
      aria-busy={busy !== null} aria-labelledby={id('transport-maintenance-title')}
      data-home-v2-transport-maintenance="desktop" data-network="qortium">
      <div className="home-v2-settings-panel__heading">
        <h3 id={id('transport-maintenance-title')}>{t('home2.transportMaintenance.title')}</h3>
        <p>{t('home2.transportMaintenance.description')}</p>
      </div>

      <div className="home-v2-setting-row">
        <div className="home-v2-setting-row__copy">
          <label htmlFor={id('transport-maintenance-mode')}>
            <strong>{t('home2.transportMaintenance.mode.label')}</strong>
          </label>
          <span id={id('transport-maintenance-mode-note')}>
            {selectedMode ? modeDescription(selectedMode) : t('home2.transportMaintenance.mode.unavailable')}
            {' '}
            {status.core.runtime === 'stopped'
              ? t('home2.transportMaintenance.mode.stoppedNote')
              : status.core.runtime === 'running'
                // A running Core no longer has to be stopped for this: the note
                // says what actually happens now, rather than the old
                // instruction to shut it down first.
                ? t(status.capabilities.canSetModeWhileRunning
                    ? 'home2.transportMaintenance.mode.runningNote'
                    : 'home2.transportMaintenance.mode.stopCoreNote')
                : t('home2.transportMaintenance.mode.verifyStoppedNote')}
          </span>
        </div>
        <div className="home-v2-setting-row__control home-v2-core-maintenance__actions">
          {currentMode ? (
            <select id={id('transport-maintenance-mode')} aria-describedby={id('transport-maintenance-mode-note')}
              disabled={busy !== null || stale ||
                (status.core.runtime !== 'stopped' && !status.capabilities.canSetModeWhileRunning)}
              value={selectedMode ?? currentMode}
              onChange={(event) => setSelectedMode(event.target.value as SettableTransportMode)}>
              <option value="direct-and-i2p"
                disabled={!transportModeActionFor(status, 'direct-and-i2p')}>
                {t('home2.transportMaintenance.mode.directAndI2p')}
              </option>
              <option value="direct-only"
                disabled={!transportModeActionFor(status, 'direct-only')}>
                {t('home2.transportMaintenance.mode.directOnly')}
              </option>
              <option value="i2p-only"
                disabled={!transportModeActionFor(status, 'i2p-only')}>
                {t('home2.transportMaintenance.mode.i2pOnly')}
              </option>
            </select>
          ) : null}
          {currentMode ? (
            <button className="home-v2-primary-button" type="button" aria-describedby={id('transport-maintenance-mode-note')}
              disabled={busy !== null || stale || !modeChanged || !modeAllowed}
              onClick={() => {
                if (!selectedMode) return
                const action = transportModeActionFor(status, selectedMode)
                if (action) void run(action, selectedMode)
              }}>
              {busy === 'set-mode' || busy === 'set-mode-live'
                ? t('home2.common.working')
                : t('home2.transportMaintenance.mode.apply')}
            </button>
          ) : null}
          {restartRequired ? (
            // The mode is stored but idle until Core restarts. Restarting is the
            // user's call, so it is a separate button rather than a side effect.
            <button className="home-v2-primary-button" type="button"
              data-home-v2-transport-restart
              disabled={busy !== null || stale}
              onClick={() => void confirmRestart()}>
              {t('home2.transportMaintenance.action.restartNow')}
            </button>
          ) : null}
        </div>
      </div>

      <div className="home-v2-setting-row">
        <div className="home-v2-setting-row__copy">
          <strong>{t('home2.transportMaintenance.upnp.title')}</strong>
          <span>{t('home2.transportMaintenance.upnp.note')}</span>
        </div>
        <div className="home-v2-setting-row__control home-v2-core-maintenance__actions">
          <button className="home-v2-secondary-button" type="button"
            data-home-v2-review-upnp
            disabled={busy !== null || stale || status.core.runtime !== 'running' || status.core.install !== 'installed'}
            onClick={() => void run('review-upnp', null)}>
            {t('home2.account.manage')} UPnP
          </button>
        </div>
      </div>

      <div className="home-v2-setting-row">
        <div className="home-v2-setting-row__copy">
          <strong>{t('home2.transportMaintenance.router.label')}</strong>
          <span>{routerVersion}</span>
        </div>
        <div className="home-v2-setting-row__control home-v2-core-maintenance__actions">
          {status.capabilities.canEnsureRouter ? (
            <button className="home-v2-primary-button" type="button"
              aria-describedby={id('transport-maintenance-router-state')}
              disabled={busy !== null || stale}
              onClick={() => void run('ensure-router', null)}>
              {busy === 'ensure-router' ? t('home2.common.working') : ensureLabel(status)}
            </button>
          ) : null}
          {status.capabilities.canStopRouter ? (
            <button className="home-v2-secondary-button" type="button"
              aria-describedby={id('transport-maintenance-router-state')}
              disabled={busy !== null || stale}
              onClick={() => void run('stop-router', null)}>
              {busy === 'stop-router'
                ? t('home2.common.working')
                : t('home2.transportMaintenance.router.stop')}
            </button>
          ) : null}
          {status.router.maintenance === 'update' ? (
            <button className="home-v2-primary-button" type="button"
              aria-describedby={id('transport-maintenance-router-state')}
              disabled={busy !== null || stale || !status.capabilities.canUpdateRouter}
              onClick={() => void run('update-router', null)}>
              {busy === 'update-router'
                ? t('home2.common.working')
                : t('home2.transportMaintenance.router.updateAndRestart')}
            </button>
          ) : null}
        </div>
      </div>

      {/* Installing the router downloads and extracts a binary. Before this the
          panel showed nothing at all while that happened, because Home 2 turns
          off the legacy progress channel i2pd was publishing on. Reuses the
          Core's bar rather than growing a second one. */}
      <CoreProgressBar progress={progress} />
      <p className="home-v2-core-notice" id={id('transport-maintenance-router-state')}>
        {routerStatusMessage(status)}
      </p>
      <p className="home-v2-core-notice" data-home-v2-transport-sam-state>
        {samStatusMessage(status)}
      </p>
      {stale ? (
        <p className="home-v2-core-notice" role="alert">
          {t('home2.transportMaintenance.refreshStale')}
        </p>
      ) : null}
      {notice ? (
        <p className="home-v2-core-notice" role={notice.error ? 'alert' : 'status'}>
          {notice.message}
        </p>
      ) : null}
    </section>
  )
}
