/**
 * Visually hidden live region that announces the pending-reply state to
 * screen readers (WCAG 4.1.3). Always mounted so the region exists before its
 * text changes; the label is only present while `active`.
 */
export function ThinkingStatus({ active, label }: { active: boolean; label: string }) {
  return (
    <div role="status" className="sr-only">
      {active ? label : ''}
    </div>
  );
}
