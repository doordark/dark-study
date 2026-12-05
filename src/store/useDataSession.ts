import { create } from 'zustand';
/** Remount local scene state after a successful restore. Never persisted. */
export const useDataSession = create<{ revision: number; restoring: boolean; recoveryError: string }>(() => ({
  revision: 0,
  restoring: false,
  recoveryError: '',
}));
