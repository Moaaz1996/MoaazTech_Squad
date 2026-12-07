'use client';

import { useEffect } from 'react';

/**
 * CR-012 (ADR-021): Undo restores an item while another screen shows its list (the chat list after a conversation
 * was moved to the Trash from its own page). The list listens and reloads.
 */
const EVENT = 'msq:trash-change';

export function announceTrashChange(): void {
  window.dispatchEvent(new Event(EVENT));
}

export function useTrashChange(onChange: () => void): void {
  useEffect(() => {
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [onChange]);
}
