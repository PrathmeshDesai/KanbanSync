import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  CircleDot,
  GitBranch,
  LockKeyhole,
  RefreshCw,
  Star,
  X,
} from 'lucide-react';
import type {
  ConnectBoardRepoPayload,
  IGitHubIssueSummary,
  IList,
  ImportIssuePayload,
  ISanitizedBoardGitHub,
} from '../../types/kanbansync';

export interface GitHubDrawerProps {
  isOpen: boolean;
  boardTitle: string;
  github: ISanitizedBoardGitHub | null | undefined;
  lists: IList[];
  issues: IGitHubIssueSummary[];
  canEdit?: boolean;
  canManageRepo?: boolean;
  isLoadingIssues?: boolean;
  isConnecting?: boolean;
  importingIssueNumber?: number | null;
  errorMessage?: string | null;
  onClose: () => void;
  onConnectRepo: (payload: ConnectBoardRepoPayload) => void | Promise<void>;
  onRefreshIssues?: () => void | Promise<void>;
  onImportIssue: (payload: ImportIssuePayload) => void | Promise<void>;
}

function formatConnectedAt(value: string | Date | null) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(
    date,
  );
}

export function GitHubDrawer({
  isOpen,
  boardTitle,
  github,
  lists,
  issues,
  canEdit = true,
  canManageRepo = true,
  isLoadingIssues = false,
  isConnecting = false,
  importingIssueNumber = null,
  errorMessage,
  onClose,
  onConnectRepo,
  onRefreshIssues,
  onImportIssue,
}: GitHubDrawerProps) {
  const [repoOverride, setRepoOverride] = useState<string | null>(null);
  const [githubToken, setGithubToken] = useState('');
  const [selectedListId, setSelectedListId] = useState(lists[0]?._id ?? '');

  const repoFullName = repoOverride ?? github?.repoFullName ?? '';
  const listId = lists.some((list) => list._id === selectedListId)
    ? selectedListId
    : (lists[0]?._id ?? '');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isConnected = Boolean(github?.repoFullName);
  const isImportingAny = importingIssueNumber !== null;
  const connectedAt = formatConnectedAt(github?.connectedAt ?? null);

  async function handleConnectSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!repoFullName.trim()) return;
    const payload: ConnectBoardRepoPayload = { repoFullName: repoFullName.trim() };
    if (githubToken.trim()) payload.githubToken = githubToken.trim();
    await onConnectRepo(payload);
    setRepoOverride(null);
    setGithubToken('');
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        aria-labelledby="github-drawer-title"
        aria-modal="true"
        role="dialog"
        className="flex h-full w-full max-w-[560px] flex-col overflow-hidden border-l border-border bg-background shadow-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-4 sm:px-8 sm:py-5">
          <div className="flex min-w-0 gap-3 sm:gap-3.5">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-foreground text-background sm:size-11">
              <GitBranch aria-hidden="true" className="size-5" />
            </div>
            <div className="min-w-0">
              <p className="mb-1 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                Board integration
              </p>
              <h1 id="github-drawer-title" className="text-lg font-semibold tracking-tight">
                GitHub issues
              </h1>
              <p className="mt-0.5 truncate text-sm text-muted-foreground">
                Import into <span className="font-medium text-foreground">{boardTitle}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close GitHub drawer"
            className="shrink-0 rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </header>

        <div className="flex-1 overscroll-contain overflow-y-auto px-4 py-5 sm:px-8 sm:py-6">
          {errorMessage && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
            >
              {errorMessage}
            </div>
          )}

          <section
            aria-label="Repository connection"
            className="rounded-xl border border-border bg-card p-4 sm:p-5"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <GitBranch aria-hidden="true" className="size-4" /> Repository
              </div>
              {isConnected && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <Check aria-hidden="true" className="size-3.5" /> Connected
                </span>
              )}
            </div>

            {isConnected ? (
              <div className="mb-4 rounded-lg bg-muted/65 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <a
                      href={github?.repoUrl ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                      className="group inline-flex max-w-full items-center gap-1 truncate text-sm font-semibold hover:underline"
                    >
                      <span className="truncate">{github?.repoFullName}</span>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-muted-foreground"
                      />
                    </a>
                    {github?.description && (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {github.description}
                      </p>
                    )}
                  </div>
                  {github?.isPrivate && (
                    <LockKeyhole
                      aria-label="Private repository"
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
                  {github?.defaultBranch && (
                    <span className="inline-flex items-center gap-1.5">
                      <GitBranch aria-hidden="true" className="size-3.5" />
                      {github.defaultBranch}
                    </span>
                  )}
                  {github?.starsCount !== null && github?.starsCount !== undefined && (
                    <span className="inline-flex items-center gap-1.5">
                      <Star aria-hidden="true" className="size-3.5" />
                      {github.starsCount.toLocaleString()} stars
                    </span>
                  )}
                  {connectedAt && <span>Connected {connectedAt}</span>}
                </div>
                <p className="mt-3 border-t border-border/70 pt-3 text-xs text-muted-foreground">
                  {github?.hasToken
                    ? 'Access token is configured'
                    : 'No access token configured'}
                </p>
              </div>
            ) : (
              <div className="mb-4 flex gap-3 rounded-lg bg-muted/65 p-3.5">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-background text-muted-foreground">
                  <GitBranch aria-hidden="true" className="size-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium">No repository connected</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Connect a GitHub repository to browse and import its issues.
                  </p>
                </div>
              </div>
            )}

            {canManageRepo ? (
              <form onSubmit={(event) => void handleConnectSubmit(event)} className="flex flex-col gap-3">
                <label htmlFor="github-repo" className="text-xs font-medium text-muted-foreground">
                  {isConnected ? 'Update repository' : 'Repository'}
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="github-repo"
                    value={repoFullName}
                    onChange={(event) => setRepoOverride(event.target.value)}
                    placeholder="owner/repository"
                    autoComplete="off"
                    className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none transition placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <button
                    type="submit"
                    disabled={isConnecting || isImportingAny || isLoadingIssues || !repoFullName.trim()}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isConnecting && <RefreshCw aria-hidden="true" className="size-4 animate-spin" />}
                    {isConnecting ? 'Connecting…' : isConnected ? 'Update repo' : 'Connect repo'}
                  </button>
                </div>
                <label htmlFor="github-token" className="text-xs font-medium text-muted-foreground">
                  Personal access token <span className="font-normal">(optional)</span>
                </label>
                <input
                  id="github-token"
                  type="password"
                  value={githubToken}
                  onChange={(event) => setGithubToken(event.target.value)}
                  placeholder={github?.hasToken ? 'Token already configured' : 'ghp_…'}
                  autoComplete="new-password"
                  className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none transition placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring"
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Leave the token blank to keep the current credential.
                </p>
              </form>
            ) : (
              <p className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
                Only board owners can connect or update the GitHub repository.
              </p>
            )}
          </section>

          <section aria-label="Import issues" className="mt-7">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold">Import an issue</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Choose a column, then add an issue to your board.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onRefreshIssues?.()}
                disabled={!onRefreshIssues || isLoadingIssues || isConnecting || isImportingAny}
                aria-label="Refresh issues"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`size-4 ${isLoadingIssues ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
            {canEdit ? (
              <>
                <label
                  htmlFor="target-list"
                  className="mb-2 block text-xs font-medium text-muted-foreground"
                >
                  Target column
                </label>
                <select
                  id="target-list"
                  value={listId}
                  onChange={(event) => setSelectedListId(event.target.value)}
                  disabled={lists.length === 0}
                  className="mb-4 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  {lists.length === 0 ? (
                    <option value="">No columns available</option>
                  ) : (
                    lists.map((list) => (
                      <option key={list._id} value={list._id}>
                        {list.title}
                      </option>
                    ))
                  )}
                </select>
              </>
            ) : (
              <p className="mb-4 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
                View only — board editors and owners can import issues as cards.
              </p>
            )}

            <div className="overflow-hidden rounded-xl border border-border">
              {isLoadingIssues ? (
                <div className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-muted-foreground">
                  <RefreshCw aria-hidden="true" className="size-4 animate-spin" /> Loading issues…
                </div>
              ) : issues.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <CircleDot aria-hidden="true" className="size-5" />
                  </div>
                  <p className="text-sm font-medium">No issues to show</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {isConnected
                      ? 'Refresh to check for new issues.'
                      : 'Connect a repository to get started.'}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {issues.map((issue) => (
                    <li
                      key={issue.number}
                      className="flex items-center gap-2.5 px-3 py-3 sm:gap-3 sm:px-4 sm:py-3.5"
                    >
                      <CircleDot
                        aria-hidden="true"
                        className={`size-4 shrink-0 ${
                          issue.state === 'open'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-violet-600 dark:text-violet-400'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <a
                          href={issue.html_url ?? issue.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block truncate text-sm font-medium hover:underline"
                        >
                          {issue.title}
                        </a>
                        <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                          <span>#{issue.number}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{issue.state}</span>
                        </div>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => void onImportIssue({ issueNumber: issue.number, listId })}
                          disabled={isImportingAny || isConnecting || isLoadingIssues || !listId}
                          className="inline-flex h-8 shrink-0 items-center justify-center rounded-md border border-border px-3 text-xs font-medium transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {importingIssueNumber === issue.number ? 'Importing...' : 'Import'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {issues.length > 0 && (
              <p className="mt-3 text-center text-xs text-muted-foreground">
                {issues.length} {issues.length === 1 ? 'issue' : 'issues'} available
              </p>
            )}
          </section>
        </div>
        <footer className="border-t border-border px-4 py-3.5 text-center text-xs text-muted-foreground sm:px-8">
          GitHub issues stay in sync with your team&apos;s workflow.
        </footer>
      </aside>
    </div>
  );
}
