import { useEffect, useState, type ComponentType, type FormEvent, type ReactNode } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CircleDot,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  LoaderCircle,
  LockKeyhole,
  Play,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ICard, IList, UpdateCardPayload } from '../../types/kanbansync';

export interface CardDetailModalProps {
  card: ICard | null;
  lists: IList[];
  isOpen: boolean;
  canEdit?: boolean;
  isSaving?: boolean;
  isDeleting?: boolean;
  isSyncingGitHub?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSaveCard: (cardId: string, payload: UpdateCardPayload) => void | Promise<void>;
  onDeleteCard?: (cardId: string) => void | Promise<void>;
  onSyncPullRequest?: (cardId: string, prNumber: number) => void | Promise<void>;
  onSyncCommits?: (cardId: string, branchOrRef?: string) => void | Promise<void>;
  onSyncWorkflow?: (cardId: string, branch?: string) => void | Promise<void>;
}

const formatDate = (value: string | Date | null | undefined) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
};

const StatePill = ({ state }: { state: string | null }) => {
  if (!state) return <span className="text-xs text-muted-foreground">Not synced</span>;
  const isGood = state === 'merged' || state === 'success' || state === 'closed';
  const isBad = state === 'failure' || state === 'action_required';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium ${
        isGood
          ? 'bg-emerald-50 text-emerald-700'
          : isBad
            ? 'bg-rose-50 text-rose-700'
            : 'bg-secondary text-secondary-foreground'
      }`}
    >
      <span
        className={`size-1.5 rounded-full ${
          isGood ? 'bg-emerald-600' : isBad ? 'bg-rose-600' : 'bg-muted-foreground'
        }`}
      />
      {state.replaceAll('_', ' ')}
    </span>
  );
};

function SectionHeading({
  icon: Icon,
  children,
  trailing,
}: {
  icon: ComponentType<{ className?: string }>;
  children: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        {children}
      </h3>
      {trailing}
    </div>
  );
}

export function CardDetailModal(props: CardDetailModalProps) {
  const { isOpen, card, onClose } = props;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !card) return null;

  return <CardDetailModalBody key={card._id} {...props} card={card} />;
}

function CardDetailModalBody({
  card,
  lists,
  canEdit = true,
  isSaving = false,
  isDeleting = false,
  isSyncingGitHub = false,
  errorMessage = null,
  onClose,
  onSaveCard,
  onDeleteCard,
  onSyncPullRequest,
  onSyncCommits,
  onSyncWorkflow,
}: Omit<CardDetailModalProps, 'card' | 'isOpen'> & { card: ICard }) {
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description ?? '');
  const [listId, setListId] = useState(card.listId);
  const [isBlocked, setIsBlocked] = useState(card.isBlocked);
  const [prNumber, setPrNumber] = useState(card.github?.pullRequest?.number?.toString() ?? '');
  const [branchOrRef, setBranchOrRef] = useState(card.githubBranch ?? '');
  const [workflowBranch, setWorkflowBranch] = useState('');

  const issue = card.github?.issue;
  const pullRequest = card.github?.pullRequest;
  const commits = card.github?.commits ?? [];
  const workflow = card.github?.workflow;

  const actionBusy = isSaving || isDeleting || isSyncingGitHub;
  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEdit || !title.trim() || actionBusy) return;
    void onSaveCard(card._id, { title: title.trim(), description, listId, isBlocked });
  };
  const inputClass =
    'w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground shadow-sm outline-none transition placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring';
  const secondaryButton =
    'inline-flex min-h-9 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition hover:bg-secondary disabled:pointer-events-none disabled:opacity-50';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[3px] sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="card-detail-title"
        className="flex max-h-[94dvh] w-full min-w-0 max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-border bg-background shadow-2xl sm:max-h-[88dvh] sm:rounded-2xl"
      >
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-7 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5 text-xs text-muted-foreground sm:gap-3">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-secondary text-foreground sm:size-9">
              <GitBranch className="size-4" aria-hidden="true" />
            </div>
            <span className="truncate font-medium">
              {card.github?.repoFullName ?? card.githubRepo ?? 'KanbanSync'}
            </span>
            <span className="hidden sm:inline" aria-hidden="true">
              /
            </span>
            <span className="hidden shrink-0 sm:inline">Card details</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close card details"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 overscroll-contain overflow-x-hidden overflow-y-auto lg:grid-cols-[minmax(0,1fr)_360px]">
          <form onSubmit={handleSave} className="flex min-w-0 flex-col gap-5 p-4 sm:gap-6 sm:p-7">
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                <span className="rounded bg-secondary px-2 py-1">
                  {lists.find((list) => list._id === card.listId)?.title ?? 'Task'}
                </span>
                <span>·</span>
                <span>#{card.githubNumber ?? pullRequest?.number ?? '—'}</span>
                {!canEdit && (
                  <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    View only
                  </span>
                )}
              </div>
              <label htmlFor="card-detail-title" className="sr-only">
                Card title
              </label>
              <input
                id="card-detail-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                readOnly={!canEdit}
                className="w-full border-0 bg-transparent p-0 text-xl font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground focus:ring-0 sm:text-3xl"
                placeholder="Card title"
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label
                className="flex flex-col gap-2 text-xs font-semibold text-muted-foreground"
                htmlFor="card-column"
              >
                Column
                <select
                  id="card-column"
                  className={`${inputClass} disabled:opacity-60`}
                  value={listId}
                  disabled={!canEdit}
                  onChange={(event) => setListId(event.target.value)}
                >
                  {lists.map((list) => (
                    <option key={list._id} value={list._id}>
                      {list.title}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-col gap-2 text-xs font-semibold text-muted-foreground">
                Status
                <button
                  type="button"
                  role="switch"
                  aria-checked={isBlocked}
                  disabled={!canEdit}
                  onClick={() => setIsBlocked((value) => !value)}
                  className={`flex min-h-[42px] items-center gap-2 rounded-lg border px-3 text-left text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    isBlocked
                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                      : 'border-input bg-background text-foreground hover:bg-secondary'
                  }`}
                >
                  <span
                    className={`flex size-5 shrink-0 items-center justify-center rounded-full ${
                      isBlocked
                        ? 'bg-amber-600 text-white'
                        : 'border border-border bg-background'
                    }`}
                  >
                    {isBlocked ? (
                      <LockKeyhole className="size-3" />
                    ) : (
                      <Check className="size-3 opacity-0" />
                    )}
                  </span>
                  {isBlocked ? 'Blocked' : 'Not blocked'}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="card-description" className="text-sm font-semibold text-foreground">
                Description
              </label>
              <textarea
                id="card-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                readOnly={!canEdit}
                rows={5}
                placeholder="Add context, acceptance criteria, or notes…"
                className={`${inputClass} min-h-32 resize-y leading-relaxed`}
              />
            </div>

            {(issue?.title ||
              (issue?.number !== null && issue?.number !== undefined) ||
              pullRequest?.title ||
              (pullRequest?.number !== null && pullRequest?.number !== undefined)) && (
              <div className="rounded-xl border border-border bg-card p-4">
                <SectionHeading icon={GitBranch}>Linked work</SectionHeading>
                <div className="flex flex-col gap-3">
                  {(issue?.title || (issue?.number !== null && issue?.number !== undefined)) && (
                    <LinkedItem
                      icon={CircleDot}
                      label={`Issue #${issue?.number ?? '—'}`}
                      title={issue?.title ?? null}
                      state={issue?.state ?? null}
                      href={issue?.url ?? null}
                    />
                  )}
                  {(pullRequest?.title ||
                    (pullRequest?.number !== null && pullRequest?.number !== undefined)) && (
                    <LinkedItem
                      icon={GitMerge}
                      label={`Pull request #${pullRequest?.number ?? '—'}`}
                      title={pullRequest?.title ?? null}
                      state={pullRequest?.state ?? null}
                      detail={pullRequest?.reviewStatus ?? null}
                      href={pullRequest?.url ?? null}
                    />
                  )}
                </div>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span className="min-w-0">{errorMessage}</span>
              </div>
            )}

            <footer className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <div>
                {canEdit && onDeleteCard && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void onDeleteCard(card._id)}
                    className="inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-destructive transition hover:bg-destructive/10 disabled:pointer-events-none disabled:opacity-50"
                  >
                    {isDeleting ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <X className="size-4" />
                    )}
                    Delete card
                  </button>
                )}
              </div>
              <div className="flex w-full justify-end gap-2 min-[420px]:w-auto">
                <button type="button" onClick={onClose} className={secondaryButton}>
                  {canEdit ? 'Cancel' : 'Close'}
                </button>
                {canEdit && (
                  <button
                    type="submit"
                    disabled={actionBusy || !title.trim()}
                    className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90 disabled:pointer-events-none disabled:opacity-50"
                  >
                    {isSaving ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <Check className="size-4" />
                    )}
                    {isSaving ? 'Saving…' : 'Save changes'}
                  </button>
                )}
              </div>
            </footer>
          </form>

          <aside className="flex min-w-0 flex-col gap-6 border-t border-border bg-muted/25 p-4 sm:p-7 lg:border-l lg:border-t-0">
            <div>
              <SectionHeading
                icon={GitBranch}
                trailing={
                  card.githubBranch && (
                    <span className="max-w-[140px] truncate rounded-md bg-secondary px-2 py-1 font-mono text-[11px] text-muted-foreground">
                      {card.githubBranch}
                    </span>
                  )
                }
              >
                Repository activity
              </SectionHeading>
              <div className="flex flex-col gap-3">
                <div className="rounded-xl border border-border bg-background p-4">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">Latest workflow</p>
                      <p className="mt-1 truncate text-sm font-semibold text-foreground">
                        {workflow?.workflowName ?? 'No workflow run'}
                      </p>
                    </div>
                    <Play className="mt-1 size-4 shrink-0 text-muted-foreground" />
                  </div>
                  <StatePill state={workflow?.conclusion ?? workflow?.status ?? null} />
                  {workflow?.updatedAt && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Updated {formatDate(workflow.updatedAt)}
                    </p>
                  )}
                  {workflow?.runUrl && (
                    <a
                      href={workflow.runUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
                    >
                      View run <ArrowUpRight className="size-3" />
                    </a>
                  )}
                </div>

                <div className="rounded-xl border border-border bg-background p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-xs font-medium text-muted-foreground">Recent commits</p>
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
                      {commits.length}
                    </span>
                  </div>
                  {commits.length ? (
                    <ul className="flex flex-col gap-3">
                      {commits.slice(0, 4).map((commit) => (
                        <li key={commit.sha} className="flex gap-2.5">
                          <GitCommitHorizontal className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0">
                            <p className="line-clamp-2 text-xs font-medium leading-relaxed text-foreground">
                              {commit.message}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                              <span>{commit.author ?? 'Unknown author'}</span>
                              <code>{commit.sha.slice(0, 7)}</code>
                              {formatDate(commit.committedAt) && (
                                <span>{formatDate(commit.committedAt)}</span>
                              )}
                            </div>
                            {commit.url && (
                              <a
                                aria-label={`View commit ${commit.sha.slice(0, 7)}`}
                                href={commit.url}
                                target="_blank"
                                rel="noreferrer"
                                className="sr-only"
                              >
                                View commit
                              </a>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Commits will appear here after syncing.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {canEdit && (onSyncPullRequest || onSyncCommits || onSyncWorkflow) && (
              <div className="border-t border-border pt-5">
                <SectionHeading icon={RefreshCw}>Sync from GitHub</SectionHeading>
                <div className="flex flex-col gap-3">
                  {onSyncPullRequest && (
                    <div className="flex flex-col gap-2 min-[400px]:flex-row">
                      <label className="sr-only" htmlFor="sync-pr-number">
                        Pull request number
                      </label>
                      <input
                        id="sync-pr-number"
                        inputMode="numeric"
                        value={prNumber}
                        onChange={(event) => setPrNumber(event.target.value)}
                        placeholder="PR number"
                        className={`${inputClass} min-w-0 flex-1`}
                      />
                      <button
                        type="button"
                        disabled={actionBusy || !/^\d+$/.test(prNumber)}
                        onClick={() => void onSyncPullRequest(card._id, Number(prNumber))}
                        className={secondaryButton}
                      >
                        {isSyncingGitHub ? (
                          <LoaderCircle className="size-4 animate-spin" />
                        ) : (
                          <RefreshCw className="size-4" />
                        )}
                        Sync PR
                      </button>
                    </div>
                  )}
                  {onSyncCommits && (
                    <div className="flex flex-col gap-2 min-[400px]:flex-row">
                      <label className="sr-only" htmlFor="sync-branch">
                        Branch or ref
                      </label>
                      <input
                        id="sync-branch"
                        value={branchOrRef}
                        onChange={(event) => setBranchOrRef(event.target.value)}
                        placeholder="Branch or ref (optional)"
                        className={`${inputClass} min-w-0 flex-1`}
                      />
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          void onSyncCommits(card._id, branchOrRef.trim() || undefined)
                        }
                        className={secondaryButton}
                      >
                        {isSyncingGitHub ? (
                          <LoaderCircle className="size-4 animate-spin" />
                        ) : (
                          <RefreshCw className="size-4" />
                        )}
                        Sync commits
                      </button>
                    </div>
                  )}
                  {onSyncWorkflow && (
                    <div className="flex flex-col gap-2 min-[400px]:flex-row">
                      <label className="sr-only" htmlFor="sync-workflow">
                        Workflow branch
                      </label>
                      <input
                        id="sync-workflow"
                        value={workflowBranch}
                        onChange={(event) => setWorkflowBranch(event.target.value)}
                        placeholder="Branch name (optional)"
                        className={`${inputClass} min-w-0 flex-1`}
                      />
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          void onSyncWorkflow(card._id, workflowBranch.trim() || undefined)
                        }
                        className={secondaryButton}
                      >
                        {isSyncingGitHub ? (
                          <LoaderCircle className="size-4 animate-spin" />
                        ) : (
                          <RefreshCw className="size-4" />
                        )}
                        Sync run
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="mt-auto flex items-start gap-2 rounded-lg bg-secondary/70 p-3 text-xs leading-relaxed text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" />
              Changes are saved to this card. GitHub status is read from the linked repository.
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}

function LinkedItem({
  icon: Icon,
  label,
  title,
  state,
  detail,
  href,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  title: string | null;
  state: string | null;
  detail?: string | null;
  href: string | null;
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg bg-muted/50 p-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-foreground">{label}</span>
          <StatePill state={state} />
        </div>
        <p className="mt-1 truncate text-sm text-muted-foreground">
          {title ?? 'Untitled linked item'}
        </p>
        {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
      </div>
      {href && (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${label} on GitHub`}
          className="shrink-0 rounded p-1 text-muted-foreground hover:text-foreground"
        >
          <ArrowUpRight className="size-4" />
        </a>
      )}
    </div>
  );
}
