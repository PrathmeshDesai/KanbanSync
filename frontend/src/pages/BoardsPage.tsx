import { useCallback, useEffect, useState } from 'react';
import { AxiosError } from 'axios';
import { authApi } from '../api/auth.api';
import { boardsApi } from '../api/boards.api';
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
      const axiosErr = err as AxiosError<{ message?: string }>;
      setErrorMessage(axiosErr.response?.data?.message ?? 'Failed to load boards.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBoards();
  }, [loadBoards]);

  async function handleCreateBoard(title: string) {
    setErrorMessage(null);
    setIsCreating(true);
    try {
      const created = await boardsApi.createBoard({ title });
      setBoards((prev) => [created, ...prev]);
    } catch (err) {
      const axiosErr = err as AxiosError<{ message?: string }>;
      setErrorMessage(axiosErr.response?.data?.message ?? 'Failed to create board.');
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
      onLogout={handleLogout}
    />
  );
}