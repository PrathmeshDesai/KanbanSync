import { useState, type FormEvent } from 'react';

export interface AuthFormValues {
  name?: string;
  email: string;
  password: string;
}

export interface AuthViewProps {
  mode: 'login' | 'register';
  isSubmitting: boolean;
  errorMessage: string | null;
  onSubmit: (values: AuthFormValues) => void | Promise<void>;
  onSwitchMode?: (nextMode: 'login' | 'register') => void;
}

export function AuthView({
  mode,
  isSubmitting,
  errorMessage,
  onSubmit,
  onSwitchMode,
}: AuthViewProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const isRegister = mode === 'register';

  function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLocalError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setLocalError('Please enter both email and password.');
      return;
    }

    if (isRegister && !name.trim()) {
      setLocalError('Please enter your name.');
      return;
    }

    onSubmit({
      ...(isRegister ? { name: name.trim() } : {}),
      email: trimmedEmail,
      password,
    });
  }

  const displayError = errorMessage ?? localError;

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4 text-slate-100">
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
            KanbanSync
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">
            {isRegister ? 'Create your account' : 'Sign in to your workspace'}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {isRegister
              ? 'Start organizing boards and syncing GitHub issues and PRs.'
              : 'Access your Kanban boards and live GitHub updates.'}
          </p>
        </div>

        {displayError && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300"
          >
            {displayError}
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="space-y-4">
          {isRegister && (
            <div>
              <label htmlFor="auth-name" className="block text-sm font-medium text-slate-300">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={isSubmitting}
                placeholder="Jane Doe"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none disabled:opacity-60"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-sm font-medium text-slate-300">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isSubmitting}
              placeholder="you@example.com"
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-sm font-medium text-slate-300">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isSubmitting}
              placeholder="••••••••"
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none disabled:opacity-60"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting
              ? isRegister
                ? 'Creating account...'
                : 'Signing in...'
              : isRegister
              ? 'Create account'
              : 'Sign in'}
          </button>
        </form>

        {onSwitchMode && (
          <div className="mt-5 border-t border-slate-800 pt-4 text-center text-sm text-slate-400">
            {isRegister ? (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => onSwitchMode('login')}
                  disabled={isSubmitting}
                  className="font-medium text-indigo-400 hover:text-indigo-300 disabled:opacity-60"
                >
                  Sign in
                </button>
              </>
            ) : (
              <>
                New to KanbanSync?{' '}
                <button
                  type="button"
                  onClick={() => onSwitchMode('register')}
                  disabled={isSubmitting}
                  className="font-medium text-indigo-400 hover:text-indigo-300 disabled:opacity-60"
                >
                  Create an account
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}