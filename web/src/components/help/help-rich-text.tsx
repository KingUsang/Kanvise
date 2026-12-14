import Link from 'next/link'
import { Fragment } from 'react'
import { ExternalLink } from 'lucide-react'

const TOKEN_RE = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)(?:\{external\})?)/g
const LINK_RE = /^\[([^\]]+)\]\(([^)]+)\)(\{external\})?$/

function shouldOpenNewTab(href: string, explicitExternal: boolean): boolean {
  if (explicitExternal) return true
  if (href.startsWith('http://') || href.startsWith('https://')) return true
  if (href.startsWith('/dashboard') || href.startsWith('/class/')) return true
  return false
}

/**
 * Renders plain-English help copy with **bold** UI labels and real clickable
 * links (with an open-in-new-tab icon for in-app or external URLs — never raw
 * backtick paths).
 */
export function HelpRichText({ text }: { text: string }) {
  const tokens = text.split(TOKEN_RE)
  return (
    <>
      {tokens.map((token, idx) => {
        if (!token) return null
        if (token.startsWith('**') && token.endsWith('**')) {
          return (
            <strong key={idx} className="font-medium text-dashboard-foreground">
              {token.slice(2, -2)}
            </strong>
          )
        }
        const match = token.match(LINK_RE)
        if (match) {
          const [, label, href, extFlag] = match
          const external = shouldOpenNewTab(href, Boolean(extFlag))
          if (external) {
            return (
              <a
                key={idx}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-baseline gap-1 font-medium text-dashboard-primary underline decoration-dashboard-primary/40 underline-offset-2 transition hover:decoration-dashboard-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
              >
                <span>{label}</span>
                <ExternalLink aria-hidden="true" className="inline size-3.5 shrink-0 translate-y-[1px]" />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            )
          }
          return (
            <Link
              key={idx}
              href={href}
              className="font-medium text-dashboard-primary underline decoration-dashboard-primary/40 underline-offset-2 transition hover:decoration-dashboard-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
            >
              {label}
            </Link>
          )
        }
        return <Fragment key={idx}>{token}</Fragment>
      })}
    </>
  )
}

export function formatVerifiedDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  if (!year || !month || !day) return iso
  return new Date(year, month - 1, day).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function detectDeviceClass(): 'mobile' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop'
  return window.innerWidth < 768 ? 'mobile' : 'desktop'
}
