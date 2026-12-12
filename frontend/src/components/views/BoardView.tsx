import { useState, type DragEvent, type FormEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  Check,
  CircleDot,
  Eye,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  LoaderCircle,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import type { EffectiveBoardRole, IBoard, ICard, IList } from '../../types/kanbansync';

export interface BoardViewProps {
  board: IBoard | null;
  lists: IList[];
  cards: ICard[];
  userRole?: EffectiveBoardRole;
  isLoading: boolean;
  errorMessage: string | null;
  isSocketConnected?: boolean;
  onBackToBoards: () => void;
  onOpenGitHub: () => void;
  onOpenMembers?: () => void;
  onCreateList: (title: string) => boolean | void | Promise<boolean | void>;
  onRenameList?: (listId: string, title: string) => boolean | void | Promise<boolean | void>;
  onDeleteList?: (listId: string) => void | Promise<void>;
  onCreateCard: (listId: string, title: string) => boolean | void | Promise<boolean | void>;
  onSelectCard: (card: ICard) => void;
  onMoveCard?: (cardId: string, targetListId: string, targetPosition: number) => void | Promise<void>;
  onRetry?: () => void;
}

interface AddFormProps {
  label: string;
  placeholder: string;
  initialValue?: string;
  submitLabel?: string;
  onSubmit: (value: string) => boolean | void | Promise<boolean | void>;
  onCancel: () => void;
}

function AddForm({
  label,
  placeholder,
  initialValue = '',
  submitLabel = 'Add',
  onSubmit,
  onCancel,
}: AddFormProps) {
  const [value, setValue] = useState(initialValue);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = value.trim();
    if (!title || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const result = await onSubmit(title);
      if (result !== false) {
        setValue('');
        onCancel();
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputId = `add-${label.toLowerCase().replaceAll(' ', '-')}`;

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3 shadow-sm"
    >
      <label className="sr-only" htmlFor={inputId}>
        {label}
      </label>
      <input
        autoFocus
        id={inputId}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
      />
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={!value.trim() || isSubmitting}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {isSubmitting ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : (
            <Check className="size-3.5" />
          )}
          {submitLabel}
        </button>
        <button
          type="button"
          aria-label="Cancel"
          onClick={onCancel}
          className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
    </form>
  );
}

type StatusTone = 'neutral' | 'good' | 'warn' | 'bad';

function StatusPill({ children, tone = 'neutral' }: { children: ReactNode; tone?: StatusTone }) {
  const tones: Record<StatusTone, string> = {
    neutral: 'border-border bg-muted text-muted-foreground',
    good: 'border-primary/20 bg-primary/10 text-primary',
    warn: 'border-border bg-secondary text-secondary-foreground',
    bad: 'border-destructive/20 bg-destructive/10 text-destructive',
  };

  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-4 ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

function githubTone(state: string | null): StatusTone {
  if (state === 'merged' || state === 'closed' || state === 'success') return 'good';
  if (state === 'failure' || state === 'action_required') return 'bad';
  if (state === 'open' || state === 'in_progress') return 'warn';
  return 'neutral';
}

export function BoardView({
  board,
  lists,
  cards,
  userRole = 'owner',
  isLoading,
  errorMessage,
  isSocketConnected,
  onBackToBoards,
  onOpenGitHub,
  onOpenMembers,
  onCreateList,
  onRenameList,
  onDeleteList,
  onCreateCard,
  onSelectCard,
  onMoveCard,
  onRetry,
}: BoardViewProps) {
  const [addingList, setAddingList] = useState(false);
  const [addingCardTo, setAddingCardTo] = useState<string | null>(null);
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [dragOverListId, setDragOverListId] = useState<string | null>(null);

  const canEdit = userRole === 'owner' || userRole === 'editor';
  const sortedLists = [...lists].sort((a, b) => a.position - b.position);

  function handleCardDragStart(event: DragEvent<HTMLButtonElement>, cardId: string) {
    if (!canEdit || !onMoveCard) return;
    setDraggedCardId(cardId);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', cardId);
  }

  function handleCardDragEnd() {
    setDraggedCardId(null);
    setDragOverListId(null);
  }

  function handleListDragOver(event: DragEvent<HTMLElement>, listId: string) {
    if (!canEdit || !onMoveCard) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dragOverListId !== listId) {
      setDragOverListId(listId);
    }
  }

  function handleListDrop(event: DragEvent<HTMLElement>, targetListId: string) {
    if (!canEdit || !onMoveCard) return;
    event.preventDefault();
    const cardId = draggedCardId || event.dataTransfer.getData('text/plain');
    setDraggedCardId(null);
    setDragOverListId(null);
    if (!cardId) return;

    const movingCard = cards.find((c) => c._id === cardId);
    if (!movingCard || movingCard.listId === targetListId) return;

    const targetCards = cards
      .filter((c) => c.listId === targetListId && c._id !== cardId)
      .sort((a, b) => a.position - b.position);
    const lastCard = targetCards[targetCards.length - 1];
    const targetPosition = lastCard ? lastCard.position + 100 : 100;

    void onMoveCard(cardId, targetListId, targetPosition);
  }

  return (
    <main className="flex min-h-dvh flex-col overflow-x-hidden bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex min-h-16 w-full max-w-[1600px] items-center gap-2 px-3 py-2 sm:gap-3 sm:px-6">
          <button
            type="button"
            onClick={onBackToBoards}
            aria-label="Back to boards"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="max-w-full truncate text-base font-semibold tracking-tight sm:text-lg">
                {board?.title ?? 'Kanban board'}
              </h1>
              {board?.github?.repoFullName ? (
                <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-card px-2 py-0.5 font-mono text-xs text-muted-foreground sm:py-1">
                  <GitBranch className="size-3.5 shrink-0" />
                  <span className="truncate">{board.github.repoFullName}</span>
                </span>
              ) : (
                <span className="hidden text-xs text-muted-foreground sm:inline">
                  GitHub not connected
                </span>
              )}
              {userRole === 'viewer' && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
                  <Eye className="size-3" />
                  View only
                </span>
              )}
              {isSocketConnected && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
                  <span className="size-1.5 rounded-full bg-primary" />
                  Live
                </span>
              )}
            </div>
          </div>
          {onOpenMembers && (
            <button
              type="button"
              onClick={onOpenMembers}
              aria-label="Members and access"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-sm font-medium transition-colors hover:bg-muted sm:gap-2 sm:px-3"
            >
              <Users className="size-4 shrink-0" />
              <span className="hidden sm:inline">Members</span>
              {board && (
                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                  {(board.members ?? []).length}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenGitHub}
            aria-label="GitHub integration"
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-2.5 text-sm font-medium transition-colors hover:bg-muted sm:px-3"
          >
            <GitBranch className="size-4 shrink-0" />
            <span className="hidden sm:inline">GitHub</span>
          </button>
          {canEdit && (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setAddingList((current) => !current)}
                aria-label="Add List"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 sm:px-3"
              >
                <Plus className="size-4 shrink-0" />
                <span className="hidden sm:inline">Add List</span>
              </button>
              {addingList && (
                <div className="absolute right-0 top-12 z-20 w-[min(calc(100vw-1.5rem),18rem)]">
                  <AddForm
                    label="List title"
                    placeholder="e.g. In review"
                    onSubmit={onCreateList}
                    onCancel={() => setAddingList(false)}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <section
        className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col px-3 py-4 sm:px-6 sm:py-6"
        aria-label="Kanban board"
      >
        {errorMessage !== null && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive sm:mb-5"
          >
            <div className="flex min-w-0 items-center gap-2">
              <ShieldAlert className="size-4 shrink-0" />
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
            className="flex min-h-64 flex-col items-center justify-center gap-3 text-muted-foreground"
            role="status"
          >
            <LoaderCircle className="size-6 animate-spin text-primary" />
            <span className="text-sm">Loading your board…</span>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 snap-x snap-mandatory items-start gap-4 overflow-x-auto pb-5 sm:snap-none">
            {sortedLists.map((list) => {
              const listCards = cards
                .filter((card) => card.listId === list._id)
                .sort((a, b) => a.position - b.position);
              const isDropTarget = dragOverListId === list._id;

              return (
                <section
                  key={list._id}
                  onDragOver={(event) => handleListDragOver(event, list._id)}
                  onDragLeave={() => {
                    if (dragOverListId === list._id) setDragOverListId(null);
                  }}
                  onDrop={(event) => handleListDrop(event, list._id)}
                  className={`flex max-h-[calc(100dvh-9.5rem)] w-[min(85vw,320px)] shrink-0 snap-start flex-col rounded-2xl border bg-muted/50 p-3 transition-colors sm:w-[300px] lg:w-[310px] ${
                    isDropTarget ? 'border-primary/60 ring-2 ring-primary/15' : 'border-border'
                  }`}
                  aria-label={`${list.title}, ${listCards.length} cards`}
                >
                  {editingListId === list._id && canEdit && onRenameList ? (
                    <div className="mb-3">
                      <AddForm
                        label={`Rename ${list.title}`}
                        placeholder="List title"
                        initialValue={list.title}
                        submitLabel="Save"
                        onSubmit={(title) => onRenameList(list._id, title)}
                        onCancel={() => setEditingListId(null)}
                      />
                    </div>
                  ) : (
                    <div className="mb-3 flex items-center justify-between gap-2 px-1 py-1">
                      <h2 className="min-w-0 truncate text-sm font-semibold">{list.title}</h2>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="inline-flex min-w-6 items-center justify-center rounded-md bg-background px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                          {listCards.length}
                          {typeof list.wipLimit === 'number' && list.wipLimit > 0
                            ? `/${list.wipLimit}`
                            : ''}
                        </span>
                        {canEdit && onRenameList && (
                          <button
                            type="button"
                            onClick={() => setEditingListId(list._id)}
                            aria-label={`Rename list ${list.title}`}
                            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition hover:bg-background hover:text-foreground"
                          >
                            <Pencil className="size-3" />
                          </button>
                        )}
                        {canEdit && onDeleteList && (
                          <button
                            type="button"
                            onClick={() => void onDeleteList(list._id)}
                            aria-label={`Delete list ${list.title}`}
                            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5">
                    {listCards.map((card) => {
                      const issue = card.github?.issue;
                      const pullRequest = card.github?.pullRequest;
                      const commits = card.github?.commits ?? [];
                      const workflow = card.github?.workflow;

                      return (
                        <button
                          type="button"
                          key={card._id}
                          draggable={canEdit && Boolean(onMoveCard)}
                          onDragStart={(event) => handleCardDragStart(event, card._id)}
                          onDragEnd={handleCardDragEnd}
                          onClick={() => onSelectCard(card)}
                          className={`group w-full rounded-xl border border-border bg-card p-3.5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            draggedCardId === card._id ? 'opacity-50' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="min-w-0 break-words text-sm font-medium leading-5">
                              {card.title}
                            </span>
                            {card.isBlocked && (
                              <StatusPill tone="bad">
                                <ShieldAlert className="size-3 shrink-0" />
                                Blocked
                              </StatusPill>
                            )}
                          </div>
                          {card.description && (
                            <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground">
                              {card.description}
                            </p>
                          )}
                          {(issue?.number !== null && issue?.number !== undefined) ||
                          (pullRequest?.number !== null && pullRequest?.number !== undefined) ||
                          commits.length > 0 ||
                          workflow?.conclusion ? (
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {issue && issue.number !== null && (
                                <StatusPill tone={githubTone(issue.state)}>
                                  <CircleDot className="size-3 shrink-0" />#{issue.number}
                                  {issue.state && (
                                    <span className="capitalize">· {issue.state}</span>
                                  )}
                                </StatusPill>
                              )}
                              {pullRequest && pullRequest.number !== null && (
                                <StatusPill tone={githubTone(pullRequest.state)}>
                                  <GitMerge className="size-3 shrink-0" />
                                  PR #{pullRequest.number}
                                  {pullRequest.reviewStatus && (
                                    <span>· {pullRequest.reviewStatus}</span>
                                  )}
                                </StatusPill>
                              )}
                              {commits.length > 0 && (
                                <StatusPill>
                                  <GitCommitHorizontal className="size-3 shrink-0" />
                                  {commits.length} {commits.length === 1 ? 'commit' : 'commits'}
                                </StatusPill>
                              )}
                              {workflow?.conclusion && (
                                <StatusPill tone={githubTone(workflow.conclusion)}>
                                  <Workflow className="size-3 shrink-0" />
                                  {workflow.conclusion.replaceAll('_', ' ')}
                                </StatusPill>
                              )}
                            </div>
                          ) : null}
                          {card.githubBranch && (
                            <div className="mt-3 flex items-center gap-1.5 truncate border-t border-border pt-2.5 font-mono text-[11px] text-muted-foreground">
                              <GitBranch className="size-3 shrink-0" />
                              <span className="truncate">{card.githubBranch}</span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                    {canEdit &&
                      (addingCardTo === list._id ? (
                        <AddForm
                          label="Card title"
                          placeholder="Write a task title…"
                          onSubmit={(title) => onCreateCard(list._id, title)}
                          onCancel={() => setAddingCardTo(null)}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAddingCardTo(list._id)}
                          className="flex w-full shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                        >
                          <Plus className="size-4" />
                          Add card
                        </button>
                      ))}
                  </div>
                </section>
              );
            })}
            {sortedLists.length === 0 && (
              <div className="flex min-h-64 w-full flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted/30 px-6 text-center">
                <div className="mb-3 flex size-11 items-center justify-center rounded-xl bg-background text-muted-foreground">
                  <Radio className="size-5" />
                </div>
                <p className="text-sm font-semibold">
                  {canEdit ? 'Your board is ready' : 'No columns yet'}
                </p>
                <p className="mt-1 max-w-xs text-sm leading-6 text-muted-foreground">
                  {canEdit
                    ? 'Create a list to start organizing your work.'
                    : 'Board editors or owners can add columns and cards here.'}
                </p>
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
