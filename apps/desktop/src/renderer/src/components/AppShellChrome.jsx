import { useEffect, useRef } from 'react';
import { Button, Menu, Select, Space, Tooltip } from 'antd';
import { RefreshIcon, SelectIcon } from '@langlink-tech/antd-kit/icons';
import { WorkbenchShell } from '@langlink-tech/antd-kit/shell';
import DashboardConnectionStatus from './DashboardConnectionStatus.jsx';
import { useI18n } from '../i18n';
import { getShellNavigationMode } from '../uiBehavior.mjs';

// Primary navigation chrome on the shared LangLink WorkbenchShell: the full-width
// 56px header (product title, language switch, assistant and refresh actions,
// connection status), the collapsible 248/80px sidebar with its right-border
// collapse trigger, the mobile nav drawer, the skip link and the main landmark.
// Presentation only — navigation intents and refresh behavior stay in the app shell.
// Menu items carry a native <a href>; the shell is state-routed, so activation is
// handled by the menu click and the anchor is kept out of the tab order (the menu
// item already owns keyboard focus).
function preventAnchorNavigation(event) {
  event.preventDefault();
}

export function toNavigationItems(items) {
  return items.map((item) => {
    if (item.children) {
      return { ...item, children: toNavigationItems(item.children) };
    }
    if (!item.key) return item;
    return {
      ...item,
      label: (
        <a
          href={`#${item.key}`}
          tabIndex={-1}
          draggable={false}
          onClick={preventAnchorNavigation}
          onAuxClick={preventAnchorNavigation}
        >
          {item.label}
        </a>
      )
    };
  });
}

export function AppShell({
  shellNavigationMode,
  navCollapsed,
  onCollapsedChange,
  activePage,
  mobileNavOpen,
  onMobileNavOpenChange,
  navItems,
  requestPageNavigation,
  locale,
  setLocale,
  refreshing,
  onRefresh,
  startupStatus,
  initialState,
  children
}) {
  const { t } = useI18n();
  const api = window.memoqDesktop;
  const compact = shellNavigationMode === 'compact';
  const linkedNavItems = toNavigationItems(navItems);
  const shellReadyRef = useRef(false);
  useEffect(() => {
    shellReadyRef.current = true;
  }, []);

  // Sider also reports its own responsive (breakpoint) collapses; only the
  // trigger may change the persisted preference, and only in the expanded mode.
  function handleCollapse(next) {
    if (!shellReadyRef.current || getShellNavigationMode(globalThis.innerWidth) !== 'expanded') return;
    onCollapsedChange(next);
  }

  return (
    <WorkbenchShell
      className="app-shell"
      classNames={{ sider: compact ? 'app-sider-compact' : undefined, drawer: 'app-nav-drawer' }}
      brand={<h1 className="app-header-product">{t('app.title')}</h1>}
      headerEnd={(
        <Space className="app-header-controls">
          <Select
            aria-label={t('app.language')}
            size="small"
            className="app-language-select"
            value={locale}
            options={[{ value: 'en', label: 'English' }, { value: 'zh-CN', label: '中文' }]}
            onChange={setLocale}
          />
          <Tooltip title={t('app.openAssistant')}>
            <Button
              type="text"
              size="small"
              className="app-header-assistant"
              icon={<SelectIcon />}
              onClick={() => api.openAssistantWindow?.()}
              aria-label={t('app.openAssistant')}
            />
          </Tooltip>
          <Tooltip title={t('app.refresh')}>
            <Button
              type="text"
              size="small"
              className="app-header-refresh"
              icon={<RefreshIcon />}
              loading={refreshing}
              onClick={onRefresh}
              disabled={startupStatus === 'starting'}
              aria-label={t('app.refresh')}
            />
          </Tooltip>
          <DashboardConnectionStatus initialState={initialState} t={t} />
        </Space>
      )}
      drawerTitle={t('app.title')}
      collapsed={compact || navCollapsed}
      onCollapse={handleCollapse}
      drawerOpen={mobileNavOpen}
      onDrawerOpenChange={onMobileNavOpenChange}
      a11yLabels={{
        skipToContent: t('navigation.skipToContent'),
        openMenu: t('common.openNavigation'),
        collapseSidebar: t('common.collapseSidebar'),
        expandSidebar: t('common.expandSidebar'),
        drawerLabel: t('navigation.primary'),
        sidebarLabel: t('navigation.sidebar')
      }}
      renderNavigation={({ collapsed, isMobile, closeDrawer }) => (
        <nav aria-label={t('navigation.primary')}>
          <Menu
            className="app-nav-menu"
            theme="light"
            mode="inline"
            inlineCollapsed={collapsed}
            selectedKeys={[activePage]}
            items={linkedNavItems}
            onClick={({ key }) => {
              if (isMobile) closeDrawer();
              requestPageNavigation(key);
            }}
          />
        </nav>
      )}
    >
      {children}
    </WorkbenchShell>
  );
}
