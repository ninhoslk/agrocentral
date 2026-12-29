import { supabase } from '@/services/supabase/client'
import type { TablesInsert } from '@/types/database'

export const DOC_MAX_BYTES = 20 * 1024 * 1024
const BY_EXT: Record<string, string> = { kml: 'application/vnd.google-earth.kml+xml', kmz: 'application/vnd.google-earth.kmz', geojson: 'application/geo+json', csv: 'text/csv', xml: 'text/xml', pdf: 'application/pdf' }
export const guessMime = (f: File) => f.type || BY_EXT[f.name.split('.').pop()?.toLowerCase() ?? ''] || 'application/octet-stream'

/** Envia o arquivo ao repositório privado e cria o cadastro. Se o cadastro falhar, o arquivo é removido. */
export async function uploadDocument(orgId: string, file: File, meta: Partial<TablesInsert<'documents'>>): Promise<string> {
  if (file.size > DOC_MAX_BYTES) throw new Error('Arquivo maior que 20 MB')
  const safe = file.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80)
  const path = `${orgId}/${crypto.randomUUID()}-${safe}`
  const mime = guessMime(file)
  const up = await supabase.storage.from('documents').upload(path, file, { contentType: mime, upsert: false })
  if (up.error) throw up.error
  const { data, error } = await supabase.from('documents')
    .insert({ name: file.name.slice(0, 200), doc_type: 'outro', ...meta, organization_id: orgId, storage_path: path, mime_type: mime, size_bytes: file.size } as never).select('id').single()
  if (error) { await supabase.storage.from('documents').remove([path]); throw error }
  return data.id
}

/** Abre o documento por link temporário (60 s). */
export async function openDocument(id: string, download = false) {
  // a aba é aberta antes da consulta para o navegador não bloquear como pop-up
  const win = window.open('', '_blank')
  try {
    const { data: d, error } = await supabase.from('documents').select('name, storage_path').eq('id', id).single()
    if (error) throw error
    const s = await supabase.storage.from('documents').createSignedUrl(d.storage_path, 60, download ? { download: d.name } : undefined)
    if (s.error) throw s.error
    if (win) { win.opener = null; win.location.href = s.data.signedUrl } else window.location.assign(s.data.signedUrl)
  } catch (e) { win?.close(); throw e }
}

/** Desfaz um envio cujo registro principal não pôde ser salvo. */
export async function discardDocument(id: string) {
  const { data } = await supabase.from('documents').select('storage_path').eq('id', id).maybeSingle()
  await supabase.from('documents').delete().eq('id', id)
  if (data) await supabase.storage.from('documents').remove([data.storage_path])
}
