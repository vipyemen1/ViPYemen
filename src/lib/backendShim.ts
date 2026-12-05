// Temporary compatibility shim (V6.28.0 migration). Replaces backend/react hooks.
// Provides Supabase-backed reads for ads/offers; other queries return undefined (safe).
import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

type Any = any;

export function useQuery(ref?: Any, args?: Any): Any {
  const [data, setData] = useState<any>(undefined);
  const key = typeof ref === 'string' ? ref : (ref?.__name || ref?.name || JSON.stringify(ref));
  const skip = args === 'skip';
  useEffect(() => {
    if (skip) { setData(undefined); return; }
    let alive = true;
    const name = String(key || '');
    async function load() {
      try {
        const c = supabase.client as any;
        if (!c) { if (alive) setData(undefined); return; }
        // map known refs
        if (name.includes('ads') && name.includes('list')) {
          const { data } = await c.from('ads').select('*').eq('status','active').order('created_at',{ascending:false}).limit(args?.limit || 100);
          if (alive) setData(data || []);
          return;
        }
        if (name.includes('offers') && name.includes('list')) {
          const { data } = await c.from('offers').select('*').eq('status','published').order('created_at',{ascending:false}).limit(args?.limit || 100);
          if (alive) setData(data || []);
          return;
        }
        if (name.includes('controlPanel') && name.includes('publicState')) {
          const [{ count: ads }, { count: offers }] = await Promise.all([
            c.from('ads').select('id',{count:'exact',head:true}).eq('status','active'),
            c.from('offers').select('id',{count:'exact',head:true}).eq('status','published'),
          ]);
          if (alive) setData({ ads: ads||0, offers: offers||0 });
          return;
        }
        // unknown: return undefined safely
        if (alive) setData(undefined);
      } catch { if (alive) setData(undefined); }
    }
    load();
    // realtime for ads/offers
    let ch: any;
    try {
      const c = supabase.client as any;
      if (c && (name.includes('ads') || name.includes('offers'))) {
        const table = name.includes('ads') ? 'ads' : 'offers';
        ch = c.channel(`shim-${table}-${Math.random()}`).on('postgres_changes',{event:'*',schema:'public',table}, load).subscribe();
      }
    } catch {}
    return () => { alive = false; try { ch?.unsubscribe?.(); } catch {} };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, skip, JSON.stringify(args ?? null)]);
  return data;
}

export function useMutation(..._refs: any[]) {
  return async (_args?: Any): Promise<any> => { console.warn('Supabase migration: mutation not wired for this screen'); return {}; };
}
export function useAction(..._refs: any[]) {
  return async (_args?: Any): Promise<any> => { console.warn('Supabase migration: mutation not wired for this screen'); return {}; };
}
export function usebackend() { return { query: async () => undefined, mutation: async () => undefined, action: async () => undefined }; }
export function usePaginatedQuery(_ref: Any, _args: Any, _opts?: Any) { return { results: [], status: 'Exhausted', loadMore: () => {} }; }
export const Authenticated = ({ children }: any) => children;
export const Unauthenticated = ({ children }: any) => children;
export const AuthLoading = (_: any) => null;


export function useQuery_experimental(opts: any): any {
  // compat: {query, args, throwOnError} shape
  const q = opts?.query;
  const a = opts?.args ?? {};
  const data = useQuery(q, a);
  return { status: data === undefined ? 'pending' : 'success', data };
}
