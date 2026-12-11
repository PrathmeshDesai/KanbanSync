import { useCallback, useEffect, useState } from 'react';
import { AxiosError } from 'axios';
import { boardsApi } from '../api/boards.api';
import { BoardView } from '../components/views/BoardView';
import { CardDetailModal } from '../components/views/CardDetailModal';
import { GitHubDrawer } from '../components/views/GitHubDrawer';
import { useBoardSocket } from '../hooks/useBoardSocket';
import type {
  ConnectBoardRepoPayload,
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

function extractErrorMessage(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosError<{ message?: string }>;
  return axiosErr.response?.data?.message ?? fallback;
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
  const [isImportingIssue, setIsImportingIssue] = useState(false);
  const [gitHubDrawerError, setGitHubDrawerError] = useState<string | null>(null);

  const selectedCard = cards.find((card) => card._id === selectedCardId) ?? null;

  const upsertCard = useCallback((incoming: ICard) => {
    setCards((prev) => {
      const exists = prev.some((card) => card._id === incoming._id);
      return exists
        ? prev.map((card) => (card._id === incoming._id ? incoming : card))
        : [...prev, incoming];
    });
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
      setErrorMessage(extractErrorMessage(err, 'Failed to load board details.'));
    } finally {
      setIsLoading(false);
    }
  }, [boardId]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const { isConnected } = useBoardSocket(boardId, upsertCard);

  async function handleCreateList(title: string) {
    setErrorMessage(null);
    try {
      const created = await boardsApi.createList({
        boardId,
        title,
        position: lists.length,
      });
      setLists((prev) => [...prev, created]);
    } catch (err) {
      setErrorMessage(extractErrorMessage(err, 'Failed to create list.'));
    }
  }

  async function handleCreateCard(listId: string, title: string) {
    setErrorMessage(null);
    const listCardsCount = cards.filter((c) => c.listId === listId).length;
    try {
      const created = await boardsApi.createCard({
        boardId,
        listId,
        title,
        position: listCardsCount,
      });
      upsertCard(created);
    } catch (err) {
      setErrorMessage(extractErrorMessage(err, 'Failed to create card.'));
    }
  }

  async function handleMoveCard(cardId: string, targetListId: string, targetPosition: number) {
    setErrorMessage(null);
    setCards((prev) =>
      prev.map((card) =>
        card._id === cardId ? { ...card, listId: targetListId, position: targetPosition } : card
      )
    );
    try {
      const updated = await boardsApi.moveCard(cardId, {
        listId: targetListId,
        position: targetPosition,
      });
      upsertCard(updated);
    } catch (err) {
      setErrorMessage(extractErrorMessage(err, 'Failed to move card.'));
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
    setIsSavingCard(true);
    setCardModalError(null);
    try {
      const updated = await boardsApi.updateCard(cardId, payload);
      upsertCard(updated);
      setSelectedCardId(null);
    } catch (err) {
      setCardModalError(extractErrorMessage(err, 'Failed to save card changes.'));
    } finally {
      setIsSavingCard(false);
    }
  }

  async function handleDeleteCard(cardId: string) {
    setIsDeletingCard(true);
    setCardModalError(null);
    try {
      await boardsApi.deleteCard(cardId);
      setCards((prev) => prev.filter((card) => card._id !== cardId));
      setSelectedCardId(null);
    } catch (err) {
      setCardModalError(extractErrorMessage(err, 'Failed to delete card.'));
    } finally {
      setIsDeletingCard(false);
    }
  }

  async function handleSyncPullRequest(cardId: string, prNumber: number) {
    setIsSyncingCardGitHub(true);
    setCardModalError(null);
    try {
      const updated = await boardsApi.syncCardPullRequest(cardId, { prNumber });
      upsertCard(updated);
    } catch (err) {
      setCardModalError(extractErrorMessage(err, 'Failed to sync pull request.'));
    } finally {
      setIsSyncingCardGitHub(false);
    }
  }

  async function handleSyncCommits(cardId: string, branchOrRef?: string) {
    setIsSyncingCardGitHub(true);
    setCardModalError(null);
    try {
      const updated = await boardsApi.syncCardCommits(
        cardId,
        branchOrRef ? { branchOrSha: branchOrRef } : {}
      );
      upsertCard(updated);
    } catch (err) {
      setCardModalError(extractErrorMessage(err, 'Failed to sync commits.'));
    } finally {
      setIsSyncingCardGitHub(false);
    }
  }

  async function handleSyncWorkflow(cardId: string, workflowIdOrRunId?: string) {
    setIsSyncingCardGitHub(true);
    setCardModalError(null);
    try {
      const updated = await boardsApi.syncCardWorkflow(
        cardId,
        workflowIdOrRunId ? { branch: workflowIdOrRunId } : {}
      );
      upsertCard(updated);
    } catch (err) {
      setCardModalError(extractErrorMessage(err, 'Failed to sync workflow run.'));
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
      setGitHubDrawerError(extractErrorMessage(err, 'Failed to load GitHub issues.'));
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
    setIsConnectingRepo(true);
    setGitHubDrawerError(null);
    try {
      const updatedBoard = await boardsApi.connectBoardRepo(boardId, payload);
      setBoard(updatedBoard);
      await loadGitHubIssues();
    } catch (err) {
      setGitHubDrawerError(extractErrorMessage(err, 'Failed to connect GitHub repository.'));
    } finally {
      setIsConnectingRepo(false);
    }
  }

  async function handleImportIssue(payload: ImportIssuePayload) {
    setIsImportingIssue(true);
    setGitHubDrawerError(null);
    try {
      const importedCard = await boardsApi.importGitHubIssue(boardId, payload);
      upsertCard(importedCard);
    } catch (err) {
      setGitHubDrawerError(extractErrorMessage(err, 'Failed to import GitHub issue.'));
    } finally {
      setIsImportingIssue(false);
    }
  }

  return (
    <>
      <BoardView
        board={board}
        lists={lists}
        cards={cards}
        isLoading={isLoading}
        errorMessage={errorMessage}
        isSocketConnected={isConnected}
        onBackToBoards={onBackToBoards}
        onOpenGitHub={handleOpenGitHubDrawer}
        onCreateList={handleCreateList}
        onCreateCard={handleCreateCard}
        onSelectCard={handleOpenCardModal}
        onMoveCard={handleMoveCard}
      />

      <CardDetailModal
        card={selectedCard}
        lists={lists}
        isOpen={selectedCard !== null}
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
        isLoadingIssues={isLoadingIssues}
        isConnecting={isConnectingRepo}
        isImportingIssue={isImportingIssue}
        errorMessage={gitHubDrawerError}
        onClose={() => setIsGitHubDrawerOpen(false)}
        onConnectRepo={handleConnectRepo}
        onRefreshIssues={loadGitHubIssues}
        onImportIssue={handleImportIssue}
      />
    </>
  );
}