'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { ApiRequestError } from '@/lib/api-request'
import { isNetworkFailure } from '@/lib/authenticated-fetch'

/** The request got no response at all. apiRequest turns that into status 0. */
function reachedNoServer(error: unknown) {
  return isNetworkFailure(error) || (error instanceof ApiRequestError && error.status === 0)
}

/** A phone coming back from the background often fails its first requests
 * while the connection wakes up, so a dropped connection gets three tries
 * (1s, 2s, 4s apart). Any other failure keeps the single retry. */
export function shouldRetryQuery(failureCount: number, error: unknown) {
  return failureCount < (reachedNoServer(error) ? 3 : 1)
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        // Data is considered fresh for 5 minutes. Switching tabs will NOT
        // trigger a background refetch until stale. Specific queries that need
        // tighter freshness (e.g. live session status) opt in with their own
        // staleTime. Cache is kept in memory for 30 minutes after unmount so
        // navigating back to a page feels instant.
        staleTime: 5 * 60_000,
        gcTime: 30 * 60_000,
        refetchOnWindowFocus: true,
        // When the browser comes back online, reload what failed or went stale.
        refetchOnReconnect: true,
        retry: shouldRetryQuery,
      },
    },
  }))

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
