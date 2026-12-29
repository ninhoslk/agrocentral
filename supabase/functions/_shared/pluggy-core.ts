/** Tradução dos estados e movimentos da Pluggy. Sem rede, para poder testar. */
export function connectionStatus(status?: string, execution?: string) {
  if (status === 'UPDATED') return 'conectado'
  if (status === 'UPDATING' || status === 'MERGING') return 'atualizando'
  if (status === 'LOGIN_ERROR' || status === 'WAITING_USER_INPUT' || status === 'WAITING_USER_ACTION' || execution === 'USER_AUTHORIZATION_PENDING') return 'login_necessario'
  return 'erro'
}
/** Só PAYMENT_COMPLETED conclui. Estados desconhecidos continuam aguardando: nunca viram pagamento feito. */
export function paymentState(status?: string): 'concluido' | 'falhou' | 'aguardando' {
  if (status === 'PAYMENT_COMPLETED') return 'concluido'
  if (['CONSENT_REJECTED', 'PAYMENT_REJECTED', 'ERROR', 'CANCELED', 'EXPIRED', 'PAYMENT_TIMEOUT'].includes(status ?? '')) return 'falhou'
  return 'aguardando'
}
interface Tx { id: string; date: string; amount: number; amountInAccountCurrency?: number | null; type?: 'DEBIT' | 'CREDIT'; description?: string; descriptionRaw?: string | null; status?: string }
/** Movimentos lançados (pendentes ficam de fora) com o sinal certo: saída negativa, entrada positiva. */
export function bankRows(rows: Tx[], card = false) {
  return rows.filter((t) => t.status !== 'PENDING').map((t) => {
    const v = Math.abs(Number(t.amountInAccountCurrency ?? t.amount))
    const out = t.type ? t.type === 'DEBIT' : card ? t.amount > 0 : t.amount < 0
    return { date: t.date.slice(0, 10), amount: out ? -v : v, description: t.descriptionRaw || t.description || 'Sem descrição', fitid: t.id }
  }).filter((r) => r.amount !== 0)
}
