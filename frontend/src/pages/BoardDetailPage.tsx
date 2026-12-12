import { useCallback, useEffect, useState } from 'react';
import { boardsApi } from '../api/boards.api';
import { getApiErrorMessage, getUserIdFromToken } from '../api/client';
import { BoardMembersModal } from '../components/views/BoardMembersModal';
import { BoardView } from '../components/views/BoardView';
import { CardDetailModal } from '../components/views/CardDetailModal';
import { GitHubDrawer } from '../components/views/GitHubDrawer';
import { useBoardSocket } from '../hooks/useBoardSocket';
import type {
  AddBoardMemberPayload,
  ConnectBoardRepoPayload,
  EffectiveBoardRole,
  IBoard,
  ICard,
  IGitHubIssueSummary,
  IList,
  ImportIssuePayload,
  UpdateCardPayload,
} from '../types/kanbansync';

export interface BoardDetailPageProps {
  boardId: string;
  onBackToBoards: () => void;
  onOpenGitHub?: (board: IBoard) => void;
  onSelectCard?: (card: ICard) => void;
}

function resolveUserBoardRole(board: IBoard | null, currentUserId: string | null): EffectiveBoardRole {
  if (!board || !currentUserId) return 'viewer';
  if (board.ownerId === currentUserId) return 'owner';
  const member = (board.members ?? []).find((m) => m.userId === currentUserId);
  if (member?.role === 'owner') return 'owner';
  if (member?.role === 'editor') return 'editor';
  return 'viewer';
}

export function BoardDetailPage({
  boardId,
  onBackToBoards,
  onOpenGitHub,
  onSelectCard,
}: BoardDetailPageProps) {
  const [board, setBoard] = useState<IBoard | null>(null);
  const [lists, setLists] = useState<IList[]>([]);
  const [cards, setCards] = useState<ICard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Card Detail Modal state
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [isSavingCard, setIsSavingCard] = useState(false);
  const [isDeletingCard, setIsDeletingCard] = useState(false);
  const [isSyncingCardGitHub, setIsSyncingCardGitHub] = useState(false);
  const [cardModalError, setCardModalError] = useState<string | null>(null);

  // GitHub Drawer state
  const [isGitHubDrawerOpen, setIsGitHubDrawerOpen] = useState(false);
  const [issues, setIssues] = useState<IGitHubIssueSummary[]>([]);
  const [isLoadingIssues, setIsLoadingIssues] = useState(false);
  const [isConnectingRepo, setIsConnectingRepo] = useState(false);
  const [importingIssueNumber, setImportingIssueNumber] = useState<number | null>(null);
  const [gitHubDrawerError, setGitHubDrawerError] = useState<string | null>(null);

  // Members & Board Settings Modal state
  const [isMembersModalOpen, setIsMembersModalOpen] = useState(false);
  const [isMutatingMembers, setIsMutatingMembers] = useState(false);
  const [isDeletingBoard, setIsDeletingBoard] = useState(false);
  const [membersModalError, setMembersModalError] = useState<string | null>(null);
  const [membersModalSuccess, setMembersModalSuccess] = useState<string | null>(null);

  const currentUserId = getUserIdFromToken();
  const userRole = resolveUserBoardRole(board, currentUserId);
  const canEdit = userRole === 'owner' || userRole === 'editor';
  const canManageRepo = userRole === 'owner';

  const selectedCard = cards.find((card) => card._id === selectedCardId) ?? null;

  const upsertCard = useCallback((incoming: ICard) => {
    setCards((prev) => {
      const exists = prev.some((card) => card._id === incoming._id);
      return exists
        ? prev.map((card) => (card._id === incoming._id ? incoming : card))
        : [...prev, incoming];
    });
  }, []);

  const applyUnblockedCards = useCallback((unblockedCardIds?: string[]) => {
    if (!unblockedCardIds?.length) return;
    const unblockedSet = new Set(unblockedCardIds);
    setCards((prev) =>
      prev.map((card) => (unblockedSet.has(card._id) ? { ...card, isBlocked: false } : card))
    );
  }, []);

  const loadBoard = useCallback(async () => {
    setErrorMessage(null);
    setIsLoading(true);
    try {
      const result = await boardsApi.getBoardById(boardId);
      setBoard(result.board);
      setLists(result.lists);
      setCards(result.cards);
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err, 'Failed to load board details.'));
    } finally {
      setIsLoading(false);
    }
  }, [boardId]);

  useEffect(() => {
    let isMounted = true;
    boardsApi
      .getBoardById(boardId)
      .then((result) => {
        if (isMounted) {
          setBoard(result.board);
          setLists(result.lists);
          setCards(result.cards);
          setErrorMessage(null);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setErrorMessage(getApiErrorMessage(err, 'Failed to load board details.'));
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [boardId]);

  const removeCardFromState = useCallback((cardId: string) => {
    setCards((prev) =>
      prev
        .filter((card) => card._id !== cardId)
        .map((card) => {
          if (!card.blockedByCardIds?.includes(cardId)) return card;
          const remainingBlockers = card.blockedByCardIds.filter((id) => id !== cardId);
          const shouldUnblock = remainingBlockers.length === 0 && !card.blockReason?.trim();
          return {
            ...card,
            blockedByCardIds: remainingBlockers,
            isBlocked: shouldUnblock ? false : card.isBlocked,
          };
        })
    );
    setSelectedCardId((current) => (current === cardId ? null : current));
  }, []);

  const upsertList = useCallback((incoming: IList) => {
    setLists((prev) => {
      const exists = prev.some((list) => list._id === incoming._id);
      return exists
        ? prev.map((list) => (list._id === incoming._id ? incoming : list))
        : [...prev, incoming];
    });
  }, []);

  const removeListFromState = useCallback((listId: string) => {
    setLists((prev) => prev.filter((list) => list._id !== listId));
    setCards((prev) => prev.filter((card) => card.listId !== listId));
  }, []);

  const { isConnected } = useBoardSocket(boardId, {
    onCardUpsert: upsertCard,
    onCardMoved: ({ card, unblockedCardIds }) => {
      upsertCard(card);
      applyUnblockedCards(unblockedCardIds);
    },
    onCardDeleted: ({ cardId }) => {
      removeCardFromState(cardId);
    },
    onListUpsert: upsertList,
    onListsSync: (nextLists) => setLists(nextLists),
    onListDeleted: removeListFromState,
    onBoardUpdated: (updatedBoard) => setBoard(updatedBoard),
    onBoardDeleted: () => {
      setSelectedCardId(null);
      setIsGitHubDrawerOpen(false);
      setIsMembersModalOpen(false);
      onBackToBoards();
    },
    onMemberRemoved: (removedUserId) => {
      if (currentUserId && removedUserId === currentUserId) {
        setSelectedCardId(null);
        setIsGitHubDrawerOpen(false);
        setIsMembersModalOpen(false);
        setBoard(null);
        setLists([]);
        setCards([]);
        setErrorMessage('You were removed from this board.');
      }
    },
  });

  async function handleCreateList(title: string): Promise<boolean> {
    if (!canEdit) return false;
    setErrorMessage(null);
    try {
      const created = await boardsApi.createList({
        boardId,
        title,
      });
      setLists((prev) => [...prev, created]);
      return true;
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err, 'Failed to create list.'));
      return false;
    }
  }

  async function handleRenameList(listId: string, title: string): Promise<boolean> {
    if (!canEdit) return false;
    setErrorMessage(null);
    try {
      const updated = await boardsApi.updateList(listId, { title });
      setLists((prev) => prev.map((list) => (list._id === listId ? updated : list)));
      return true;
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err, 'Failed to rename list.'));
      return false;
    }
  }

  async function handleDeleteList(listId: string) {
    if (!canEdit) return;
    setErrorMessage(null);
    try {
      await boardsApi.deleteList(listId);
      setLists((prev) => prev.filter((list) => list._id !== listId));
      setCards((prev) => prev.filter((card) => card.listId !== listId));
      if (selectedCard?.listId === listId) {
        setSelectedCardId(null);
      }
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err, 'Failed to delete list.'));
    }
  }

  async function handleCreateCard(listId: string, title: string): Promise<boolean> {
    if (!canEdit) return false;
    setErrorMessage(null);
    try {
      const { card: created } = await boardsApi.createCard({
        listId,
        title,
      });
      upsertCard(created);
      return true;
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err, 'Failed to create card.'));
      return false;
    }
  }

  async function handleMoveCard(cardId: string, targetListId: string, targetPosition: number) {
    if (!canEdit) return;
    setErrorMessage(null);
    setCards((prev) =>
      prev.map((card) =>
        card._id === cardId ? { ...card, listId: targetListId, position: targetPosition } : card
      )
    );
    try {
      const result = await boardsApi.moveCard(cardId, {
        targetListId,
        position: targetPosition,
      });
      upsertCard(result.card);
      applyUnblockedCards(result.unblockedCardIds);
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err, 'Failed to move card.'));
      void loadBoard();
    }
  }

  // --- Card Detail Modal Handlers ---

  function handleOpenCardModal(card: ICard) {
    setCardModalError(null);
    setSelectedCardId(card._id);
    onSelectCard?.(card);
  }

  async function handleSaveCard(cardId: string, payload: UpdateCardPayload) {
    if (!canEdit) return;
    setIsSavingCard(true);
    setCardModalError(null);
    try {
      const currentCard = cards.find((card) => card._id === cardId);
      const hasListChange = Boolean(
        payload.listId && currentCard && payload.listId !== currentCard.listId
      );

      let latestCard = await boardsApi.updateCard(cardId, payload);

      if (hasListChange && payload.listId) {
        const moveResult = await boardsApi.moveCard(cardId, {
          targetListId: payload.listId,
        });
        latestCard = moveResult.card;
        applyUnblockedCards(moveResult.unblockedCardIds);
      }

      upsertCard(latestCard);
      setSelectedCardId(null);
    } catch (err) {
      setCardModalError(getApiErrorMessage(err, 'Failed to save card changes.'));
    } finally {
      setIsSavingCard(false);
    }
  }

  async function handleDeleteCard(cardId: string) {
    if (!canEdit) return;
    setIsDeletingCard(true);
    setCardModalError(null);
    try {
      await boardsApi.deleteCard(cardId);
      setCards((prev) =>
        prev
          .filter((card) => card._id !== cardId)
          .map((card) => {
            if (!card.blockedByCardIds?.includes(cardId)) return card;
            const remainingBlockers = card.blockedByCardIds.filter((id) => id !== cardId);
            const shouldUnblock = remainingBlockers.length === 0 && !card.blockReason?.trim();
            return {
              ...card,
              blockedByCardIds: remainingBlockers,
              isBlocked: shouldUnblock ? false : card.isBlocked,
            };
          })
      );
      setSelectedCardId(null);
    } catch (err) {
      setCardModalError(getApiErrorMessage(err, 'Failed to delete card.'));
    } finally {
      setIsDeletingCard(false);
    }
  }

  async function handleSyncPullRequest(cardId: string, prNumber: number) {
    if (!canEdit) return;
    setIsSyncingCardGitHub(true);
    setCardModalError(null);
    try {
      const updated = await boardsApi.syncCardPullRequest(cardId, { prNumber });
      upsertCard(updated);
    } catch (err) {
      setCardModalError(getApiErrorMessage(err, 'Failed to sync pull request.'));
    } finally {
      setIsSyncingCardGitHub(false);
    }
  }

  async function handleSyncCommits(cardId: string, branchOrRef?: string) {
    if (!canEdit) return;
    setIsSyncingCardGitHub(true);
    setCardModalError(null);
    try {
      const updated = await boardsApi.syncCardCommits(
        cardId,
        branchOrRef ? { branchOrSha: branchOrRef } : {}
      );
      upsertCard(updated);
    } catch (err) {
      setCardModalError(getApiErrorMessage(err, 'Failed to sync commits.'));
    } finally {
      setIsSyncingCardGitHub(false);
    }
  }

  async function handleSyncWorkflow(cardId: string, branch?: string) {
    if (!canEdit) return;
    setIsSyncingCardGitHub(true);
    setCardModalError(null);
    try {
      const updated = await boardsApi.syncCardWorkflow(cardId, branch ? { branch } : {});
      upsertCard(updated);
    } catch (err) {
      setCardModalError(getApiErrorMessage(err, 'Failed to sync workflow run.'));
    } finally {
      setIsSyncingCardGitHub(false);
    }
  }

  // --- GitHub Drawer Handlers ---

  const loadGitHubIssues = useCallback(async () => {
    setIsLoadingIssues(true);
    setGitHubDrawerError(null);
    try {
      const repoIssues = await boardsApi.listRepoIssues(boardId);
      setIssues(repoIssues);
    } catch (err) {
      setGitHubDrawerError(getApiErrorMessage(err, 'Failed to load GitHub issues.'));
    } finally {
      setIsLoadingIssues(false);
    }
  }, [boardId]);

  function handleOpenGitHubDrawer() {
    setGitHubDrawerError(null);
    setIsGitHubDrawerOpen(true);
    if (board) onOpenGitHub?.(board);
    if (board?.github?.repoFullName) {
      void loadGitHubIssues();
    }
  }

  async function handleConnectRepo(payload: ConnectBoardRepoPayload) {
    if (!canManageRepo) return;
    setIsConnectingRepo(true);
    setGitHubDrawerError(null);
    try {
      const updatedBoard = await boardsApi.connectBoardRepo(boardId, payload);
      setBoard(updatedBoard);
      await loadGitHubIssues();
    } catch (err) {
      setGitHubDrawerError(getApiErrorMessage(err, 'Failed to connect GitHub repository.'));
    } finally {
      setIsConnectingRepo(false);
    }
  }

  async function handleImportIssue(payload: ImportIssuePayload) {
    if (!canEdit || importingIssueNumber !== null) return;
    setImportingIssueNumber(payload.issueNumber);
    setGitHubDrawerError(null);
    try {
      const importedCard = await boardsApi.importGitHubIssue(boardId, payload);
      upsertCard(importedCard);
    } catch (err) {
      setGitHubDrawerError(getApiErrorMessage(err, 'Failed to import GitHub issue.'));
    } finally {
      setImportingIssueNumber(null);
    }
  }

  // --- Members & Board Settings Handlers ---

  function handleOpenMembersModal() {
    setMembersModalError(null);
    setMembersModalSuccess(null);
    setIsMembersModalOpen(true);
  }

  async function handleAddMember(payload: AddBoardMemberPayload): Promise<boolean> {
    setIsMutatingMembers(true);
    setMembersModalError(null);
    setMembersModalSuccess(null);
    try {
      const updatedBoard = await boardsApi.addBoardMember(boardId, payload);
      setBoard(updatedBoard);
      setMembersModalSuccess('Member added to board.');
      return true;
    } catch (err) {
      setMembersModalError(getApiErrorMessage(err, 'Failed to add member.'));
      return false;
    } finally {
      setIsMutatingMembers(false);
    }
  }

  async function handleUpdateMemberRole(memberUserId: string, role: EffectiveBoardRole) {
    setIsMutatingMembers(true);
    setMembersModalError(null);
    setMembersModalSuccess(null);
    try {
      const updatedBoard = await boardsApi.updateBoardMemberRole(boardId, memberUserId, { role });
      setBoard(updatedBoard);
      setMembersModalSuccess('Member role updated.');
    } catch (err) {
      setMembersModalError(getApiErrorMessage(err, 'Failed to update member role.'));
    } finally {
      setIsMutatingMembers(false);
    }
  }

  async function handleRemoveMember(memberUserId: string) {
    setIsMutatingMembers(true);
    setMembersModalError(null);
    setMembersModalSuccess(null);
    try {
      const updatedBoard = await boardsApi.removeBoardMember(boardId, memberUserId);
      setBoard(updatedBoard);
      setMembersModalSuccess('Member removed from board.');
    } catch (err) {
      setMembersModalError(getApiErrorMessage(err, 'Failed to remove member.'));
    } finally {
      setIsMutatingMembers(false);
    }
  }

  async function handleUpdateBoardTitle(title: string): Promise<boolean> {
    setIsMutatingMembers(true);
    setMembersModalError(null);
    setMembersModalSuccess(null);
    try {
      const updatedBoard = await boardsApi.updateBoard(boardId, { title });
      setBoard(updatedBoard);
      setMembersModalSuccess('Board name updated.');
      return true;
    } catch (err) {
      setMembersModalError(getApiErrorMessage(err, 'Failed to update board.'));
      return false;
    } finally {
      setIsMutatingMembers(false);
    }
  }

  async function handleDeleteBoard() {
    setIsDeletingBoard(true);
    setMembersModalError(null);
    try {
      await boardsApi.deleteBoard(boardId);
      setIsMembersModalOpen(false);
      onBackToBoards();
    } catch (err) {
      setMembersModalError(getApiErrorMessage(err, 'Failed to delete board.'));
    } finally {
      setIsDeletingBoard(false);
    }
  }

  return (
    <>
      <BoardView
        board={board}
        lists={lists}
        cards={cards}
        userRole={userRole}
        isLoading={isLoading}
        errorMessage={errorMessage}
        isSocketConnected={isConnected}
        onBackToBoards={onBackToBoards}
        onOpenGitHub={handleOpenGitHubDrawer}
        onOpenMembers={handleOpenMembersModal}
        onCreateList={handleCreateList}
        onRenameList={handleRenameList}
        onDeleteList={handleDeleteList}
        onCreateCard={handleCreateCard}
        onSelectCard={handleOpenCardModal}
        onMoveCard={handleMoveCard}
        onRetry={loadBoard}
      />

      <CardDetailModal
        card={selectedCard}
        lists={lists}
        isOpen={selectedCard !== null}
        canEdit={canEdit}
        isSaving={isSavingCard}
        isDeleting={isDeletingCard}
        isSyncingGitHub={isSyncingCardGitHub}
        errorMessage={cardModalError}
        onClose={() => setSelectedCardId(null)}
        onSaveCard={handleSaveCard}
        onDeleteCard={handleDeleteCard}
        onSyncPullRequest={handleSyncPullRequest}
        onSyncCommits={handleSyncCommits}
        onSyncWorkflow={handleSyncWorkflow}
      />

      <GitHubDrawer
        isOpen={isGitHubDrawerOpen}
        boardTitle={board?.title ?? 'Board'}
        github={board?.github}
        lists={lists}
        issues={issues}
        canEdit={canEdit}
        canManageRepo={canManageRepo}
        isLoadingIssues={isLoadingIssues}
        isConnecting={isConnectingRepo}
        importingIssueNumber={importingIssueNumber}
        errorMessage={gitHubDrawerError}
        onClose={() => setIsGitHubDrawerOpen(false)}
        onConnectRepo={handleConnectRepo}
        onRefreshIssues={loadGitHubIssues}
        onImportIssue={handleImportIssue}
      />

      <BoardMembersModal
        isOpen={isMembersModalOpen}
        board={board}
        currentUserId={currentUserId}
        userRole={userRole}
        isMutating={isMutatingMembers}
        isDeletingBoard={isDeletingBoard}
        errorMessage={membersModalError}
        successMessage={membersModalSuccess}
        onClose={() => setIsMembersModalOpen(false)}
        onAddMember={handleAddMember}
        onUpdateMemberRole={handleUpdateMemberRole}
        onRemoveMember={handleRemoveMember}
        onUpdateBoardTitle={handleUpdateBoardTitle}
        onDeleteBoard={handleDeleteBoard}
      />
    </>
  );
}
