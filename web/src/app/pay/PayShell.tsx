import type { ReactNode } from 'react'
import { PublicFrame } from '@/components/booking/frame'

/** The calm frame around every payer screen. `side` holds what is being paid for. */
export function PayShell({ children, side }: { children: ReactNode; side?: ReactNode }) {
  return <PublicFrame side={side} footer="Payments by Paystack">{children}</PublicFrame>
}
