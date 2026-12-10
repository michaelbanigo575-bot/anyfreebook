import { Skeleton } from '@/components/ui/Skeleton';

/** Shown the instant a link is tapped, while the page itself is on its way. */
export function PageLoading() {
  return (
    <div className="content-wrapper py-5 max-w-4xl mx-auto" role="status" aria-label="Loading">
      <Skeleton className="mb-5 h-9 w-48 rounded-xl" />
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}
      </div>
    </div>
  );
}
