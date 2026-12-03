import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'

/** Grey cards in the shape of a section (12 Layout, Loading): never a spinner on a blank page. */
export function SettingsSkeleton() {
  return (
    <SkeletonGroup label="Loading settings" className="space-y-6">
      {[0, 1].map((card) => (
        <div key={card} className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface">
          <div className="border-b border-dashboard-outline px-5 py-4 sm:px-6"><Skeleton className="h-5 w-40" /></div>
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-center justify-between gap-4 border-b border-dashboard-outline px-5 py-4 last:border-b-0 sm:px-6">
              <div className="space-y-2"><Skeleton className="h-4 w-44" /><Skeleton className="h-3 w-64 max-w-full" /></div>
              <Skeleton className="h-10 w-28" />
            </div>
          ))}
        </div>
      ))}
    </SkeletonGroup>
  )
}
