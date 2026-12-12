import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GitBranch,
  GitMerge,
  Layers,
  LoaderCircle,
} from 'lucide-react';

export interface AuthFormValues {
  username?: string;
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
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const isRegister = mode === 'register';

  function handleModeSwitch(nextMode: 'login' | 'register') {
    setLocalError(null);
    onSwitchMode?.(nextMode);
  }

  function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLocalError(null);

    const trimmedUsername = username.trim();
    const trimmedEmail = email.trim();

    if (isRegister && !trimmedUsername) {
      setLocalError('Please choose a username.');
      return;
    }

    if (!trimmedEmail || !password) {
      setLocalError('Please enter both email and password.');
      return;
    }

    if (isRegister && password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }

    onSubmit({
      ...(isRegister ? { username: trimmedUsername } : {}),
      email: trimmedEmail,
      password,
    });
  }

  const displayError = errorMessage ?? localError;

  return (
    <main className="relative flex min-h-dvh w-full items-center justify-center overflow-x-hidden bg-background px-4 py-8 text-foreground sm:px-6 lg:px-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(79,70,229,0.08),transparent_45%),radial-gradient(circle_at_bottom_right,rgba(15,23,42,0.05),transparent_40%)]"
      />

      <div className="relative z-10 grid w-full max-w-5xl items-center gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,440px)] lg:gap-12">
        <section className="hidden flex-col justify-between gap-8 lg:flex">
          <div>
            <div className="inline-flex items-center gap-2.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground shadow-xs">
              <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <GitBranch className="size-3" />
              </span>
              KanbanSync Workspace
            </div>
            <h1 className="mt-6 text-4xl font-semibold tracking-tight text-foreground xl:text-[42px] xl:leading-[1.15]">
              Ship tasks faster with live GitHub context.
            </h1>
            <p className="mt-4 max-w-md text-base leading-7 text-muted-foreground">
              Organize sprints on clean Kanban boards, import repository issues in one click, and
              watch pull requests, commits, and CI runs update in real time.
            </p>
          </div>

          <div className="grid gap-3.5">
            <div className="flex items-start gap-3.5 rounded-2xl border border-border bg-card/90 p-4 shadow-xs">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Layers className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">Structured board flow</p>
                <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                  Track blocked work, column WIP limits, and card transitions across your team.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5 rounded-2xl border border-border bg-card/90 p-4 shadow-xs">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <GitMerge className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">Real-time GitHub sync</p>
                <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                  Link issues, pull requests, commits, and GitHub Actions workflows directly to cards.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl shadow-slate-900/5 sm:p-8">
          <div className="mb-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
                <GitBranch className="size-4" />
              </span>
              <div>
                <p className="text-sm font-semibold tracking-tight text-foreground">KanbanSync</p>
                <p className="text-xs text-muted-foreground">Projects &amp; GitHub in sync</p>
              </div>
            </div>
          </div>

          {onSwitchMode && (
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="mb-6 grid grid-cols-2 rounded-xl border border-border bg-muted/60 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!isRegister}
                disabled={isSubmitting}
                onClick={() => handleModeSwitch('login')}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                  !isRegister
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isRegister}
                disabled={isSubmitting}
                onClick={() => handleModeSwitch('register')}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                  isRegister
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Create account
              </button>
            </div>
          )}

          <div className="mb-5">
            <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              {isRegister ? 'Create your account' : 'Welcome back'}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {isRegister
                ? 'Set up your workspace to manage boards and GitHub integrations.'
                : 'Sign in with your email and password to open your boards.'}
            </p>
          </div>

          {displayError && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-3 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 leading-snug">{displayError}</span>
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-4" noValidate>
            {isRegister && (
              <div>
                <label
                  htmlFor="auth-username"
                  className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  Username
                </label>
                <input
                  id="auth-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (localError) setLocalError(null);
                  }}
                  disabled={isSubmitting}
                  placeholder="janedoe"
                  className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-3 focus:ring-primary/15 disabled:opacity-60"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
              >
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (localError) setLocalError(null);
                }}
                disabled={isSubmitting}
                placeholder="you@example.com"
                className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-3 focus:ring-primary/15 disabled:opacity-60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  Password
                </label>
                {isRegister && (
                  <span className="text-[11px] text-muted-foreground">Min. 6 characters</span>
                )}
              </div>
              <div className="relative mt-1.5">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  required
                  minLength={isRegister ? 6 : undefined}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (localError) setLocalError(null);
                  }}
                  disabled={isSubmitting}
                  placeholder="••••••••"
                  className="h-11 w-full rounded-xl border border-input bg-background pl-3.5 pr-11 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-3 focus:ring-primary/15 disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  disabled={isSubmitting}
                  className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" />
                  {isRegister ? 'Creating account…' : 'Signing in…'}
                </>
              ) : (
                <>
                  {isRegister ? 'Create account' : 'Sign in'}
                  <ArrowRight className="size-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 flex items-center justify-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
            <CheckCircle2 className="size-3.5 shrink-0 text-primary" />
            <span>
              {isRegister
                ? 'Your session token is stored securely in your browser.'
                : 'Synced with your KanbanSync backend workspace.'}
            </span>
          </div>
        </section>
      </div>
    </main>
  );
}
