import { createClient, Session, SupabaseClient, User } from '@supabase/supabase-js';

const STORAGE_KEY = 'mercadinho_supabase_config';

interface StoredConfig {
  url: string;
  anonKey: string;
}

let supabaseInstance: SupabaseClient | null = null;
let currentUrl: string = '';
let currentKey: string = '';
let runtimeServerConfig: StoredConfig | null = null;
let serverConfigSynced: boolean = false;

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function hasEnvSupabaseConfig(): boolean {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  return Boolean(
    envUrl &&
      envKey &&
      isValidHttpUrl(envUrl) &&
      !envUrl.includes('EXAMPLE') &&
      !envKey.includes('EXAMPLE')
  );
}

function getStorefrontHashConfig(): { url: string; anonKey: string } | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  if (!hash.startsWith('#cfg=')) return null;
  try {
    const raw = hash.slice(5);
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = decodeURIComponent(escape(atob(padded)));
    const parsed = JSON.parse(json);
    if (
      parsed &&
      typeof parsed.u === 'string' &&
      typeof parsed.k === 'string' &&
      isValidHttpUrl(parsed.u.trim()) &&
      parsed.k.trim().length > 10
    ) {
      return { url: parsed.u.trim(), anonKey: parsed.k.trim() };
    }
  } catch {
    return null;
  }
  return null;
}

export function slugifyStoreName(nomeFantasia?: string): string {
  const slug = (nomeFantasia || 'mercadinho-paranagua')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'loja-online';
}

export async function syncPublicConfigToServer(
  url: string,
  anonKey: string
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const res = await fetch('/api/public-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: url.trim(), anonKey: anonKey.trim() }),
    });
    if (res.ok) {
      serverConfigSynced = true;
      return true;
    }
  } catch {
    // ignore if static-only hosting
  }
  return false;
}

export async function clearPublicConfigOnServer(): Promise<void> {
  runtimeServerConfig = null;
  serverConfigSynced = false;
  if (typeof window === 'undefined') return;
  try {
    await fetch('/api/public-config', { method: 'DELETE' });
  } catch {
    // ignore
  }
}

export async function hydratePublicConfigFromServer(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const res = await fetch('/api/public-config', { cache: 'no-store' });
    if (!res.ok) return false;
    const data = (await res.json()) as { configured?: boolean; url?: string; anonKey?: string };
    if (data?.configured && data.url && data.anonKey && isValidHttpUrl(data.url)) {
      runtimeServerConfig = { url: data.url.trim(), anonKey: data.anonKey.trim() };
      serverConfigSynced = true;
      if (currentUrl !== runtimeServerConfig.url || currentKey !== runtimeServerConfig.anonKey) {
        supabaseInstance = null;
      }
      return true;
    }
  } catch {
    // ignore if static-only hosting
  }
  return false;
}

export function buildPublicStorefrontUrl(nomeFantasia?: string): string {
  const slug = slugifyStoreName(nomeFantasia);
  if (typeof window === 'undefined') return `?${slug}`;
  const cleanPath = window.location.pathname === '/index.html' ? '/' : window.location.pathname;
  const baseUrl = `${window.location.origin}${cleanPath}?${slug}`;
  if (hasEnvSupabaseConfig() || serverConfigSynced) {
    return baseUrl;
  }
  const cfg = getSupabaseConfig();
  if (cfg.isConfigured && cfg.url && cfg.anonKey) {
    try {
      const payload = JSON.stringify({ u: cfg.url, k: cfg.anonKey });
      const b64 = btoa(unescape(encodeURIComponent(payload)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      return `${baseUrl}#cfg=${b64}`;
    } catch {
      return baseUrl;
    }
  }
  return baseUrl;
}

export function getSupabaseConfig(): { url: string; anonKey: string; isConfigured: boolean } {
  const hashCfg = getStorefrontHashConfig();
  if (hashCfg) {
    return {
      url: hashCfg.url,
      anonKey: hashCfg.anonKey,
      isConfigured: true,
    };
  }

  if (typeof window !== 'undefined') {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed: StoredConfig = JSON.parse(raw);
        if (parsed.url && parsed.anonKey && isValidHttpUrl(parsed.url.trim())) {
          return {
            url: parsed.url.trim(),
            anonKey: parsed.anonKey.trim(),
            isConfigured: true,
          };
        }
      } catch (e) {
        console.error('Erro ao ler configuração do Supabase:', e);
      }
    }
  }

  if (runtimeServerConfig && isValidHttpUrl(runtimeServerConfig.url)) {
    return {
      url: runtimeServerConfig.url,
      anonKey: runtimeServerConfig.anonKey,
      isConfigured: true,
    };
  }

  const envUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

  const isConfigured = Boolean(
    envUrl &&
      envKey &&
      isValidHttpUrl(envUrl) &&
      !envUrl.includes('EXAMPLE') &&
      !envKey.includes('EXAMPLE')
  );

  return {
    url: envUrl,
    anonKey: envKey,
    isConfigured,
  };
}

export function saveSupabaseConfig(url: string, anonKey: string): void {
  if (typeof window === 'undefined') return;
  const cleanUrl = url.trim();
  const cleanKey = anonKey.trim();
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      url: cleanUrl,
      anonKey: cleanKey,
    })
  );
  supabaseInstance = null;
  currentUrl = '';
  currentKey = '';
  void syncPublicConfigToServer(cleanUrl, cleanKey);
}

export function clearSupabaseConfig(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(STORAGE_KEY);
  supabaseInstance = null;
  currentUrl = '';
  currentKey = '';
  void clearPublicConfigOnServer();
}

export function getSupabase(): SupabaseClient | null {
  const config = getSupabaseConfig();
  if (!config.isConfigured || !config.url || !config.anonKey) {
    return null;
  }

  if (supabaseInstance && currentUrl === config.url && currentKey === config.anonKey) {
    return supabaseInstance;
  }

  try {
    supabaseInstance = createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    currentUrl = config.url;
    currentKey = config.anonKey;
    return supabaseInstance;
  } catch (err) {
    console.error('Erro ao inicializar cliente Supabase:', err);
    return null;
  }
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig().isConfigured;
}

export function translateAuthError(message: string): string {
  const msg = (message || '').toLowerCase();
  if (msg.includes('invalid login credentials')) {
    return 'E-mail ou senha incorretos.';
  }
  if (msg.includes('email not confirmed')) {
    return 'E-mail ainda não confirmado. Verifique sua caixa de entrada ou desative a confirmação de e-mail em Authentication > Providers > Email no Supabase.';
  }
  if (msg.includes('user already registered') || msg.includes('already exists')) {
    return 'Este e-mail já está cadastrado no sistema.';
  }
  if (msg.includes('password should be at least')) {
    return 'A senha deve ter no mínimo 6 caracteres.';
  }
  if (msg.includes('unable to validate email address') || msg.includes('invalid email')) {
    return 'Informe um endereço de e-mail válido.';
  }
  if (msg.includes('rate limit')) {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
  }
  return message || 'Erro ao autenticar no Supabase.';
}

export async function getCurrentSession(): Promise<Session | null> {
  const client = getSupabase();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session ?? null;
}

export function getOperatorDisplayName(user: User | null | undefined): string {
  if (!user) return 'Caixa 01';
  const metaName = user.user_metadata?.nome_operador || user.user_metadata?.full_name;
  if (metaName && typeof metaName === 'string' && metaName.trim()) {
    return metaName.trim();
  }
  if (user.email) {
    return user.email.split('@')[0];
  }
  return 'Caixa 01';
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<{ success: boolean; session?: Session | null; error?: string }> {
  const client = getSupabase();
  if (!client) {
    return { success: false, error: 'Supabase não está configurado.' };
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    return { success: false, error: translateAuthError(error.message) };
  }

  return { success: true, session: data.session };
}

export async function signUpWithEmail(
  email: string,
  password: string,
  nomeOperador: string
): Promise<{
  success: boolean;
  session?: Session | null;
  requiresEmailConfirmation?: boolean;
  error?: string;
}> {
  const client = getSupabase();
  if (!client) {
    return { success: false, error: 'Supabase não está configurado.' };
  }

  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        nome_operador: nomeOperador.trim() || email.split('@')[0],
      },
    },
  });

  if (error) {
    return { success: false, error: translateAuthError(error.message) };
  }

  const requiresEmailConfirmation = Boolean(data.user && !data.session);
  return {
    success: true,
    session: data.session,
    requiresEmailConfirmation,
  };
}

export async function signOutSupabase(): Promise<void> {
  const client = getSupabase();
  if (!client) return;
  await client.auth.signOut();
}

export async function testSupabaseConnection(
  url?: string,
  anonKey?: string
): Promise<{ success: boolean; message: string; details?: unknown }> {
  try {
    let client: SupabaseClient | null;
    const targetUrl = (url || getSupabaseConfig().url || '').trim();
    const targetKey = (anonKey || getSupabaseConfig().anonKey || '').trim();

    if (!targetUrl || !targetKey) {
      return {
        success: false,
        message: 'Credenciais do Supabase não configuradas.',
      };
    }

    if (!isValidHttpUrl(targetUrl)) {
      return {
        success: false,
        message: 'URL do projeto inválida. Deve começar com https://',
      };
    }

    if (url && anonKey) {
      // Verifica se é a mesma URL/Key já ativa para aproveitar a sessão autenticada
      const current = getSupabaseConfig();
      if (current.url === targetUrl && current.anonKey === targetKey) {
        client = getSupabase();
      } else {
        client = createClient(targetUrl, targetKey, {
          auth: { persistSession: false },
        });
      }
    } else {
      client = getSupabase();
    }

    if (!client) {
      return {
        success: false,
        message: 'Não foi possível inicializar o cliente Supabase.',
      };
    }

    const { data, error } = await client
      .from('configuracoes_loja')
      .select('nome_fantasia')
      .limit(1);

    if (error) {
      // Acesso negado para anônimo por conta da RLS restrita a authenticated
      if (error.code === '42501' || error.message?.toLowerCase().includes('permission denied')) {
        return {
          success: true,
          message:
            'Conectado ao Supabase com proteção RLS ativa! Acesso anônimo bloqueado corretamente; faça login como operador autenticado para operar os dados.',
          details: { rlsProtected: true },
        };
      }

      if (error.code === '42P01') {
        return {
          success: true,
          message:
            'Conectado ao Supabase! Porém as tabelas ainda não foram criadas. Execute o script schema.sql no SQL Editor.',
          details: { tablesMissing: true },
        };
      }

      return {
        success: false,
        message: `Erro ao conectar: ${error.message} (Código: ${error.code || 'N/A'})`,
        details: error,
      };
    }

    return {
      success: true,
      message: 'Conexão com o Supabase estabelecida e autenticada com sucesso!',
      details: data,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro desconhecido';
    return {
      success: false,
      message: `Falha de rede ou URL inválida: ${message}`,
      details: err,
    };
  }
}
