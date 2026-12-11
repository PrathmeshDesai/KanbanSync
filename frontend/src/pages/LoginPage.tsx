import { useState } from 'react';
import { AxiosError } from 'axios';
import { authApi } from '../api/auth.api';
import { AuthView, type AuthFormValues } from '../components/views/AuthView.js';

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
      const axiosErr = err as AxiosError<{ message?: string }>;
      setErrorMessage(
        axiosErr.response?.data?.message ?? 'Invalid email or password. Please try again.'
      );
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