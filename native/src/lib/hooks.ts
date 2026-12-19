// Permissive hooks for migrated native app (Supabase backend).
import { useState } from 'react';
export function useMutation(_ref?: any) { return async (_args?: any) => ({ ok: false, error: 'unsupported_action' } as any); }
export function useAction(_ref?: any) { return async (_args?: any) => ({ ok: false, error: 'unsupported_action' } as any); }
export function useQuery(_ref?: any, _args?: any) { return undefined as any; }
