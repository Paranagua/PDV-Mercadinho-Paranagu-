import React, { useState } from 'react';
import {
  Store,
  Lock,
  Mail,
  User,
  LogIn,
  UserPlus,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle,
  Database,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Save,
} from 'lucide-react';
import {
  clearSupabaseConfig,
  getSupabaseConfig,
  saveSupabaseConfig,
  signInWithEmail,
  signUpWithEmail,
  testSupabaseConnection,
} from '../../lib/supabase/client';

interface AuthScreenProps {
  onAuthSuccess: () => void;
  onSupabaseConfigChanged: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthSuccess,
  onSupabaseConfigChanged,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [nomeOperador, setNomeOperador] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');

  // Painel opcional para editar ou limpar conexão Supabase caso necessário
  const initialCfg = getSupabaseConfig();
  const [showConnectionPanel, setShowConnectionPanel] = useState<boolean>(false);
  const [supabaseUrl, setSupabaseUrl] = useState<string>(initialCfg.url);
  const [supabaseKey, setSupabaseKey] = useState<string>(initialCfg.anonKey);
  const [connStatus, setConnStatus] = useState<{ success: boolean; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!email.trim() || !password) {
      setErrorMsg('Informe o e-mail e a senha do operador.');
      return;
    }

    if (mode === 'signup' && password.length < 6) {
      setErrorMsg('A senha deve ter no mínimo 6 caracteres.');
      return;
    }

    setIsLoading(true);
    try {
      if (mode === 'login') {
        const res = await signInWithEmail(email, password);
        if (res.success && res.session) {
          onAuthSuccess();
        } else {
          setErrorMsg(res.error || 'Não foi possível entrar.');
        }
      } else {
        const res = await signUpWithEmail(email, password, nomeOperador);
        if (!res.success) {
          setErrorMsg(res.error || 'Não foi possível cadastrar o operador.');
        } else if (res.requiresEmailConfirmation) {
          setSuccessMsg(
            'Operador cadastrado! Verifique seu e-mail para confirmar a conta antes de entrar.'
          );
          setMode('login');
        } else if (res.session) {
          onAuthSuccess();
        } else {
          setSuccessMsg('Cadastro realizado! Faça login com seu e-mail e senha.');
          setMode('login');
        }
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao autenticar.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveConnection = async () => {
    setConnStatus(null);
    saveSupabaseConfig(supabaseUrl, supabaseKey);
    const res = await testSupabaseConnection(supabaseUrl, supabaseKey);
    setConnStatus(res);
    onSupabaseConfigChanged();
  };

  const handleUseLocalMode = () => {
    clearSupabaseConfig();
    onSupabaseConfigChanged();
  };

  return (
    <div className="min-h-screen w-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md space-y-6 my-auto">
        {/* Cabeçalho da Marca */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 flex items-center justify-center text-white shadow-lg shadow-emerald-950 mx-auto">
            <Store className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Mercadinho Paranaguá
          </h1>
          <p className="text-xs text-slate-400">
            Sistema Comercial & Frente de Caixa (PDV)
          </p>
        </div>

        {/* Cartão Principal de Autenticação */}
        <div className="rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
          {/* Seletor de Modo: Entrar vs Cadastrar */}
          <div className="grid grid-cols-2 border-b border-slate-800 bg-slate-950/60">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
                setSuccessMsg('');
              }}
              className={`py-3.5 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors border-b-2 ${
                mode === 'login'
                  ? 'border-emerald-500 text-emerald-400 bg-slate-900/80'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <LogIn className="w-4 h-4" />
              <span>Entrar no Caixa</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg('');
                setSuccessMsg('');
              }}
              className={`py-3.5 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors border-b-2 ${
                mode === 'signup'
                  ? 'border-emerald-500 text-emerald-400 bg-slate-900/80'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>Novo Operador</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-900/60 flex items-start gap-2.5 text-xs text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Banco conectado com proteção <strong>RLS (Row Level Security)</strong>. Autentique-se com sua conta Supabase para liberar o PDV e o estoque.
              </span>
            </div>

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Nome do Operador
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={nomeOperador}
                    onChange={(e) => setNomeOperador(e.target.value)}
                    placeholder="Ex: Maria (Caixa 01)"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                E-mail *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operador@mercadinhoparanagua.com.br"
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-hidden focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Senha *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-hidden focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-rose-950/80 border border-rose-800 text-rose-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3 rounded-lg bg-emerald-950/80 border border-emerald-800 text-emerald-200 text-xs flex items-start gap-2">
                <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 shadow-lg shadow-emerald-950 disabled:opacity-50"
            >
              {isLoading ? (
                <span>Autenticando...</span>
              ) : mode === 'login' ? (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Acessar Sistema PDV</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>Cadastrar Operador</span>
                </>
              )}
            </button>
          </form>

          {/* Rodapé Técnico: Ajustar Conexão Supabase ou Alternar para Modo Local */}
          <div className="border-t border-slate-800 bg-slate-950/70 px-6 py-3 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => setShowConnectionPanel(!showConnectionPanel)}
                className="text-slate-400 hover:text-slate-200 flex items-center gap-1.5 font-medium"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Configurar Conexão Supabase</span>
                {showConnectionPanel ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={handleUseLocalMode}
                className="text-slate-500 hover:text-amber-300 font-medium"
              >
                Usar Modo Local
              </button>
            </div>

            {showConnectionPanel && (
              <div className="pt-2 space-y-3 border-t border-slate-800/80">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Project URL
                  </label>
                  <input
                    type="url"
                    value={supabaseUrl}
                    onChange={(e) => setSupabaseUrl(e.target.value)}
                    placeholder="https://seu-projeto.supabase.co"
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Anon Key (Chave Pública)
                  </label>
                  <input
                    type="password"
                    value={supabaseKey}
                    onChange={(e) => setSupabaseKey(e.target.value)}
                    placeholder="eyJhbGciOiJI..."
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
                {connStatus && (
                  <div
                    className={`p-2.5 rounded-lg text-[11px] ${
                      connStatus.success
                        ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800'
                        : 'bg-rose-950/70 text-rose-300 border border-rose-800'
                    }`}
                  >
                    {connStatus.message}
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleSaveConnection}
                  className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Atualizar URL e Chave</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
