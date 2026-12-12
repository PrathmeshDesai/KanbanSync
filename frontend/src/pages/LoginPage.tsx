import { useState } from 'react';
import { authApi } from '../api/auth.api';
import { getApiErrorMessage } from '../api/client';
import { AuthView, type AuthFormValues } from '../components/views/AuthView';

export interface LoginPageProps {
  onSuccess?: () => void;
  onNavigateSignup?: () => void;
}

export function LoginPage({ onSuccess, onNavigateSignup }: LoginPageProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(values: AuthFormValues) {
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      await authApi.login({
        email: values.email.trim(),
        password: values.password,
      });
      onSuccess?.();
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err, 'Invalid email or password. Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthView
      mode="login"
      isSubmitting={isSubmitting}
      errorMessage={errorMessage}
      onSubmit={handleSubmit}
      onSwitchMode={(nextMode: 'login' | 'register') => {
        if (nextMode === 'register') {
          onNavigateSignup?.();
        }
      }}
    />
  );
}
