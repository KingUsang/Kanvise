'use client'

import type { ReactNode } from 'react'
import { createContext, useContext, useState, useSyncExternalStore } from 'react'
import { Sheet } from '@/components/ui/sheet'
import { Tooltip } from '@/components/ui/tooltip'

/** From this width the Lesson tools panel sits beside the room (07 CR-03). Below it, tools open from a button above the room. */
export const DOCK_QUERY = '(min-width: 1024px)'
/** From this width the drawer opens from the side (tablet); below it, from the bottom (phone). */
export const SIDE_DRAWER_QUERY = '(min-width: 640px)'
export const TOOLS_PANEL_WIDTH_PX = 320

const ROOM_CONTAINMENT_CSS = `
html:has([data-classroom-layout]),
html:has([data-classroom-layout]) body {
  height: 100dvh !important;
  max-height: 100dvh !important;
  overflow: hidden !important;
}
[data-classroom-room] #plugNmeet-app {
  height: 100%;
  width: 100%;
  overflow: hidden;
}
[data-classroom-room] #plugNmeet-app .h-screen,
[data-classroom-room] #plugNmeet-app .h-dvh,
[data-classroom-room] #plugNmeet-app .min-h-screen {
  height: 100% !important;
  min-height: 0 !important;
  max-height: 100% !important;
}
html.dark:has([data-classroom-layout]) {
  color-scheme: dark;
}
html.dark:has([data-classroom-layout]) [role="complementary"],
html.dark:has([data-classroom-layout]) [data-layout^="sheet-"] > div {
  scrollbar-color: #4a4590 #14112e;
}
html.dark:has([data-classroom-layout]) [data-layout^="sheet-"],
html.dark:has([data-classroom-layout]) [data-layout^="sheet-"] > header {
  background-color: #14112e !important;
  border-color: #3a3580 !important;
  color: #ece9fb !important;
}
`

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
      <div data-classroom-layout="bare" className="grid h-[100dvh] w-full grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
        <style>{ROOM_CONTAINMENT_CSS}</style>
        {bar}
        <div key="room" data-classroom-room style={{ transform: 'translateZ(0)' }} className="relative h-full min-h-0 min-w-0 overflow-hidden">{children}</div>
      </div>
    )
  }
  const mode: LayoutMode = wide ? 'docked' : 'drawer'

  return (
    <ToolsLayoutContext.Provider value={{ mode, collapse: mode === 'docked' ? () => setCollapsed(true) : null }}>
    <div
      data-classroom-layout={mode}
      style={mode === 'docked' ? { gridTemplateColumns: collapsed ? '44px minmax(0, 1fr)' : `${TOOLS_PANEL_WIDTH_PX}px minmax(0, 1fr)` } : undefined}
      className={mode === 'docked'
        ? 'grid h-[100dvh] w-full overflow-hidden transition-[grid-template-columns] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'
        : 'grid h-[100dvh] w-full grid-rows-[3rem_minmax(0,1fr)] overflow-hidden'}
    >
      <style>{ROOM_CONTAINMENT_CSS}</style>
      {mode === 'docked' ? (
        <section
          key="dock"
          role="complementary"
          aria-label="Lesson tools"
          hidden={collapsed}
          className="animate-dashboard-step-back h-full min-h-0 overflow-y-auto border-r border-[#e5e1dd] bg-[#fbf9f8] p-4 font-sans text-[#27242d] dark:border-[#3a3580] dark:bg-[#14112e] dark:text-[#ece9fb]"
        >
          {tools}
        </section>
      ) : (
        <div key="bar" className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#e5e1dd] bg-white px-3 font-sans dark:border-[#3a3580] dark:bg-[#1b1840]">
          <div className="inline-flex min-w-0 items-center gap-2">
            <img src="/kanvise_logo_small_blue.png" alt="" width={28} height={28} className="h-7 w-7 shrink-0 rounded-md bg-white object-contain p-0.5" />
            <span className="truncate text-sm font-semibold tracking-tight text-[#180d62] dark:text-white">Kanvise</span>
          </div>
          <button
            type="button"
            onClick={() => onToolsOpenChange(true)}
            aria-haspopup="dialog"
            aria-expanded={toolsOpen}
            className="dashboard-press inline-flex min-h-11 min-w-11 shrink-0 items-center gap-2 rounded-lg bg-[#312783] px-3.5 text-sm font-semibold text-white hover:bg-[#3a2f95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#312783] dark:bg-[#5b4fd6] dark:hover:bg-[#6b60e0] dark:focus-visible:outline-[#a9a2f0]"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">tune</span>
            Lesson tools
          </button>
        </div>
      )}
      {mode === 'docked' && collapsed ? (
        <Tooltip content="Show Lesson tools" side="right" describes={false} className="h-full">
          <button
            key="tab" type="button" onClick={() => setCollapsed(false)} aria-label="Show Lesson tools" aria-expanded={false}
            className="dashboard-press animate-dashboard-step-back flex h-full min-h-11 w-11 shrink-0 flex-col items-center gap-2 border-r border-[#e5e1dd] bg-[#fbf9f8] pt-3 text-[#180d62] hover:bg-[#f2f0f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#312783] dark:border-[#3a3580] dark:bg-[#1b1840] dark:text-white dark:hover:bg-[#26225a] dark:focus-visible:outline-[#a9a2f0]"
          >
            <span className="material-symbols-outlined text-xl" aria-hidden="true">chevron_right</span>
            <span className="rotate-180 text-[11px] font-semibold tracking-wide [writing-mode:vertical-rl]">Tools</span>
          </button>
        </Tooltip>
      ) : null}
      {/* The transform makes this cell the containing block for PlugNMeet's fixed-position
          parts, so they stay inside the room area instead of covering the tools. */}
      <div
        key="room"
        data-classroom-room
        style={{ transform: 'translateZ(0)' }}
        className="relative h-full min-h-0 min-w-0 overflow-hidden"
      >
        {children}
      </div>
      {mode === 'drawer' ? (
        <Sheet open={toolsOpen} onClose={() => onToolsOpenChange(false)} title="Lesson tools" hideTitle side={sideDrawer ? 'right' : 'bottom'}>
          <div className="-m-4 min-h-full bg-[#fbf9f8] p-4 font-sans text-[#27242d] dark:bg-[#14112e] dark:text-[#ece9fb]">
            {tools}
          </div>
        </Sheet>
      ) : null}
    </div>
    </ToolsLayoutContext.Provider>
  )
}
