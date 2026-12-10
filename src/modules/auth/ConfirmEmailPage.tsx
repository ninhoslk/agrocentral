import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Loader2, MailWarning } from 'lucide-react'
import type { EmailOtpType } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { supabase } from '@/services/supabase/client'
import { toUserMessage } from '@/lib/errors'
import { Button, FieldWrap, Input } from '@/components/ui/primitives'
import { AuthShell } from './AuthPages'

export const PENDING_INVITE_KEY = 'agro.pendingInvite'
export const confirmRedirectUrl = () => `${window.location.origin}/auth/confirmar`

/** Para onde ir depois de confirmar: convite pendente, `next` interno ou onboarding. */
function destination(next: string | null) {
  let invite: string | null = null
  try { invite = localStorage.getItem(PENDING_INVITE_KEY); localStorage.removeItem(PENDING_INVITE_KEY) } catch { /* sem armazenamento */ }
  if (invite) return `/convite/${invite}`
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/onboarding'
}

function friendly(msg: string) {
  if (/expired|invalid|not found|already been used|code verifier/i.test(msg)) return 'Este link de confirmação expirou, já foi usado ou foi aberto em outro navegador. Peça um novo e-mail abaixo.'
  return toUserMessage({ message: msg })
}

export function ResendConfirmation({ initialEmail = '' }: { initialEmail?: string }) {
  const [email, setEmail] = useState(initialEmail)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const send = async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { toast.error('Informe um e-mail válido.'); return }
    setBusy(true)
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim().toLowerCase(), options: { emailRedirectTo: confirmRedirectUrl() } })
    setBusy(false)
    if (error) { toast.error(toUserMessage(error)); return }
    setSent(true)
    toast.success('Novo e-mail de confirmação enviado.')
  }
  return (
    <div className="space-y-3">
      <FieldWrap label="Seu e-mail" htmlFor="resend_email"><Input id="resend_email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></FieldWrap>
      <Button className="w-full" variant={sent ? 'outline' : undefined} loading={busy} onClick={() => void send()}>{sent ? 'Reenviar novamente' : 'Enviar novo e-mail de confirmação'}</Button>
      {sent && <p className="text-xs text-muted">Confira a caixa de entrada e o spam. O link vale por tempo limitado.</p>}
    </div>
  )
}

/**
 * Conclusão do cadastro. Aceita os dois formatos do Supabase:
 *  - ?token_hash=…&type=email (template recomendado; funciona mesmo abrindo o e-mail em outro aparelho)
 *  - ?code=… (fluxo PKCE; troca o código pela sessão)
 */
export function ConfirmEmailPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading')
  const [error, setError] = useState('')
  const ran = useRef(false)

  useEffect(() => {
    if (ran.current) return
    ran.current = true
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const errDesc = params.get('error_description') ?? hash.get('error_description')
    const tokenHash = params.get('token_hash')
    const code = params.get('code')
    const next = params.get('next')
    void (async () => {
      try {
        if (errDesc) throw new Error(errDesc)
        if (tokenHash) {
          const { error: e } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: (params.get('type') ?? 'email') as EmailOtpType })
          if (e) throw e
        } else if (code) {
          // o cliente pode já ter trocado o código ao carregar (detectSessionInUrl)
          const { data } = await supabase.auth.getSession()
          if (!data.session) {
            const { error: e } = await supabase.auth.exchangeCodeForSession(code)
            if (e) throw e
          }
        } else {
          const { data } = await supabase.auth.getSession()
          if (!data.session) throw new Error('Link de confirmação incompleto.')
        }
        window.history.replaceState(null, '', '/auth/confirmar')
        setState('ok')
        setTimeout(() => navigate(destination(next), { replace: true }), 1800)
      } catch (e) {
        setError(friendly((e as Error).message ?? ''))
        setState('error')
      }
    })()
  }, [params, navigate])

  if (state === 'loading') {
    return <AuthShell title="Confirmando seu e-mail…"><div className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" />Validando o link, só um instante.</div></AuthShell>
  }
  if (state === 'ok') {
    return (
      <AuthShell title="E-mail confirmado!">
        <div className="flex gap-3 rounded-xl border border-ok/30 bg-ok/10 p-4 text-sm">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-ok" />
          <p>Sua conta está ativa. Estamos levando você para o AgroCentral…</p>
        </div>
        <Button className="mt-4 w-full" onClick={() => navigate(destination(params.get('next')), { replace: true })}>Entrar agora</Button>
      </AuthShell>
    )
  }
  return (
    <AuthShell title="Não foi possível confirmar" footer={<Link className="text-brand-700 underline" to="/entrar">Voltar para o login</Link>}>
      <div className="mb-5 flex gap-3 rounded-xl border border-warn/40 bg-warn/10 p-4 text-sm">
        <MailWarning className="h-5 w-5 shrink-0 text-warn" />
        <p>{error} Se você já confirmou antes, basta <Link to="/entrar" className="underline">entrar</Link>.</p>
      </div>
      <ResendConfirmation />
    </AuthShell>
  )
}
