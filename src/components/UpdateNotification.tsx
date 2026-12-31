import { X } from 'lucide-react';

interface UpdateNotificationProps {
  onUpdate: () => void;
  onDismiss: () => void;
}

export function UpdateNotification({ onUpdate, onDismiss }: UpdateNotificationProps) {
  return (
    <aside className="tt-ui tt-update" aria-label="App update">
      <div role="status">
        <strong>Update available</strong>
        <small>Save your edits before reloading.</small>
      </div>
      <button type="button" className="tt-link" onClick={onUpdate}>Reload</button>
      <button type="button" className="tt-icon" onClick={onDismiss} aria-label="Dismiss update">
        <X size={18} aria-hidden="true" />
      </button>
    </aside>
  );
}
