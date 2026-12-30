import { Fragment, useEffect, useRef, useState } from 'react'
import { Bot, Loader2, RotateCcw, Send, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { CHAT_HOURS, useAIChat, useChatHistory, useResetChat, type ChatMsg } from './useAIFinance'

/** Renderiza o texto da IA com **negrito**, listas e quebras de linha (sem HTML vindo do modelo). */
export function AIText({ text }: { text: string }) {
  return (
    <div className="space-y-1 text-sm leading-relaxed">
      {text.split('\n').filter((l) => l.trim()).map((line, i) => {
        const bullet = /^\s*[-*•]\s+/.test(line)
        const parts = line.replace(/^\s*[-*•]\s+/, '').replace(/^#+\s*/, '').split(/\*\*(.+?)\*\*/g)
        return (
          <p key={i} className={cn(bullet && 'pl-3 before:-ml-3 before:mr-1.5 before:content-["•"]', /^Fonte:/i.test(line) && 'pt-1 text-[11px] text-muted')}>
            {parts.map((p, j) => (j % 2 ? <strong key={j}>{p}</strong> : <Fragment key={j}>{p}</Fragment>))}
          </p>
        )
      })}
    </div>
  )
}

export function AIChat({ suggestions, initialQuestion, compact }: { suggestions: string[]; initialQuestion?: string; compact?: boolean }) {
  const history = useChatHistory()
  const reset = useResetChat()
  // mensagens desta tela ainda não recarregadas do histórico salvo
  const [local, setLocal] = useState<ChatMsg[]>([])
  const msgs = [...(history.data ?? []), ...local]
  const setMsgs = setLocal
  // resposta sendo escrita agora
  const [live, setLive] = useState('')
  const [input, setInput] = useState('')
  const chat = useAIChat()
  const end = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const asked = useRef(false)

  const ask = (q: string) => {
    const question = q.trim()
    if (!question || chat.isPending) return
    const history = msgs.slice(-6)
    setMsgs((m) => [...m, { role: 'user', content: question }])
    setInput('')
    setLive('')
    chat.mutate({ question, history, onText: setLive }, {
      onSettled: () => setLive(''),
      onSuccess: (r) => {
        // useAIChat já acrescentou pergunta e resposta ao histórico
        if (r.text) setLocal([])
        else setMsgs((m) => [...m, { role: 'assistant', content: `⚠️ ${r.error ?? 'Sem resposta da IA.'}` }])
      },
      onError: (e) => setMsgs((m) => [...m, { role: 'assistant', content: `⚠️ ${(e as Error).message}` }]),
    })
  }
  useEffect(() => { if (initialQuestion && !asked.current && !history.isLoading) { asked.current = true; ask(initialQuestion) } })
  // ao abrir, rola só a caixa do chat até a última mensagem (sem mover a página)
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight }, [history.data?.length])
  useEffect(() => { if (live && box.current) box.current.scrollTop = box.current.scrollHeight }, [live])
  useEffect(() => { if (local.length) end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [local.length])

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-3">
      {msgs.length > 0 && (
        <div className="flex items-center justify-between text-[11px] text-muted">
          <span>Conversa das últimas {CHAT_HOURS} h</span>
          <button type="button" onClick={() => { setLocal([]); reset() }} className="inline-flex items-center gap-1 hover:text-ink"><RotateCcw className="h-3 w-3" />Nova conversa</button>
        </div>
      )}
      {msgs.length > 0 && (
        <div ref={box} className={cn('min-w-0 space-y-3 overflow-y-auto overflow-x-hidden pr-1', compact ? 'max-h-80' : 'max-h-[60vh]')} aria-live="polite">
          {msgs.map((m, i) => (
            <div key={i} className={cn('break-words rounded-2xl px-3.5 py-2.5 [overflow-wrap:anywhere]', m.role === 'user' ? 'ml-auto max-w-[85%] bg-brand-700 text-sm text-white' : 'mr-auto max-w-[95%] border border-line bg-surface')}>
              {m.role === 'user' ? m.content : <AIText text={m.content} />}
            </div>
          ))}
          {live && (
            <div className="mr-auto max-w-[95%] break-words rounded-2xl border border-line bg-surface px-3.5 py-2.5 [overflow-wrap:anywhere]">
              {/* fecha um negrito ainda incompleto para não mostrar asteriscos */}
              <AIText text={live.split('**').length % 2 ? live : `${live}**`} />
            </div>
          )}
          {chat.isPending && !live && <div className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" />Analisando seus números…</div>}
          <div ref={end} />
        </div>
      )}
      <div className="-mx-1 flex min-w-0 max-w-full gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {suggestions.map((s) => (
          <button key={s} type="button" onClick={() => ask(s)} disabled={chat.isPending}
            className="shrink-0 rounded-full border border-line bg-surface min-h-9 px-3 py-1.5 text-xs text-ink hover:border-brand-500 hover:text-brand-800 disabled:opacity-50">
            <Sparkles className="mr-1 inline h-3 w-3 text-brand-600" />{s}
          </button>
        ))}
      </div>
      <form className="flex min-w-0 gap-2" onSubmit={(e) => { e.preventDefault(); ask(input) }}>
        <div className="relative min-w-0 flex-1">
          <Bot className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-700" />
          <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={1000} placeholder="Pergunte sobre suas finanças…"
            className="h-11 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm outline-none focus:border-brand-500" aria-label="Pergunta para a AgroCentral IA" />
        </div>
        <Button type="submit" className="shrink-0" disabled={!input.trim() || chat.isPending} aria-label="Enviar"><Send className="h-4 w-4" /></Button>
      </form>
      <p className="text-[11px] text-muted">Os números são calculados pelo sistema a partir do Financeiro e do Orçamento; a IA apenas explica. Projeções são estimativas. A IA não altera lançamentos.</p>
    </div>
  )
}
