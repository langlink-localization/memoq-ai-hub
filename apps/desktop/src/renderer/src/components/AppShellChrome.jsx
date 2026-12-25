import { useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { Button, Dropdown, Select, Space, Tooltip } from 'antd';
import { RouteContext } from '@ant-design/pro-components';
import { AppShell } from '@langlink-tech/antd-kit/app-shell';
import {
  AppsIcon, DatabaseIcon, DeploymentIcon, DocumentIcon, FileSearchIcon, MoreIcon,
  OrgChartIcon, RefreshIcon, SelectIcon, ServerIcon, SettingsIcon, ShieldIcon, ToolIcon
} from '@langlink-tech/antd-kit/icons';
import DashboardConnectionStatus from './DashboardConnectionStatus.jsx';
import { useLatestCallback } from '../hooks/useAppLifecycle.mjs';
import { useI18n } from '../i18n';

const languages = [{ value: 'en', label: 'English' }, { value: 'zh-CN', label: '中文' }];

function preventAnchorNavigation(event) {
  event.preventDefault();
}

// The Electron window routes through the draft guard. ProLayout calls onTitleClick
// on both Enter and pointer activation, including clicks on the menu item's padding.
function renderMenuLink(item, dom) {
  return (
    <a
      href={`#${item.key}`}
      tabIndex={-1}
      draggable={false}
      onClick={preventAnchorNavigation}
      onAuxClick={preventAnchorNavigation}
      aria-current={item.replace ? 'page' : undefined}
    >
      {dom}
    </a>
  );
}

// AppShell owns the rail and drawer. Restore the desktop choice on its one
// trigger, keeping responsive changes out of the saved preference.
function NavigationControls({ mode, navCollapsed, onCollapsedChange }) {
  const { collapsed, isMobile } = useContext(RouteContext);
  const { t } = useI18n();
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    const shell = document.getElementById('main-content')?.closest('.ll-app-shell');
    if (!shell) return;
    if (!isMobile) {
      wasOpen.current = false;
      const toggle = shell.querySelector('.ll-shell-sider-toggle');
      if (!toggle || mode === 'drawer') return;
      const compact = mode === 'compact';
      if (collapsed !== (compact || navCollapsed)) {
        toggle.click();
        return;
      }
      if (compact) return;
      const save = () => onCollapsedChange(!collapsed);
      toggle.addEventListener('click', save);
      return () => toggle.removeEventListener('click', save);
    }

    // The ProLayout mobile opener is a span. Keep the original keyboard entry,
    // dialog name and focus return without rendering a second menu button.
    const opener = shell.querySelector('[data-testid="pro-layout-global-header"] > span[class*="-collapsed-button"]');
    if (!opener) return;
    opener.tabIndex = 0;
    opener.setAttribute('role', 'button');
    opener.setAttribute('aria-label', t('common.openNavigation'));
    opener.setAttribute('aria-haspopup', 'dialog');
    opener.setAttribute('aria-expanded', String(!collapsed));
    function activate(event) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) opener.click();
      }
    }
    opener.addEventListener('keydown', activate);
    function nameDrawer() {
      const drawer = shell.querySelector('#ll-app-shell-nav')?.closest('[role="dialog"]');
      if (!drawer) return false;
      drawer.id = 'navigation-drawer';
      drawer.setAttribute('aria-label', t('navigation.primary'));
      opener.setAttribute('aria-controls', drawer.id);
      return true;
    }
    let observer;
    if (!collapsed && !nameDrawer()) {
      observer = new MutationObserver(() => { if (nameDrawer()) observer.disconnect(); });
      observer.observe(shell, { childList: true, subtree: true });
    }
    if (collapsed && wasOpen.current) opener.focus();
    wasOpen.current = !collapsed;
    return () => {
      opener.removeEventListener('keydown', activate);
      observer?.disconnect();
    };
  }, [collapsed, isMobile, mode, navCollapsed, onCollapsedChange, t]);
  return null;
}

function HeaderControls({ initialState, refreshing, onRefresh, home }) {
  const { locale, setLocale, t } = useI18n();
  const { isMobile } = useContext(RouteContext);
  const api = window.memoqDesktop;
  const openAssistant = () => api.openAssistantWindow?.();
  const disabled = initialState.startup?.status === 'starting';
  const status = <DashboardConnectionStatus initialState={initialState} t={t} />;

  if (isMobile) {
    const items = [
      { type: 'group', key: 'locale', label: t('app.language'), children: languages.map(({ value, label }) => ({
        key: value, label, onClick: () => setLocale(value)
      })) },
      { key: 'assistant', icon: <SelectIcon />, label: t('app.openAssistant'), onClick: openAssistant },
      { key: 'refresh', icon: <RefreshIcon />, label: t('app.refresh'), disabled: disabled || refreshing, onClick: onRefresh }
    ];
    return (
      <div className="app-mobile-actions">
        <span className="ll-app-shell-brand">{home}</span>
        {status}
        <Dropdown menu={{ items, selectedKeys: [locale] }} trigger={['click']} placement="bottomRight">
          <Button type="text" size="large" icon={<MoreIcon />} aria-label={t('common.more')} />
        </Dropdown>
      </div>
    );
  }

  return (
    <Space className="app-header-controls">
      <Select aria-label={t('app.language')} className="app-language-select" value={locale} options={languages} onChange={setLocale} />
      <Tooltip title={t('app.openAssistant')}>
        <Button type="text" className="app-header-assistant" icon={<SelectIcon />} onClick={openAssistant} aria-label={t('app.openAssistant')} />
      </Tooltip>
      <Tooltip title={t('app.refresh')}>
        <Button type="text" className="app-header-refresh" icon={<RefreshIcon />} loading={refreshing} onClick={onRefresh} disabled={disabled} aria-label={t('app.refresh')} />
      </Tooltip>
      {status}
    </Space>
  );
}

export function AppShellChrome({
  shellNavigationMode, navCollapsed, onCollapsedChange, activePage,
  requestPageNavigation, refreshing, onRefresh, initialState, children
}) {
  const { t } = useI18n();
  const navigate = useLatestCallback((key) => {
    document.querySelector('.app-shell [aria-haspopup="dialog"][aria-controls="navigation-drawer"][aria-expanded="true"]')?.click();
    requestPageNavigation(key);
  });
  const menu = useMemo(() => {
    const page = (key, icon) => ({
      key, path: `/${key}`, name: t(`nav.${key}`), icon, onTitleClick: () => navigate(key)
    });
    return [
      page('dashboard', <AppsIcon />),
      {
        key: 'configure', name: t('nav.configure'), icon: <SettingsIcon />,
        children: [
          page('providers', <ServerIcon />), page('assets', <DatabaseIcon />),
          page('builder', <DeploymentIcon />), page('mapping', <OrgChartIcon />)
        ]
      },
      page('quality', <ShieldIcon />),
      page('history', <FileSearchIcon />),
      { key: 'support', name: t('nav.support'), icon: <ToolIcon />, children: [page('logs', <DocumentIcon />)] }
    ];
  }, [navigate, t]);
  const home = (
    <a href="#dashboard" className="app-header-product" onAuxClick={preventAnchorNavigation}
      onClick={(event) => { event.preventDefault(); navigate('dashboard'); }}>
      {t('app.title')}
    </a>
  );

  return (
    <div className="app-shell">
      <AppShell
        title={t('app.title')}
        renderBrand={() => home}
        menu={menu}
        pathname={`/${activePage}`}
        splitMenus={false}
        renderMenuLink={renderMenuLink}
        labels={{
          skipToContent: t('navigation.skipToContent'),
          primaryNavigation: t('navigation.primary'),
          sectionNavigation: t('navigation.sidebar'),
          collapseSidebar: t('common.collapseSidebar'),
          expandSidebar: t('common.expandSidebar')
        }}
        actions={[
          <HeaderControls key="controls" initialState={initialState} refreshing={refreshing} onRefresh={onRefresh} home={home} />
        ]}
      >
        <NavigationControls mode={shellNavigationMode} navCollapsed={navCollapsed} onCollapsedChange={onCollapsedChange} />
        {children}
      </AppShell>
    </div>
  );
}
