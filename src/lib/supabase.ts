import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

const SUPABASE_FETCH_TIMEOUT_MS = 15_000;

/** Wraps fetch with a hard timeout so stalled requests fail cleanly and show an error instead of spinning forever. */
function fetchWithSupabaseTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, SUPABASE_FETCH_TIMEOUT_MS);
  const callerSignal = init?.signal;
  const forwardAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort();
    } else {
      callerSignal.addEventListener('abort', forwardAbort, { once: true });
    }
  }
  return fetch(input, { ...init, signal: controller.signal })
    .catch((err) => {
      if (timedOut) {
        throw new Error('ការភ្ជាប់ Database យឺតហួសកំណត់ (Timeout 15s)។ សូមពិនិត្យអ៊ីនធឺណិត ឬសាកល្បងម្ដងទៀត។');
      }
      throw err;
    })
    .finally(() => {
      window.clearTimeout(timer);
      if (callerSignal) {
        callerSignal.removeEventListener('abort', forwardAbort);
      }
    });
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      global: {
        fetch: fetchWithSupabaseTimeout,
      },
    })
  : null;
