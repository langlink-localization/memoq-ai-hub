import { useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Col, Form, Input, Row, Space, Typography, Upload } from 'antd';
import { useI18n } from '../../i18n';
import { makeBinding, REFERENCE_LIMIT, verifyReference } from './qaFileReference.mjs';

export default function QaFileReference({ api, result, current, busy }) {
  const { t } = useI18n();
  const { message } = App.useApp();
  const [fields, setFields] = useState({ projectId: '', unitId: '', mid: '', file: null, reviewId: '', text: '' });
  const [pending, setPending] = useState('');
  const [match, setMatch] = useState(null);
  const [error, setError] = useState('');
  const operation = useRef(0);
  const feedback = useRef(null);
  useEffect(() => {
    if (match || error) feedback.current?.scrollIntoView({ block: 'nearest' });
  }, [match, error]);
  useEffect(() => () => { operation.current++; }, []);
  if (busy || !current?.handoffEligible || !result || result.status !== 'complete') {
    return <Alert type="warning" showIcon title={t('quality.mappingUnavailable')} />;
  }

  function update(field, value) {
    operation.current++;
    setError('');
    setMatch(null);
    setFields((previous) => ({ ...previous, [field]: value }));
  }

  async function run(action) {
    if (pending) return;
    const id = ++operation.current;
    setPending(action);
    setError('');
    setMatch(null);
    try {
      const status = () => api.getQaStatus();
      if (action === 'verify') {
        const checked = await verifyReference(fields.text, fields.reviewId, fields, result, status);
        if (operation.current === id) setMatch(checked);
      } else {
        const binding = await makeBinding(fields, result, status);
        if (operation.current !== id) return;
        try {
          await api.copyText(JSON.stringify(binding));
          if (operation.current === id) message.success(t('quality.handoffCopied'));
        } catch {
          if (operation.current === id) setError(t('quality.copyFailed'));
        }
      }
    } catch {
      if (operation.current === id) setError(t('quality.mappingFailed'));
    } finally {
      if (operation.current === id) setPending('');
    }
  }

  const ready = fields.projectId && fields.unitId && fields.file;
  const field = (name, label, maxLength = 96) => (
    <Form.Item label={t(label)}>
      <Input aria-label={t(label)} value={fields[name]} maxLength={maxLength} disabled={!!pending}
        onChange={(event) => update(name, event.target.value)} />
    </Form.Item>
  );
  return (
    <Form component="div" layout="vertical">
      <Form.Item>
        <Alert type="info" showIcon title={t('quality.mappingGuide')}
          description={t('quality.mappingScope', { document: current.documentId })} />
      </Form.Item>
      <Row gutter={12}>
        <Col xs={24} sm={10}>{field('projectId', 'quality.mappingProject')}</Col>
        <Col xs={12} sm={7}>{field('unitId', 'quality.mappingUnit')}</Col>
        <Col xs={12} sm={7}>{field('mid', 'quality.mappingMid')}</Col>
      </Row>
      <Form.Item>
        <Space wrap>
          <Upload showUploadList={false} accept=".xlf,.xliff,.mqxliff,.sdlxliff,.mqxlz" multiple={false} disabled={!!pending}
            beforeUpload={(file) => { update('file', file); return Upload.LIST_IGNORE; }}>
            <Button disabled={!!pending}>{t('quality.mappingFile')}</Button>
          </Upload>
          <Button disabled={!ready || !!pending} loading={pending === 'copy'} onClick={() => run('copy')}>
            {t('quality.mappingCopy')}
          </Button>
        </Space>
        {fields.file ? <Typography.Paragraph>{fields.file.name}</Typography.Paragraph> : null}
      </Form.Item>
      {field('reviewId', 'quality.mappingLatest', 64)}
      <Form.Item label={t('quality.mappingPaste')}>
        <Input.TextArea aria-label={t('quality.mappingPaste')} rows={3} maxLength={REFERENCE_LIMIT}
          disabled={!!pending} value={fields.text} onChange={(event) => update('text', event.target.value)} />
      </Form.Item>
      <Space orientation="vertical">
        <Button type="primary" disabled={!ready || !fields.reviewId || !fields.text || !!pending}
          loading={pending === 'verify'} onClick={() => run('verify')}>{t('quality.mappingVerify')}</Button>
        <div ref={feedback} aria-live="polite">
          {error ? <Alert type="warning" showIcon title={error} /> : null}
          {match ? <Alert type="success" showIcon title={t('quality.mappingMatch', { rule: match.ruleId, key: match.segmentKey })}
            description={<>
              <Typography.Paragraph>{current.source}</Typography.Paragraph>
              <Typography.Paragraph>{current.target}</Typography.Paragraph>
              {t('quality.mappingPending')}
            </>} /> : null}
        </div>
      </Space>
    </Form>
  );
}
