import { useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleDot,
  GitBranch,
  Plus,
  RefreshCw,
  Star,
  Users,
  X,
} from 'lucide-react';
import type { IBoard } from '../../types/kanbansync';

export interface BoardsViewProps {
  boards: IBoard[];
  isLoading: boolean;
  isCreating: boolean;
  errorMessage: string | null;
  onSelectBoard: (boardId: string) => void;
  onCreateBoard: (title: string) => boolean | void | Promise<boolean | void>;
  onRetry?: () => void;
  onLogout?: () => void;
}

export function BoardsView({
  boards,
  isLoading,
  isCreating,
  errorMessage,
  onSelectBoard,
  onCreateBoard,
  onRetry,
  onLogout,
}: BoardsViewProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [title, setTitle] = useState('');

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || isCreating) return;
    const result = await onCreateBoard(cleanTitle);
    if (result !== false) {
      setTitle('');
      setIsFormOpen(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col overflow-x-hidden bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-8 sm:py-4">
          <a
            className="flex min-w-0 items-center gap-2.5 sm:gap-3"
            href="#boards"
            aria-label="KanbanSync Boards home"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <GitBranch className="size-5" />
            </span>
            <span className="truncate text-base font-semibold tracking-tight">
              KanbanSync{' '}
              <span className="hidden font-normal text-muted-foreground sm:inline">/ Boards</span>
            </span>
          </a>
          <div className="flex shrink-0 items-center gap-2">
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground sm:px-3"
              >
                Logout
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsFormOpen(true)}
              disabled={isCreating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 sm:gap-2 sm:px-4 sm:py-2.5"
            >
              <Plus className="size-4 shrink-0" />
              <span>New Board</span>
            </button>
          </div>
        </div>
      </header>

      <div id="boards" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8 sm:py-14">
        <section className="mb-8 flex flex-col justify-between gap-4 sm:mb-9 sm:flex-row sm:items-end sm:gap-5">
          <div>
            <p className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary sm:mb-3">
              <CircleDot className="size-3.5" /> Your workspace
            </p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl">Boards</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
              Keep projects moving and your GitHub work in sync.
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="font-mono text-lg font-semibold text-foreground">
              {boards.length.toString().padStart(2, '0')}
            </span>{' '}
            {boards.length === 1 ? 'board' : 'boards'}
          </div>
        </section>

        {isFormOpen && (
          <form
            onSubmit={handleCreate}
            className="mb-7 flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-end"
          >
            <label className="min-w-0 flex-1 text-sm font-medium">
              Board name
              <input
                autoFocus
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Product launch"
                maxLength={100}
                disabled={isCreating}
                className="mt-2 w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:opacity-60"
              />
            </label>
            <div className="flex w-full gap-2 sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(false);
                  setTitle('');
                }}
                disabled={isCreating}
                className="inline-flex flex-1 items-center justify-center rounded-lg border border-border px-4 py-2.5 text-sm font-medium hover:bg-muted disabled:opacity-60 sm:flex-initial"
              >
                <X className="mr-1.5 inline size-4" />
                Cancel
              </button>
              <button
                type="submit"
                disabled={!title.trim() || isCreating}
                className="inline-flex flex-1 items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial"
              >
                {isCreating ? 'Creating…' : 'Create board'}
              </button>
            </div>
          </form>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
          >
            <div className="flex min-w-0 items-start gap-3">
              <CircleDot className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0">{errorMessage}</span>
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-destructive/30 bg-background px-3 py-1.5 text-xs font-medium text-destructive transition hover:bg-destructive/10"
              >
                <RefreshCw className="size-3.5" />
                Retry
              </button>
            )}
          </div>
        )}

        {isLoading ? (
          <div
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            aria-label="Loading boards"
            aria-busy="true"
          >
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-48 animate-pulse rounded-xl border border-border bg-card p-5"
              >
                <div className="h-4 w-2/3 rounded bg-muted" />
                <div className="mt-8 h-3 w-1/3 rounded bg-muted" />
                <div className="mt-5 h-9 rounded bg-muted" />
              </div>
            ))}
          </div>
        ) : boards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-14 text-center sm:py-16">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-muted text-primary">
              <GitBranch className="size-6" />
            </span>
            <h2 className="mt-5 text-lg font-semibold">Start with a board</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
              Create a board for your next project, then invite your team and connect a GitHub
              repository.
            </p>
            <button
              type="button"
              onClick={() => setIsFormOpen(true)}
              disabled={isCreating}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              <Plus className="size-4" /> Create your first board
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {boards.map((board) => (
              <button
                type="button"
                key={board._id}
                onClick={() => onSelectBoard(board._id)}
                className="group flex min-h-48 w-full min-w-0 flex-col rounded-xl border border-border bg-card p-5 text-left transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex w-full items-start justify-between gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-muted text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">
                    <GitBranch className="size-5" />
                  </span>
                  <ChevronRight className="mt-2 size-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-foreground" />
                </div>
                <span className="mt-5 block w-full truncate text-lg font-semibold tracking-tight">
                  {board.title}
                </span>
                <span className="mt-2 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Users className="size-4 shrink-0" />
                  {(board.members ?? []).length}{' '}
                  {(board.members ?? []).length === 1 ? 'member' : 'members'}
                </span>
                <span className="mt-auto block w-full min-w-0 pt-5">
                  {board.github?.repoFullName ? (
                    <span className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                      <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                        <GitBranch className="size-4 shrink-0 text-muted-foreground" />
                        <span className="truncate font-medium">{board.github.repoFullName}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        {board.github.starsCount !== null && board.github.starsCount !== undefined && (
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <Star className="size-3.5" />
                            {board.github.starsCount}
                          </span>
                        )}
                        {board.github.hasToken && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary">
                            <Check className="size-3" />
                            Token connected
                          </span>
                        )}
                      </span>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 border-t border-border pt-4 text-xs text-muted-foreground">
                      No repository connected <ArrowUpRight className="size-3.5" />
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-5 text-xs text-muted-foreground sm:px-8">
        <span>KanbanSync</span>
        <span>Projects, in sync.</span>
      </footer>
    </main>
  );
}
