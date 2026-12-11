import { useState } from 'react';
import { AxiosError } from 'axios';
import { authApi } from '../api/auth.api';
import { AuthView, type AuthFormValues } from '../components/views/AuthView';

export interface SignupPageProps {
  onSuccess?: () => void;
  onNavigateLogin?: () => void;
}

export function SignupPage({ onSuccess, onNavigateLogin }: SignupPageProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(values: AuthFormValues) {
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      await authApi.signup({
        name: values.name?.trim(),
        email: values.email.trim(),
        password: values.password,
      });
      onSuccess?.();
    } catch (err) {
      const axiosErr = err as AxiosError<{ message?: string }>;
      setErrorMessage(
        axiosErr.response?.data?.message ?? 'Could not create account. Please check your details.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthView
      mode="register"
      isSubmitting={isSubmitting}
      errorMessage={errorMessage}
      onSubmit={handleSubmit}
      onSwitchMode={(nextMode: 'login' | 'register') => {
        if (nextMode === 'login') {
          onNavigateLogin?.();
        }
      }}
    />
  );
}