import { useCallback, useEffect, useState } from 'react';
import { authApi } from './api/auth.api';
import { tokenStorage, UNAUTHORIZED_EVENT } from './api/client';
import { BoardDetailPage } from './pages/BoardDetailPage';
import { BoardsPage } from './pages/BoardsPage';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';

type AuthScreen = 'login' | 'signup';

export function App() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => Boolean(tokenStorage.get()));
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(() =>
    Boolean(tokenStorage.get())
  );
  const [authScreen, setAuthScreen] = useState<AuthScreen>('login');
  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(null);

  const handleLogout = useCallback(() => {
    authApi.logout();
    setSelectedBoardId(null);
    setAuthScreen('login');
    setIsAuthenticated(false);
  }, []);

  useEffect(() => {
    const existingToken = tokenStorage.get();
    if (!existingToken) {
      return;
    }

    let isMounted = true;
    authApi
      .me()
      .then(() => {
        if (isMounted) {
          setIsAuthenticated(true);
        }
      })
      .catch(() => {
        if (isMounted) {
          tokenStorage.clear();
          setSelectedBoardId(null);
          setIsAuthenticated(false);
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsCheckingSession(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === 'kanbansync_token' && !event.newValue) {
        setSelectedBoardId(null);
        setIsAuthenticated(false);
      }
    };
    const handleUnauthorized = () => {
      setSelectedBoardId(null);
      setAuthScreen('login');
      setIsAuthenticated(false);
    };
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    };
  }, []);

  function handleAuthSuccess() {
    setSelectedBoardId(null);
    setIsAuthenticated(true);
  }

  if (isCheckingSession) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4 text-sm text-muted-foreground">
        Loading workspace…
      </div>
    );
  }

  if (!isAuthenticated) {
    if (authScreen === 'signup') {
      return (
        <SignupPage
          onSuccess={handleAuthSuccess}
          onNavigateLogin={() => setAuthScreen('login')}
        />
      );
    }

    return (
      <LoginPage
        onSuccess={handleAuthSuccess}
        onNavigateSignup={() => setAuthScreen('signup')}
      />
    );
  }

  if (selectedBoardId) {
    return (
      <BoardDetailPage
        key={selectedBoardId}
        boardId={selectedBoardId}
        onBackToBoards={() => setSelectedBoardId(null)}
      />
    );
  }

  return (
    <BoardsPage
      onSelectBoard={(boardId) => setSelectedBoardId(boardId)}
      onLogout={handleLogout}
    />
  );
}

export default App;
