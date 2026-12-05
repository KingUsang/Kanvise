import type { ReactNode } from 'react'

/** **bold** spans inside one line of Kavi's answer. Everything else is plain text. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) =>
    part.startsWith('**') && part.endsWith('**')
      ? <strong key={index} className="font-medium">{part.slice(2, -2)}</strong>
      : part,
  )
}

type Block = { kind: 'p'; lines: string[] } | { kind: 'ul'; items: string[] } | { kind: 'h'; text: string }

function blocksOf(answer: string): Block[] {
  const blocks: Block[] = []
  for (const raw of answer.replace(/\r/g, '').split('\n')) {
    const line = raw.trim()
    const last = blocks[blocks.length - 1]
    if (!line) { blocks.push({ kind: 'p', lines: [] }); continue }
    const bullet = /^([-•*]|\d+[.)])\s+(.*)$/.exec(line)
    if (bullet) {
      if (last?.kind === 'ul') last.items.push(bullet[2])
      else blocks.push({ kind: 'ul', items: [bullet[2]] })
      continue
    }
    const heading = /^#{1,4}\s+(.*)$/.exec(line) ?? /^\*\*([^*]+)\*\*:?$/.exec(line)
    if (heading) { blocks.push({ kind: 'h', text: heading[1] }); continue }
    if (last?.kind === 'p') last.lines.push(line)
    else blocks.push({ kind: 'p', lines: [line] })
  }
  return blocks.filter((block) => block.kind !== 'p' || block.lines.length > 0)
}

/**
 * Kavi's answer as readable text: paragraphs, bullet lists, short headings
 * and bold, never raw markdown symbols. No HTML from the model is rendered.
 */
export function KaviAnswerText({ answer, className = '' }: { answer: string; className?: string }) {
  return (
    <div className={`space-y-2.5 text-dashboard-small leading-6 text-dashboard-foreground ${className}`.trim()}>
      {blocksOf(answer).map((block, index) => {
        if (block.kind === 'h') return <p key={index} className="pt-1 font-medium">{inline(block.text)}</p>
        if (block.kind === 'ul') {
          return (
            <ul key={index} className="list-disc space-y-1 pl-5 marker:text-dashboard-muted">
              {block.items.map((item, itemIndex) => <li key={itemIndex}>{inline(item)}</li>)}
            </ul>
          )
        }
        return <p key={index}>{inline(block.lines.join(' '))}</p>
      })}
    </div>
  )
}
