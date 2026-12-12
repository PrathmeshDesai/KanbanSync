import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { tokenStorage } from '../api/client';
import type { CardGitHubUpdatedPayload, IBoard, ICard, IList } from '../types/kanbansync';

const rawSocketUrl =
  (import.meta.env.VITE_SOCKET_URL as string | undefined)?.trim() || 'http://localhost:5000';
const socketBaseUrl = rawSocketUrl.replace(/\/+$/, '');

export interface BoardSocketHandlers {
  onCardUpsert?: (card: ICard) => void;
  onCardMoved?: (payload: { card: ICard; unblockedCardIds?: string[] }) => void;
  onCardDeleted?: (payload: { cardId: string; unblockedCardIds?: string[] }) => void;
  onListUpsert?: (list: IList) => void;
  onListsSync?: (lists: IList[]) => void;
  onListDeleted?: (listId: string) => void;
  onBoardUpdated?: (board: IBoard) => void;
  onBoardDeleted?: () => void;
  onMemberRemoved?: (removedUserId: string) => void;
}

export function useBoardSocket(
  boardId: string | undefined,
  handlers: BoardSocketHandlers = {}
) {
  const [isConnected, setIsConnected] = useState(false);
  const handlersRef = useRef<BoardSocketHandlers>(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    if (!boardId) return;

    const token = tokenStorage.get();
    if (!token) return;

    const socket: Socket = io(socketBaseUrl, {
      transports: ['websocket', 'polling'],
      auth: { token },
    });

    const handleConnect = () => {
      socket.emit('join-board', boardId, (ack?: { ok?: boolean }) => {
        setIsConnected(Boolean(ack?.ok));
      });
    };

    const handleDisconnect = () => {
      setIsConnected(false);
    };

    const handleCardGitHubUpdated = (payload: CardGitHubUpdatedPayload) => {
      if (String(payload?.boardId) === boardId && payload?.card) {
        handlersRef.current.onCardUpsert?.(payload.card);
      }
    };

    const handleCardCreatedOrUpdated = (payload: { boardId?: string; card?: ICard }) => {
      if (String(payload?.boardId) === boardId && payload?.card) {
        handlersRef.current.onCardUpsert?.(payload.card);
      }
    };

    const handleCardMoved = (payload: {
      boardId?: string;
      card?: ICard;
      unblockedCardIds?: string[];
    }) => {
      if (String(payload?.boardId) === boardId && payload?.card) {
        handlersRef.current.onCardMoved?.({
          card: payload.card,
          unblockedCardIds: payload.unblockedCardIds,
        });
      }
    };

    const handleCardDeleted = (payload: {
      boardId?: string;
      cardId?: string;
      unblockedCardIds?: string[];
    }) => {
      if (String(payload?.boardId) === boardId && payload?.cardId) {
        handlersRef.current.onCardDeleted?.({
          cardId: payload.cardId,
          unblockedCardIds: payload.unblockedCardIds,
        });
      }
    };

    const handleListCreatedOrUpdated = (payload: { boardId?: string; list?: IList }) => {
      if (String(payload?.boardId) === boardId && payload?.list) {
        handlersRef.current.onListUpsert?.(payload.list);
      }
    };

    const handleListMoved = (payload: { boardId?: string; list?: IList; lists?: IList[] }) => {
      if (String(payload?.boardId) !== boardId) return;
      if (Array.isArray(payload?.lists)) {
        handlersRef.current.onListsSync?.(payload.lists);
      } else if (payload?.list) {
        handlersRef.current.onListUpsert?.(payload.list);
      }
    };

    const handleListDeleted = (payload: { boardId?: string; listId?: string }) => {
      if (String(payload?.boardId) === boardId && payload?.listId) {
        handlersRef.current.onListDeleted?.(payload.listId);
      }
    };

    const handleBoardUpdated = (payload: { boardId?: string; board?: IBoard }) => {
      if (String(payload?.boardId) === boardId && payload?.board) {
        handlersRef.current.onBoardUpdated?.(payload.board);
      }
    };

    const handleBoardDeleted = (payload: { boardId?: string }) => {
      if (String(payload?.boardId) === boardId) {
        handlersRef.current.onBoardDeleted?.();
      }
    };

    const handleMemberRemoved = (payload: { boardId?: string; removedUserId?: string }) => {
      if (String(payload?.boardId) === boardId && payload?.removedUserId) {
        setIsConnected(false);
        handlersRef.current.onMemberRemoved?.(payload.removedUserId);
      }
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('card:github-updated', handleCardGitHubUpdated);
    socket.on('card:created', handleCardCreatedOrUpdated);
    socket.on('card:updated', handleCardCreatedOrUpdated);
    socket.on('card:moved', handleCardMoved);
    socket.on('card:deleted', handleCardDeleted);
    socket.on('list:created', handleListCreatedOrUpdated);
    socket.on('list:updated', handleListCreatedOrUpdated);
    socket.on('list:moved', handleListMoved);
    socket.on('list:deleted', handleListDeleted);
    socket.on('board:updated', handleBoardUpdated);
    socket.on('board:deleted', handleBoardDeleted);
    socket.on('board:member-removed', handleMemberRemoved);

    return () => {
      socket.emit('leave-board', boardId);
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('card:github-updated', handleCardGitHubUpdated);
      socket.off('card:created', handleCardCreatedOrUpdated);
      socket.off('card:updated', handleCardCreatedOrUpdated);
      socket.off('card:moved', handleCardMoved);
      socket.off('card:deleted', handleCardDeleted);
      socket.off('list:created', handleListCreatedOrUpdated);
      socket.off('list:updated', handleListCreatedOrUpdated);
      socket.off('list:moved', handleListMoved);
      socket.off('list:deleted', handleListDeleted);
      socket.off('board:updated', handleBoardUpdated);
      socket.off('board:deleted', handleBoardDeleted);
      socket.off('board:member-removed', handleMemberRemoved);
      socket.disconnect();
      setIsConnected(false);
    };
  }, [boardId]);

  return { isConnected };
}
