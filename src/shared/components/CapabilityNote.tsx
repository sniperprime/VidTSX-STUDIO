import type { FeatureGate } from '../capabilities/capability-store';

/** Why a feature is off, next to its disabled action. Point the action's
 *  `aria-describedby` at `id`. Renders nothing when there is no reason. */
export function CapabilityNote({ gate, id, className = '' }: { gate: FeatureGate; id: string; className?: string }) {
  if (!gate.reason) return null;
  return (
    <div className={`text-[10px] text-text-muted ${className}`} data-capability-note>
      <span id={id}>{gate.reason}</span>
      {gate.retry && (
        <button type="button" onClick={gate.retry} className="ml-1.5 text-accent-light underline-offset-2 hover:underline">
          Try again
        </button>
      )}
    </div>
  );
}
