import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  LoaderCircle,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AddBoardMemberPayload,
  EffectiveBoardRole,
  IBoard,
} from '../../types/kanbansync';

export interface BoardMembersModalProps {
  isOpen: boolean;
  board: IBoard | null;
  currentUserId: string | null;
  userRole: EffectiveBoardRole;
  isMutating?: boolean;
  isDeletingBoard?: boolean;
  errorMessage?: string | null;
  successMessage?: string | null;
  onClose: () => void;
  onAddMember: (payload: AddBoardMemberPayload) => boolean | void | Promise<boolean | void>;
  onUpdateMemberRole: (memberUserId: string, role: EffectiveBoardRole) => void | Promise<void>;
  onRemoveMember: (memberUserId: string) => void | Promise<void>;
  onUpdateBoardTitle?: (title: string) => boolean | void | Promise<boolean | void>;
  onDeleteBoard?: () => void | Promise<void>;
}

const ROLE_LABELS: Record<EffectiveBoardRole, string> = {
  owner: 'Owner',
  editor: 'Editor',
  viewer: 'Viewer',
};

function normalizeDisplayRole(role: string): EffectiveBoardRole {
  if (role === 'owner' || role === 'editor' || role === 'viewer') return role;
  return 'viewer';
}

export function BoardMembersModal(props: BoardMembersModalProps) {
  const { isOpen, board, onClose } = props;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !board) return null;

  return <BoardMembersModalBody key={board._id} {...props} board={board} />;
}

function BoardMembersModalBody({
  board,
  currentUserId,
  userRole,
  isMutating = false,
  isDeletingBoard = false,
  errorMessage = null,
  successMessage = null,
  onClose,
  onAddMember,
  onUpdateMemberRole,
  onRemoveMember,
  onUpdateBoardTitle,
  onDeleteBoard,
}: Omit<BoardMembersModalProps, 'board' | 'isOpen'> & { board: IBoard }) {
  const [identifier, setIdentifier] = useState('');
  const [inviteRole, setInviteRole] = useState<EffectiveBoardRole>('editor');
  const [boardTitle, setBoardTitle] = useState(board.title);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isOwner = userRole === 'owner';
  const busy = isMutating || isDeletingBoard;
  const members = board.members ?? [];

  async function handleInviteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier || busy) return;
    const ok = await onAddMember({ identifier: cleanIdentifier, role: inviteRole });
    if (ok !== false) {
      setIdentifier('');
      setInviteRole('editor');
    }
  }

  async function handleRenameSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = boardTitle.trim();
    if (!cleanTitle || !onUpdateBoardTitle || busy) return;
    await onUpdateBoardTitle(cleanTitle);
  }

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
        aria-labelledby="board-members-title"
        className="flex max-h-[92dvh] w-full min-w-0 max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border bg-background shadow-2xl sm:max-h-[88dvh] sm:rounded-2xl"
      >
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Users className="size-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="board-members-title" className="truncate text-base font-semibold tracking-tight">
                Members &amp; access
              </h2>
              <p className="truncate text-xs text-muted-foreground">{board.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close members dialog"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="flex flex-1 flex-col gap-5 overscroll-contain overflow-y-auto px-4 py-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Shield className="size-3.5 text-primary" />
              Your role on this board
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 font-semibold text-primary">
              {userRole === 'owner' && <Crown className="size-3" />}
              {ROLE_LABELS[userRole]}
            </span>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0">{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
            >
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0">{successMessage}</span>
            </div>
          )}

          {isOwner ? (
            <form
              onSubmit={handleInviteSubmit}
              className="rounded-xl border border-border bg-card p-3.5 sm:p-4"
            >
              <label
                htmlFor="member-identifier"
                className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground"
              >
                <UserPlus className="size-3.5 text-primary" />
                Invite member
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="member-identifier"
                  value={identifier}
                  onChange={(event) => setIdentifier(event.target.value)}
                  placeholder="Email or username"
                  disabled={busy}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
                <div className="flex gap-2">
                  <label htmlFor="member-invite-role" className="sr-only">
                    Member role
                  </label>
                  <select
                    id="member-invite-role"
                    value={inviteRole}
                    onChange={(event) => setInviteRole(event.target.value as EffectiveBoardRole)}
                    disabled={busy}
                    className="h-10 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  >
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                    <option value="owner">Owner</option>
                  </select>
                  <button
                    type="submit"
                    disabled={!identifier.trim() || busy}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isMutating && <LoaderCircle className="size-3.5 animate-spin" />}
                    Invite
                  </button>
                </div>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                Editors can create and update lists &amp; cards. Viewers have read-only access.
              </p>
            </form>
          ) : (
            <p className="rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
              Only board owners can invite members, change roles, or delete this board.
            </p>
          )}

          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Board members ({members.length})
              </h3>
            </div>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {members.map((member) => {
                const displayRole = normalizeDisplayRole(member.role);
                const isPrimaryOwner = member.userId === board.ownerId;
                const isSelf = Boolean(currentUserId && member.userId === currentUserId);
                const username = member.user?.username ?? `User ${member.userId.slice(-6)}`;
                const email = member.user?.email ?? member.userId;
                const initial = username.charAt(0).toUpperCase() || 'U';

                return (
                  <li
                    key={member.userId}
                    className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground">
                        {initial}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-foreground">
                            {username}
                          </span>
                          {isSelf && (
                            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                              You
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">{email}</p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {isOwner && !isPrimaryOwner ? (
                        <>
                          <label htmlFor={`role-${member.userId}`} className="sr-only">
                            Role for {username}
                          </label>
                          <select
                            id={`role-${member.userId}`}
                            value={displayRole}
                            disabled={busy}
                            onChange={(event) =>
                              void onUpdateMemberRole(
                                member.userId,
                                event.target.value as EffectiveBoardRole
                              )
                            }
                            className="h-8 rounded-lg border border-input bg-background px-2 text-xs font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                          >
                            <option value="owner">Owner</option>
                            <option value="editor">Editor</option>
                            <option value="viewer">Viewer</option>
                          </select>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onRemoveMember(member.userId)}
                            aria-label={`Remove ${username}`}
                            title={`Remove ${username}`}
                            className="inline-flex size-8 items-center justify-center rounded-lg border border-border text-muted-foreground transition hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-1 text-xs font-medium text-foreground">
                          {isPrimaryOwner && <Crown className="size-3 text-primary" />}
                          {ROLE_LABELS[displayRole]}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {isOwner && (onUpdateBoardTitle || onDeleteBoard) && (
            <div className="border-t border-border pt-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Board settings
              </h3>
              {onUpdateBoardTitle && (
                <form onSubmit={handleRenameSubmit} className="mb-3 flex flex-col gap-2 sm:flex-row">
                  <label htmlFor="board-rename-input" className="sr-only">
                    Board title
                  </label>
                  <input
                    id="board-rename-input"
                    value={boardTitle}
                    onChange={(event) => setBoardTitle(event.target.value)}
                    disabled={busy}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={busy || !boardTitle.trim() || boardTitle.trim() === board.title}
                    className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
                  >
                    Rename board
                  </button>
                </form>
              )}

              {onDeleteBoard && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/20 bg-destructive/5 px-3.5 py-3">
                  <span className="text-xs text-destructive">
                    Permanently delete this board
                  </span>
                  {confirmDelete ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDelete(false)}
                        className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onDeleteBoard()}
                        className="inline-flex items-center gap-1 rounded-lg bg-destructive px-2.5 py-1 text-xs font-semibold text-destructive-foreground hover:opacity-90 disabled:opacity-50"
                      >
                        {isDeletingBoard && <LoaderCircle className="size-3 animate-spin" />}
                        Confirm delete
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-background px-2.5 py-1 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" />
                      Delete board
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
