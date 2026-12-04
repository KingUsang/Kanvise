import Link from 'next/link'
import { forwardRef, useId, type ButtonHTMLAttributes, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import {
  ArrowUpRight, CalendarClock, CalendarPlus, Copy, CreditCard, Download, Loader2, Pencil, Plus, Printer,
  RotateCcw, Send, Share2, Trash2, Upload, UserPlus, type LucideIcon,
} from 'lucide-react'

/** `outline` is the redesign name for `secondary`; both render the same. */
export type ActionControlVariant = 'primary' | 'secondary' | 'outline' | 'quiet' | 'danger'
export type ActionControlSize = 'default' | 'icon'

type ActionControlStyleOptions = {
  variant?: ActionControlVariant
  size?: ActionControlSize
  fullWidthMobile?: boolean
  className?: string
}

const variantClasses: Record<ActionControlVariant, string> = {
  primary: 'bg-dashboard-primary text-white hover:bg-dashboard-primary/90',
  secondary: 'border border-dashboard-outline bg-dashboard-surface text-dashboard-foreground hover:bg-dashboard-surface-subtle',
  outline: 'border border-dashboard-outline bg-dashboard-surface text-dashboard-foreground hover:bg-dashboard-surface-subtle',
  quiet: 'text-dashboard-muted hover:bg-dashboard-surface-subtle hover:text-dashboard-foreground',
  danger: 'bg-dashboard-danger text-white hover:bg-dashboard-danger/90',
}

const sizeClasses: Record<ActionControlSize, string> = {
  default: 'min-h-11 px-4 py-2.5 text-sm',
  icon: 'h-11 min-h-11 w-11 p-0',
}

export function actionControlClassName({
  variant = 'primary',
  size = 'default',
  fullWidthMobile = false,
  className = '',
}: ActionControlStyleOptions = {}) {
  return [
    'dashboard-press inline-flex items-center justify-center gap-2 rounded-dashboard-control font-medium outline-none focus-visible:outline-2 focus-visible:outline-dashboard-focus focus-visible:outline-offset-2 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-60',
    variantClasses[variant],
    sizeClasses[size],
    fullWidthMobile ? 'w-full sm:w-auto' : '',
    className,
  ].filter(Boolean).join(' ')
}

/**
 * A small, fixed set of action words gets a matching icon before the label, so
 * the same action looks the same everywhere. Matched on the label's first word
 * (or first two for "Try again"). Pass `icon={false}` to leave it out, or your
 * own `icon` element to replace it.
 */
const ACTION_ICONS: Record<string, LucideIcon> = {
  add: Plus, create: Plus, new: Plus,
  schedule: CalendarPlus, reschedule: CalendarClock,
  invite: UserPlus, send: Send, resend: Send,
  upload: Upload, download: Download, export: Download,
  pay: CreditCard, open: ArrowUpRight, edit: Pencil,
  share: Share2, copy: Copy, duplicate: Copy, print: Printer,
  'try again': RotateCcw, delete: Trash2,
}

export function actionIconFor(label: ReactNode): LucideIcon | null {
  if (typeof label !== 'string') return null
  const words = label.trim().toLowerCase().split(/\s+/)
  return ACTION_ICONS[words.slice(0, 2).join(' ')] ?? ACTION_ICONS[words[0]] ?? null
}

function leadingIcon(children: ReactNode, icon: ReactNode | false | undefined, size: ActionControlSize | undefined) {
  if (icon === false || size === 'icon') return null
  if (icon) return icon
  const Icon = actionIconFor(children)
  return Icon ? <Icon aria-hidden="true" className="size-4 shrink-0" /> : null
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & ActionControlStyleOptions & {
  pending?: boolean
  pendingLabel?: ReactNode
  /**
   * Why the button is disabled, shown as text under the button and linked
   * with aria-describedby (SH-12, SH-13). Setting it disables the button.
   */
  disabledReason?: ReactNode
  /** Icon before the label. Defaults to the action icon for common labels; false for none. */
  icon?: ReactNode | false
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    children,
    className,
    disabled,
    disabledReason,
    fullWidthMobile,
    icon,
    pending = false,
    pendingLabel,
    size,
    type = 'button',
    variant,
    'aria-describedby': describedBy,
    ...props
  },
  ref,
) {
  const reasonId = useId()
  const hasReason = disabledReason !== undefined && disabledReason !== null && disabledReason !== false
  const button = (
    <button
      {...props}
      ref={ref}
      type={type}
      disabled={disabled || pending || hasReason}
      aria-busy={pending || undefined}
      aria-describedby={[describedBy, hasReason ? reasonId : undefined].filter(Boolean).join(' ') || undefined}
      className={actionControlClassName({ variant, size, fullWidthMobile, className })}
    >
      {pending ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : leadingIcon(children, icon, size)}
      {pending ? (pendingLabel ?? children) : children}
    </button>
  )
  if (!hasReason) return button
  return (
    <span className={`inline-flex max-w-full flex-col items-start gap-1 ${fullWidthMobile ? 'w-full sm:w-auto' : ''}`.trim()}>
      {button}
      <span id={reasonId} className="text-dashboard-secondary text-dashboard-muted">{disabledReason}</span>
    </span>
  )
})

type LinkProps = Omit<ComponentPropsWithoutRef<typeof Link>, 'className' | 'children'> & {
  children: ReactNode
} & ActionControlStyleOptions & { icon?: ReactNode | false }

export const LinkButton = forwardRef<HTMLAnchorElement, LinkProps>(function LinkButton(
  { children, className, fullWidthMobile, icon, size, variant, ...props },
  ref,
) {
  return (
    <Link
      {...props}
      ref={ref}
      className={actionControlClassName({ variant, size, fullWidthMobile, className })}
    >
      {leadingIcon(children, icon, size)}
      {children}
    </Link>
  )
})

export type IconButtonProps = Omit<ButtonProps, 'children' | 'size'> & {
  label: string
  children: ReactNode
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { children, label, ...props },
  ref,
) {
  return (
    <Button {...props} ref={ref} size="icon" aria-label={label}>
      {children}
    </Button>
  )
})
