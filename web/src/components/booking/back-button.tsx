import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function BackButton({ children = 'Back', onClick }: { children?: string; onClick: () => void }) {
  return <Button variant="outline" icon={<ArrowLeft aria-hidden="true" className="size-4" />} onClick={onClick}>{children}</Button>
}
