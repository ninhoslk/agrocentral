/**
 * Links de confirmação do Supabase podem chegar em "/" (ex.: Site URL antiga) com ?code=, ?token_hash= ou #error=.
 * Antes de qualquer outra coisa, leva esses retornos para /auth/confirmar, que conclui o cadastro
 * e mostra sucesso ou erro com opção de reenviar. Recuperação de senha segue para /redefinir-senha.
 */
const { pathname, search, hash } = window.location
const params = new URLSearchParams(search)
const hashParams = new URLSearchParams(hash.replace(/^#/, ''))
const isAuthReturn = params.has('code') || params.has('token_hash') || params.has('error_description') || hashParams.has('error_description')
const handled = ['/auth/confirmar', '/redefinir-senha', '/convite'].some((p) => pathname.startsWith(p))
if (isAuthReturn && !handled) {
  const isRecovery = params.get('type') === 'recovery' || hashParams.get('type') === 'recovery'
  window.history.replaceState(null, '', `${isRecovery ? '/redefinir-senha' : '/auth/confirmar'}${search}${hash}`)
}
export {}
