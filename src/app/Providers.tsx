import { useState, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/components/ui';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { HouseholdProvider } from '@/features/household/HouseholdProvider';
import { MotionProvider } from '@/lib/motion/MotionProvider';
import { createQueryClient } from '@/lib/queryClient';

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <HouseholdProvider>
          <ToastProvider>
            <MotionProvider>{children}</MotionProvider>
          </ToastProvider>
        </HouseholdProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
