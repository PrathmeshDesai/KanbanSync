import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { CardGitHubUpdatedPayload, ICard } from '../types/kanbansync';

const rawSocketUrl =
  (import.meta.env.VITE_SOCKET_URL as string | undefined)?.trim() || 'http://localhost:5000';
const socketBaseUrl = rawSocketUrl.replace(/\/+$/, '');

export function useBoardSocket(
  boardId: string | undefined,
  onCardGitHubUpdated?: (card: ICard) => void
) {
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!boardId) return;

    const socket: Socket = io(socketBaseUrl, {
      transports: ['websocket', 'polling'],
    });

    const handleConnect = () => {
      setIsConnected(true);
      socket.emit('join-board', { boardId });
      socket.emit('board:join', boardId);
    };

    const handleDisconnect = () => {
      setIsConnected(false);
    };

    const handleCardGitHubUpdated = (payload: CardGitHubUpdatedPayload) => {
      if (payload?.boardId === boardId && payload?.card) {
        onCardGitHubUpdated?.(payload.card);
      }
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('card:github-updated', handleCardGitHubUpdated);

    return () => {
      socket.emit('leave-board', { boardId });
      socket.emit('board:leave', boardId);
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('card:github-updated', handleCardGitHubUpdated);
      socket.disconnect();
    };
  }, [boardId, onCardGitHubUpdated]);

  return { isConnected };
}