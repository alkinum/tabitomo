import { t } from '../../packages/tabitomo-core/src/i18n';
import { X } from 'lucide-react';

interface UpdateNotificationProps {
  onUpdate: () => void;
  onDismiss: () => void;
}

export function UpdateNotification({ onUpdate, onDismiss }: UpdateNotificationProps) {
  return (
    <aside className="tt-ui tt-update" aria-label={t('App update')}>
      <div role="status">
        <strong>{t('Update available')}</strong>
        <small>{t('Save your edits before reloading.')}</small>
      </div>
      <button type="button" className="tt-link" onClick={onUpdate}>{t('Reload')}</button>
      <button type="button" className="tt-icon" onClick={onDismiss} aria-label={t('Dismiss update')}>
        <X size={18} aria-hidden="true" />
      </button>
    </aside>
  );
}
