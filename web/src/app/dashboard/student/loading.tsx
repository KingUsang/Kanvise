export default function StudentPortalLoading() {
  return <div role="status" aria-busy="true" aria-label="Loading" className="mx-auto max-w-3xl animate-pulse space-y-4 px-dashboard-gutter py-8">
    <div className="h-8 w-48 rounded-dashboard-control bg-dashboard-surface-subtle" />
    {[0, 1, 2].map(item => <div key={item} className="h-28 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface" />)}
  </div>
}
