import { Link } from 'react-router';
import { SearchX } from 'lucide-react';
import { Card, EmptyState } from '@/components/ui';

export default function NotFoundPage() {
  return (
    <Card>
      <EmptyState
        icon={<SearchX className="size-7" aria-hidden />}
        title="Page not found"
        description="That page doesn't exist."
        action={
          <Link to="/" className="text-sm font-medium text-sage-700 underline underline-offset-4">
            Go to Dashboard
          </Link>
        }
      />
    </Card>
  );
}
