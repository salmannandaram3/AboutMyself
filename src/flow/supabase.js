// Supabase backend for the portfolio.
//
// 1. Create a Supabase project at https://supabase.com
// 2. Run the SQL in supabase/schema.sql (see repo root) in the SQL editor.
// 3. Fill in SUPABASE_URL and SUPABASE_ANON_KEY below (Project Settings -> API).
//    The anon key is public and safe to commit; writes are protected by RLS.
// 4. In Supabase Auth, create an owner user (email + password). Only that
//    authenticated user can write content.

export const SUPABASE_URL = 'https://yhbnllffqbqfkmpyasya.supabase.co';   // e.g. https://xxxx.supabase.co
export const SUPABASE_ANON_KEY = 'sb_publishable_ZNhlfxiu_IHfngm1mnFdZQ_ffehwKru'; // public anon key

let client = null;
let loadPromise = null;

export async function getSupabase() {
  if (client) return client;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  if (!loadPromise) {
    loadPromise = import('https://esm.sh/@supabase/supabase-js@2').then((m) => {
      client = m.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      return client;
    }).catch(() => null);
  }
  return loadPromise;
}

export async function fetchContent() {
  const sb = await getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb.from('portfolio_content').select('data').eq('id', 'main').single();
    if (error || !data) return null;
    return data.data || null;
  } catch {
    return null;
  }
}

export async function saveContent(payload) {
  const sb = await getSupabase();
  if (!sb) return false;
  try {
    const { error } = await sb.from('portfolio_content').upsert({ id: 'main', data: payload, updated_at: new Date().toISOString() });
    return !error;
  } catch {
    return false;
  }
}

export async function signInOwner(email, password) {
  const sb = await getSupabase();
  if (!sb) return { error: 'Supabase not configured' };
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  return { data, error };
}

export async function signOutOwner() {
  const sb = await getSupabase();
  if (!sb) return;
  await sb.auth.signOut();
}

export async function isOwner() {
  const sb = await getSupabase();
  if (!sb) return false;
  try {
    const { data } = await sb.auth.getSession();
    return !!data?.session;
  } catch {
    return false;
  }
}
