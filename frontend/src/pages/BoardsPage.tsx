import { useCallback, useEffect, useState } from 'react';
import { authApi } from '../api/auth.api';
import { boardsApi } from '../api/boards.api';
import { getApiErrorMessage } from '../api/client';
import { BoardsView } from '../components/views/BoardsView';
import type { IBoard } from '../types/kanbansync';

export interface BoardsPageProps {
  onSelectBoard: (boardId: string) => void;
  onLogout?: () => void;
}

export function BoardsPage({ onSelectBoard, onLogout }: BoardsPageProps) {
  const [boards, setBoards] = useState<IBoard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadBoards = useCallback(async () => {
    setErrorMessage(null);
    setIsLoading(true);
    try {
      const items = await boardsApi.listBoards();
      setBoards(items);
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err, 'Failed to load boards.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    boardsApi
      .listBoards()
      .then((items) => {
        if (isMounted) {
          setBoards(items);
          setErrorMessage(null);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setErrorMessage(getApiErrorMessage(err, 'Failed to load boards.'));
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
  }, []);

  async function handleCreateBoard(title: string): Promise<boolean> {
    setErrorMessage(null);
    setIsCreating(true);
    try {
      const created = await boardsApi.createBoard({ title });
      setBoards((prev) => [created, ...prev]);
      return true;
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err, 'Failed to create board.'));
      return false;
    } finally {
      setIsCreating(false);
    }
  }

  function handleLogout() {
    authApi.logout();
    onLogout?.();
  }

  return (
    <BoardsView
      boards={boards}
      isLoading={isLoading}
      isCreating={isCreating}
      errorMessage={errorMessage}
      onSelectBoard={onSelectBoard}
      onCreateBoard={handleCreateBoard}
      onRetry={loadBoards}
      onLogout={handleLogout}
    />
  );
}
