import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { Alert, Button, Card, Col, Collapse, Descriptions, Input, Listy, Radio, Row, Select, Space, Tag, Typography } from 'antd';
import { PageSection } from '@langlink-tech/antd-kit/page';
import { EmptyState } from '@langlink-tech/antd-kit/feedback';
import { DeploymentIcon } from '@langlink-tech/antd-kit/icons';
import UpdateActions from './UpdateActions.jsx';
import HoverText from '../../components/HoverText.jsx';
import { LISTY_SMALL_ITEM_STYLE } from '../../tableLayout.mjs';
import { formatLocalTimestamp } from '../../timeFormatting.mjs';
import { buildDashboardChecklist } from '../../uiBehavior.mjs';
import {
  buildInstallDraft,
  buildInstallOptions,
  formatDownloadProgress,
  canDownloadUpdate,
  getPackagingModeLabel,
  getPresetInstallDir,
  getRuntimeConnectionLabel,
  getSafeUpdateStatus,
  getUpdateErrorDisplay,
  getUpdateStatusLabel
} from './dashboardPresentation.mjs';
import {
  getDashboardStatusSnapshot,
  subscribeDashboardStatus
} from './dashboardStatusStore.mjs';

const { Text } = Typography;

export default function DashboardPage({
  api,
  checkForUpdates,
  cancelUpdateDownload,
  checkingUpdates,
  chooseInstallDirectory,
  confirmInstallIntegration,
  confirmLaunchDownloadedInstallerUpdate,
  confirmApplyPortableUpdate,
  downloadInstallerUpdate,
  downloadPortableUpdateNow,
  handleChecklistAction,
  handshaking,
  initialState,
  installDraft,
  installDraftDirty,
  installing,
  openPortableDownloadPage,
  openUpdateReleaseNotes,
  preparePortableUpdateNow,
  runUpdateAction,
  setInstallDraft,
  setInstallDraftDirty,
  t,
  testHandshake,
  updateActionLoading
}) {
  const state = useSyncExternalStore(
    subscribeDashboardStatus,
    getDashboardStatusSnapshot,
    getDashboardStatusSnapshot
  ) || initialState;
  const installOptions = useMemo(() => buildInstallOptions(state?.integration || {}), [state?.integration]);
  const installPreviewPath = installDraft.mode === 'custom'
    ? installDraft.customInstallDir
    : getPresetInstallDir(installDraft.memoqVersion);
  const selectedInstallVersionOptions = installOptions.map((option) => ({
    label: option.label || `memoQ ${option.version}`,
    value: option.version,
    path: option.selectedInstallDir
  }));
  const visibleDashboardNotices = useMemo(
    () => (state?.dashboard?.notices || []).filter((notice) => notice !== 'No mapping rule has been configured yet.'),
    [state?.dashboard?.notices]
  );
  const dashboardChecklistItems = useMemo(
    () => buildDashboardChecklist(state?.dashboard?.checklist || [], t),
    [state?.dashboard?.checklist, t]
  );
  const dashboardRequiredSteps = dashboardChecklistItems.filter((item) => item?.optional !== true);
  const dashboardCompletedSteps = dashboardRequiredSteps.filter((item) => item?.completed === true).length;
  const dashboardJourneyComplete = dashboardRequiredSteps.length > 0
    && dashboardCompletedSteps === dashboardRequiredSteps.length;
  const connectionStatusLabel = getRuntimeConnectionLabel(
    state?.dashboard?.runtimeStatus?.connectionStatus,
    t
  );
  const previewBridgeStatus = state?.dashboard?.runtimeStatus?.previewStatus || {};
  const previewBridgeStatusLabel = getRuntimeConnectionLabel(previewBridgeStatus.status, t);
  const updateCenter = state?.updateCenter || state?.dashboard?.updateCenter || { availableAssets: {} };
  const safeUpdateStatus = getSafeUpdateStatus(updateCenter);
  const effectiveUpdateStatus = checkingUpdates ? 'checking' : safeUpdateStatus;
  const hasAvailableUpdate = canDownloadUpdate(updateCenter, checkingUpdates);
  const portableDownloadPage = 'https://github.com/langlink-localization/memoq-ai-hub/releases/latest';
  const updateStatusLabel = getUpdateStatusLabel(effectiveUpdateStatus, t);
  const latestVersionDisplay = updateCenter.latestVersion
    || (effectiveUpdateStatus === 'checking' ? t('dashboard.updateCheckingLatestVersion') : '');
  const updateErrorDisplay = getUpdateErrorDisplay(updateCenter, t);
  const packagingModeLabel = getPackagingModeLabel(updateCenter.packagingMode, t);
  const portableInAppSupported = updateCenter.packagingMode === 'portable'
    && updateCenter.portableApplySupport?.supported === true;
  const downloadProgressDisplay = effectiveUpdateStatus === 'downloading'
    ? formatDownloadProgress(updateCenter.downloadProgress)
    : '';
  const updateBusy = Number(state?.quality?.activeRequestCount || 0) > 0;

  useEffect(() => {
    if (!installDraftDirty) {
      setInstallDraft(buildInstallDraft(state?.integration || {}));
    }
  }, [installDraftDirty, setInstallDraft, state?.integration]);

  return (
    <>
              <Card className="page-card dashboard-journey-card">
                <PageSection
                  title={t('dashboard.setupJourneyTitle')}
                  extra={(
                    <Tag color={dashboardJourneyComplete ? 'success' : 'processing'}>
                      {t('dashboard.setupJourneyProgress', {
                        completed: dashboardCompletedSteps,
                        total: dashboardRequiredSteps.length
                      })}
                    </Tag>
                  )}
                >
                <Text type="secondary">{t('dashboard.setupJourneyDescription')}</Text>
                <div className="dashboard-journey-grid">
                {dashboardChecklistItems.map((item) => (
                  <div className={`dashboard-journey-step ${item.completed ? 'dashboard-journey-step-complete' : ''}`} key={item.key}>
                    <div className="dashboard-journey-step-heading">
                      <Text strong>{item.title}</Text>
                      <Tag variant="filled" color={item.completed ? 'green' : item.optional ? 'blue' : undefined}>
                        {item.completed
                          ? t('dashboard.stepComplete')
                          : item.optional
                            ? t('dashboard.stepOptional')
                            : t('dashboard.stepTodo')}
                      </Tag>
                    </div>
                    <Text type="secondary">{item.subtitle}</Text>
                    <Button type="link" className="dashboard-journey-action" onClick={() => handleChecklistAction(item.key)}>{item.actionLabel}</Button>
                  </div>
                ))}
                </div>
                </PageSection>
              </Card>
              <Row gutter={[16, 16]}>
                <Col xs={24} xl={12}>
                  <Card className="page-card" title={t('dashboard.runtimeStatus')}>
                    <Descriptions column={1} className="wrap-descriptions">
                      <Descriptions.Item label={t('dashboard.memoqPath')}><HoverText value={state.dashboard.runtimeStatus.memoqInstallPath} /></Descriptions.Item>
                      <Descriptions.Item label={t('dashboard.pluginStatus')}><HoverText value={state.dashboard.runtimeStatus.pluginStatus} /></Descriptions.Item>
                      <Descriptions.Item label={t('dashboard.connectionStatus')}><HoverText value={connectionStatusLabel} /></Descriptions.Item>
                      <Descriptions.Item label={t('dashboard.previewStatus')}><HoverText value={previewBridgeStatusLabel} /></Descriptions.Item>
                      <Descriptions.Item label={t('dashboard.previewLastError')}><HoverText value={previewBridgeStatus.lastError} /></Descriptions.Item>
                    </Descriptions>
                    <Space wrap className="responsive-action-bar card-action-row">
                      <Button loading={handshaking} onClick={testHandshake} disabled={state?.startup?.status !== 'ready'}>{t('dashboard.testConnection')}</Button>
                    </Space>
                  </Card>
                </Col>
                <Col xs={24} xl={12}>
                  <Card className="page-card" title={t('dashboard.installConfig')}>
                    <Space orientation="vertical" size={16} className="app-block-space">
                      <Alert type="info" showIcon title={t('dashboard.installDialogHint')} />
                      <Alert
                        type="warning"
                        showIcon
                        title={t('dashboard.memoqParallelismNoticeTitle')}
                        description={t('dashboard.memoqParallelismNotice')}
                      />
                      <Row gutter={[16, 16]}>
                        <Col xs={24} md={12}>
                          <Space orientation="vertical" size={8} className="app-block-space">
                            <Text strong>{t('dashboard.installMemoqVersion')}</Text>
                            <Select
                              aria-label={t('dashboard.installMemoqVersion')}
                              value={installDraft.memoqVersion}
                              options={selectedInstallVersionOptions.map((option) => ({
                                value: option.value,
                                label: option.label
                              }))}
                              onChange={(value) => {
                                setInstallDraftDirty(true);
                                setInstallDraft((current) => ({
                                  ...current,
                                  memoqVersion: value,
                                  selectedInstallDir: current.mode === 'preset' ? getPresetInstallDir(value) : current.selectedInstallDir
                                }));
                              }}
                            />
                          </Space>
                        </Col>
                        <Col xs={24} md={12}>
                          <Space orientation="vertical" size={8} className="app-block-space">
                            <Text strong>{t('dashboard.installMode')}</Text>
                            <Radio.Group
                              aria-label={t('dashboard.installMode')}
                              value={installDraft.mode}
                              onChange={(event) => {
                                const mode = event.target.value;
                                setInstallDraftDirty(true);
                                setInstallDraft((current) => ({
                                  ...current,
                                  mode,
                                  customInstallDir: mode === 'preset' ? '' : current.customInstallDir,
                                  selectedInstallDir: mode === 'preset'
                                    ? getPresetInstallDir(current.memoqVersion)
                                    : current.selectedInstallDir
                                }));
                              }}
                            >
                              <Radio value="preset">{t('dashboard.installPreset')}</Radio>
                              <Radio value="custom">{t('dashboard.installCustom')}</Radio>
                            </Radio.Group>
                          </Space>
                        </Col>
                      </Row>
                      {installDraft.mode === 'preset' ? (
                        <Space orientation="vertical" size={8} className="app-block-space">
                          <Text strong>{t('dashboard.installTargetDir')}</Text>
                          <div className="install-path-preview">{installPreviewPath}</div>
                        </Space>
                      ) : (
                        <Space orientation="vertical" size={8} className="app-block-space">
                          <Text strong>{t('dashboard.installTargetDir')}</Text>
                          <Space.Compact block>
                            <Input
                              aria-label={t('dashboard.installTargetDir')}
                              value={installDraft.customInstallDir}
                              onChange={(event) => {
                                const directory = event.target.value;
                                setInstallDraftDirty(true);
                                setInstallDraft((current) => ({ ...current, customInstallDir: directory, selectedInstallDir: directory }));
                              }}
                            />
                            <Button className="install-browse-button" onClick={chooseInstallDirectory}>{t('dashboard.browseDirectory')}</Button>
                          </Space.Compact>
                          <Text type="secondary">{t('dashboard.installCustomHint')}</Text>
                        </Space>
                      )}
                      <Space wrap className="responsive-action-bar">
                        <Button loading={installing} type="primary" icon={<DeploymentIcon />} onClick={confirmInstallIntegration}>
                          {t('dashboard.installReinstall')}
                        </Button>
                      </Space>
                    </Space>
                  </Card>
                </Col>
              </Row>
              <Collapse
                className="dashboard-maintenance-collapse"
                items={[{
                  key: 'updates',
                  label: <Text strong>{t('dashboard.updatesTitle')}</Text>,
                  extra: <Tag>{updateStatusLabel}</Tag>,
                  children: (
                    <Space orientation="vertical" size={16} className="app-block-space">
                  <Descriptions column={1}>
                    <Descriptions.Item label={t('dashboard.currentVersion')}><HoverText value={updateCenter.currentVersion} /></Descriptions.Item>
                    <Descriptions.Item label={t('dashboard.packagingMode')}><HoverText value={packagingModeLabel} /></Descriptions.Item>
                    <Descriptions.Item label={t('dashboard.updateState')}><HoverText value={updateStatusLabel} /></Descriptions.Item>
                    <Descriptions.Item label={t('dashboard.latestVersion')}><HoverText value={latestVersionDisplay} /></Descriptions.Item>
                    <Descriptions.Item label={t('dashboard.updatePublishedAt')}><HoverText value={formatLocalTimestamp(updateCenter.publishedAt)} /></Descriptions.Item>
                    {updateCenter.packagingMode === 'portable' ? (
                      <Descriptions.Item label={t('dashboard.updateDownloadPage')}><HoverText value={portableDownloadPage} /></Descriptions.Item>
                    ) : (
                      <Descriptions.Item label={t('dashboard.updatePreparedDirectory')}><HoverText value={updateCenter.preparedDirectory} /></Descriptions.Item>
                    )}
                    {updateCenter.downloadedArtifactPath ? (
                      <Descriptions.Item label={t('dashboard.updateDownloadedArtifact')}><HoverText value={updateCenter.downloadedArtifactPath} /></Descriptions.Item>
                    ) : null}
                    {downloadProgressDisplay ? (
                      <Descriptions.Item label={t('dashboard.downloadProgress')}><HoverText value={downloadProgressDisplay} /></Descriptions.Item>
                    ) : null}
                    <Descriptions.Item label={t('dashboard.updateLastError')}><HoverText value={updateErrorDisplay} /></Descriptions.Item>
                  </Descriptions>
                  <Alert
                    type="info"
                    showIcon
                    title={t(updateCenter.packagingMode === 'installed'
                      ? 'dashboard.updateInstalledHint'
                      : portableInAppSupported
                        ? 'dashboard.updatePortableInAppHint'
                        : 'dashboard.updatePortableHint')}
                    description={t('dashboard.updatePluginHint')}
                  />
                  <UpdateActions
                    api={api}
                    checkForUpdates={checkForUpdates}
                    cancelUpdateDownload={cancelUpdateDownload}
                    checkingUpdates={checkingUpdates}
                    updateActionLoading={updateActionLoading}
                    safeUpdateStatus={safeUpdateStatus}
                    hasAvailableUpdate={hasAvailableUpdate}
                    updateCenter={updateCenter}
                    portableInAppSupported={portableInAppSupported}
                    openPortableDownloadPage={openPortableDownloadPage}
                    portableDownloadPage={portableDownloadPage}
                    downloadPortableUpdateNow={downloadPortableUpdateNow}
                    preparePortableUpdateNow={preparePortableUpdateNow}
                    confirmApplyPortableUpdate={confirmApplyPortableUpdate}
                    updateBusy={updateBusy}
                    downloadInstallerUpdate={downloadInstallerUpdate}
                    confirmLaunchDownloadedInstallerUpdate={confirmLaunchDownloadedInstallerUpdate}
                    runUpdateAction={runUpdateAction}
                    openUpdateReleaseNotes={openUpdateReleaseNotes}
                    t={t}
                  />
                    </Space>
                  )
                }]}
              />
              <Card className="page-card" title={t('dashboard.notices')}>
                {visibleDashboardNotices.length ? (
                  <Listy items={visibleDashboardNotices} rowKey={(item) => item} styles={{ item: LISTY_SMALL_ITEM_STYLE }} itemRender={(item) => item} />
                ) : (
                  <EmptyState description={t('dashboard.noNotices')} />
                )}
              </Card>
    </>
  );
}
