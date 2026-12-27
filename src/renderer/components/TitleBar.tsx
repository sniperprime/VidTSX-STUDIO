/** The drag area macOS needs: the window there has no system title bar. */
export function TitleBar() {
  return (
    <div
      data-testid="title-bar"
      className="h-8 shrink-0 select-none bg-app-deep flex items-center justify-center gap-1.5"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <img src="./icon.png" alt="" width={16} height={16} style={{ display: 'block' }} />
      <span className="text-text-muted" style={{ fontSize: '11px' }}>
        VidTSX Studio
      </span>
    </div>
  );
}
