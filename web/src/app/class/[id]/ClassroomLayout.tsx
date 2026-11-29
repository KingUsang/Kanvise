'use client'

import type { ReactNode } from 'react'
import { createContext, useContext, useState, useSyncExternalStore } from 'react'
import { Sheet } from '@/components/ui/sheet'

/** From this width the Lesson tools panel sits beside the room (07 CR-03). Below it, tools open from a button above the room. */
export const DOCK_QUERY = '(min-width: 1024px)'
/** From this width the drawer opens from the side (tablet); below it, from the bottom (phone). */
export const SIDE_DRAWER_QUERY = '(min-width: 640px)'
export const TOOLS_PANEL_WIDTH_PX = 320
const TOOLS_BAR_HEIGHT = '3rem'

function useMatches(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => undefined
      const list = window.matchMedia(query)
      list.addEventListener('change', notify)
      return () => list.removeEventListener('change', notify)
    },
    () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false),
    () => false,
  )
}

export type LayoutMode = 'bare' | 'docked' | 'drawer'

/** What the tools content may ask of the layout. `collapse` exists only when the tools are docked (CR-03 header). */
export const ToolsLayoutContext = createContext<{ mode: LayoutMode; collapse: (() => void) | null }>({ mode: 'bare', collapse: null })
export const useToolsLayout = () => useContext(ToolsLayoutContext)

/**
 * Puts the Lesson tools beside the PlugNMeet room.
 * - No tools (students): the room alone, exactly as PlugNMeet expects.
 * - Wide screens: tools docked at 320px, room fills the rest.
 * - Narrow screens: a Lesson tools button above the room opens the same tools in a sheet.
 * The room's own element never moves in the tree, so resizing or starting the lesson does not reload it.
 */
export default function ClassroomLayout({ tools, toolsOpen, onToolsOpenChange, bar = null, children }: {
  tools: ReactNode | null
  /** A slim Kanvise bar above the room, for students (07 CR-04). Ignored when there are tools. */
  bar?: ReactNode
  toolsOpen: boolean
  onToolsOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  const wide = useMatches(DOCK_QUERY)
  const sideDrawer = useMatches(SIDE_DRAWER_QUERY)
  const [collapsed, setCollapsed] = useState(false)
  if (!tools) {
    if (!bar) return <>{children}</>
    return (
      <div data-classroom-layout="bare" className="flex h-[100dvh] w-full flex-col">
        {bar}
        <div key="room" data-classroom-room style={{ transform: 'translateZ(0)' }} className="relative min-h-0 min-w-0 flex-1">{children}</div>
      </div>
    )
  }
  const mode: LayoutMode = wide ? 'docked' : 'drawer'

  return (
    <ToolsLayoutContext.Provider value={{ mode, collapse: mode === 'docked' ? () => setCollapsed(true) : null }}>
    <div data-classroom-layout={mode} className={mode === 'docked' ? 'flex h-[100dvh] w-full' : 'flex h-[100dvh] w-full flex-col'}>
      {mode === 'docked' ? (
        <aside
          key="dock"
          aria-label="Lesson tools"
          style={{ width: TOOLS_PANEL_WIDTH_PX }}
          hidden={collapsed}
          className="h-full shrink-0 overflow-y-auto border-r border-[#e5e1dd] bg-[#fbf9f8] p-4 font-sans text-[#27242d]"
        >
          {tools}
        </aside>
      ) : (
        <div key="bar" style={{ height: TOOLS_BAR_HEIGHT }} className="flex shrink-0 items-center justify-between gap-2 border-b border-[#3a3580] bg-[#1b1840] px-3 font-sans">
          <button
            type="button"
            onClick={() => onToolsOpenChange(true)}
            aria-haspopup="dialog"
            className="inline-flex min-h-11 min-w-11 items-center gap-2 rounded-lg bg-[#312783] px-4 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9a2f0]"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">tune</span>
            Lesson tools
          </button>
        </div>
      )}
      {mode === 'docked' && collapsed ? (
        <button
          key="tab" type="button" onClick={() => setCollapsed(false)} aria-label="Show Lesson tools"
          className="flex h-full min-h-11 w-11 shrink-0 items-start justify-center border-r border-[#3a3580] bg-[#1b1840] pt-3 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#a9a2f0]"
        ><span className="material-symbols-outlined text-xl" aria-hidden="true">chevron_right</span></button>
      ) : null}
      {/* The transform makes this cell the containing block for PlugNMeet's fixed-position
          parts, so they stay inside the room area instead of covering the tools. */}
      <div
        key="room"
        data-classroom-room
        style={{ transform: 'translateZ(0)' }}
        className="relative h-full min-h-0 min-w-0 flex-1"
      >
        {children}
      </div>
      {mode === 'drawer' ? (
        <Sheet open={toolsOpen} onClose={() => onToolsOpenChange(false)} title="Lesson tools" side={sideDrawer ? 'right' : 'bottom'}>
          {tools}
        </Sheet>
      ) : null}
    </div>
    </ToolsLayoutContext.Provider>
  )
}
