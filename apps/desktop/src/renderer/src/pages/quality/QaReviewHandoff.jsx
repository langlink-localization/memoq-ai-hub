import { useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Form, Input, Select, Space, Tabs, Typography } from 'antd';
import { PreviewDialog } from '@langlink-tech/antd-kit/overlay';
import { useI18n } from '../../i18n';
import QaFileReference from './QaFileReference.jsx';
import { inspectReviewCard, MAX_REVIEW_COMMENT, requireLiveFinding, reviewCard } from './qaReviewHandoff.mjs';

// Never carry an unsent comment over to another check, even if the issue IDs are identical.
function ReviewDraft({ api, result, initial, onCopied }) {
  const { t } = useI18n();
  const [findingId, setFindingId] = useState(initial?.finding?.id || result?.findings?.[0]?.id || '');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [copying, setCopying] = useState(false);
  const operation = useRef(0);
  useEffect(() => () => { operation.current++; }, []);
  const choices = result?.findings || [];
  const finding = choices.find((item) => item.id === findingId);
  const card = reviewCard(result, finding, comment);
  const preview = card ? JSON.stringify(card, null, 2) : '';
  async function copy() {
    if (!card || copying) return;
    const id = ++operation.current;
    setCopying(true);
    setError('');
    try {
      await requireLiveFinding(() => api.getQaStatus(), result, finding);
      if (id !== operation.current) return;
      await api.copyText(preview);
      onCopied();
    } catch (reason) {
      setError(t(reason?.code === 'QA_REVIEW_STALE' ? 'quality.handoffStale' : 'quality.copyFailed'));
    } finally {
      setCopying(false);
    }
  }
  if (!card) return <Alert type="warning" showIcon title={t('quality.handoffUnavailable')} />;
  return (
    <>
      <Form.Item label={t('quality.issue')}>
        <Select
          aria-label={t('quality.issue')}
          value={findingId}
          disabled={copying || Boolean(initial)}
          options={choices.map((item) => ({ value: item.id, label: item.message || item.title || item.id }))}
          onChange={(id) => { setFindingId(id); setComment(''); setError(''); }}
        />
      </Form.Item>
      <Form.Item label={t('quality.handoffComment')}>
        <Input.TextArea aria-label={t('quality.handoffComment')} rows={2} maxLength={MAX_REVIEW_COMMENT}
          disabled={copying} value={comment} onChange={(event) => setComment(event.target.value)} />
      </Form.Item>
      <Form.Item label={t('quality.handoffPreview')}>
        <Input.TextArea aria-label={t('quality.handoffPreview')} rows={6} value={preview} readOnly />
      </Form.Item>
      <Space orientation="vertical">
        <Alert type="warning" showIcon title={t('quality.handoffPrivacy')} />
        {error ? <Alert type="error" showIcon title={error} /> : null}
        <Button type="primary" loading={copying} onClick={copy}>{t('quality.handoffCopy')}</Button>
      </Space>
    </>
  );
}

export default function QaReviewHandoff({ api, result, current, busy }) {
  const { t } = useI18n();
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const received = input.trim() ? inspectReviewCard(input, result) : null;
  const matched = received?.status === 'matched';
  const close = () => { setOpen(false); setInput(''); };
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('quality.handoff')}</Button>
      <PreviewDialog title={t('quality.handoff')} open={open} onCancel={close} destroyOnHidden>
        <Tabs destroyOnHidden items={[
          { key: 'card', label: t('quality.localReview'), children: (
            <Form layout="vertical" component="div">
              <Form.Item label={t('quality.handoffPaste')}>
                <Input.TextArea value={input} rows={3} aria-label={t('quality.handoffPaste')}
                  onChange={(event) => setInput(event.target.value)} allowClear />
              </Form.Item>
              {received ? <Form.Item>
                <Alert showIcon type={matched ? 'success' : 'warning'}
                  title={t(matched ? 'quality.handoffMatched' : received.status === 'stale' ? 'quality.handoffStale' : 'quality.handoffInvalid')}
                  description={matched ? <Typography.Paragraph>{received.comment || t('quality.handoffNoComment')}</Typography.Paragraph> : null}
                />
              </Form.Item> : null}
              {open && (!received || matched) ? <ReviewDraft
                key={JSON.stringify([result?.requestId, received?.finding?.id, received?.comment])}
                api={api} result={result} initial={received}
                onCopied={() => { message.success(t('quality.handoffCopied')); close(); }}
              /> : null}
            </Form>
          ) },
          { key: 'qa', label: t('quality.externalReview'), children: (
            <QaFileReference key={JSON.stringify([result?.requestId, current?.contentHash, current?.previewRevision,
              current?.segmentIndex, current?.handoffEligible, busy])}
              api={api} result={result} current={current} busy={busy} />
          ) }
        ]} />
      </PreviewDialog>
    </>
  );
}
