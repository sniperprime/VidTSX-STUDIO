interface NotDownloadedNoteProps {
  /** Which files are still in iCloud, and what to do about it. */
  message: string;
  onRetry: () => void;
  onDismiss: () => void;
}

/** Stays until the files are imported or the user dismisses it (AC-009.9). */
export function NotDownloadedNote({ message, onRetry, onDismiss }: NotDownloadedNoteProps) {
  return (
    <div
      role="alert"
      data-not-downloaded-note
      className="flex items-center gap-3 px-3 py-2 rounded-[10px] bg-app-surface"
      style={{ border: '0.5px solid var(--color-border)' }}
    >
      <div className="flex-1 min-w-0 break-words text-[11px] leading-[1.5] text-text-primary">{message}</div>
      <button
        type="button"
        onClick={onRetry}
        className="shrink-0 px-2 py-0.5 rounded text-[11px] font-semibold text-text-primary hover:bg-app-hover"
      >
        Try again
      </button>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 px-2 py-0.5 rounded text-[11px] text-text-muted hover:text-text-primary hover:bg-app-hover"
      >
        Dismiss
      </button>
    </div>
  );
}
