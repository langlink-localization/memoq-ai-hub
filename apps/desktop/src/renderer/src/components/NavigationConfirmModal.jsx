import { Alert, Button, Flex, Space, Typography } from 'antd';
import { PreviewDialog } from '@langlink-tech/antd-kit/overlay';
import { useI18n } from '../i18n';

const { Text } = Typography;

// Confirmation dialog shown when navigating away from a dirty provider or
// profile editor. Offers stay / discard-and-continue / save-and-continue; the
// save path stays disabled while the provider connection check is stale.
export default function NavigationConfirmModal({
  pendingNavigation,
  navigationResolving,
  currentProvider,
  currentProfile,
  currentProviderConnectionMeta,
  onStay,
  onDiscardAndContinue,
  onSaveAndContinue
}) {
  const { t } = useI18n();

  return (
    <PreviewDialog
      title={t('navigation.unsavedTitle')}
      open={Boolean(pendingNavigation)}
      onCancel={onStay}
      closable={!navigationResolving}
      mask={{ closable: !navigationResolving }}
      keyboard={!navigationResolving}
    >
      <Space orientation="vertical" size={16} className="app-block-space">
        <Space orientation="vertical" size={8}>
          <Text>{t('navigation.unsavedDescription', {
            name: pendingNavigation?.dirtyKind === 'provider' ? currentProvider?.name || '-' : currentProfile?.name || '-'
          })}</Text>
          {pendingNavigation?.dirtyKind === 'provider' && currentProviderConnectionMeta.color !== 'green' ? (
            <Alert type="warning" showIcon title={t('navigation.providerMustTestBeforeSave')} />
          ) : null}
        </Space>
        <Flex justify="end" gap={8}>
          <Button onClick={onStay} disabled={navigationResolving}>
            {t('navigation.stay')}
          </Button>
          <Button danger onClick={onDiscardAndContinue} disabled={navigationResolving}>
            {t('navigation.discardAndContinue')}
          </Button>
          <Button
            type="primary"
            loading={navigationResolving}
            disabled={pendingNavigation?.dirtyKind === 'provider' && currentProviderConnectionMeta.color !== 'green'}
            onClick={() => void onSaveAndContinue()}
          >
            {t('navigation.saveAndContinue')}
          </Button>
        </Flex>
      </Space>
    </PreviewDialog>
  );
}
