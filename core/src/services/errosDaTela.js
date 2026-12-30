/* ============================================================
   O QUE QUEBROU NA TELA (atualizacao 97)

   Conta ao servidor (POST /api/saude/erro) o erro que o codigo da tela nao
   esperava: o que a Barreira segurou e o que escapou para a janela. Quem
   cuida do site ve na Saúde do Site e recebe no sino.

   Nao conta o que nao e defeito: a recusa da API (ja aparece na tela, com
   `status`), a falta de internet e o que vem de extensao do navegador.

   Vai por fetch direto, e nao pelo api.js: contar um erro nao pode derrubar a
   sessao, entrar na fila do app sem internet nem gerar outro erro.
   ============================================================ */

import { nomeDaTela } from '@/domain/busca'

const POR_ABERTURA = 8
const contados = new Set()

const SEM_INTERESSE = [
  /ResizeObserver loop/,
  /^Script error\.?$/,
  /Failed to fetch|Load failed|NetworkError|network error/i,
  /dynamically imported module|Importing a module script failed|error loading dynamically/i,
]
const DE_FORA = /(chrome|moz|safari(-web)?)-extension:/

/** Conta um erro, uma vez por abertura da pagina. */
export function contarErro(erro, pilhaDoReact = '') {
  try {
    const mensagem = String(erro?.message ?? erro ?? '').trim()
    const pilha = String(erro?.stack ?? '')
    if (!mensagem || erro?.status || ['AbortError', 'SemServidor', 'SemRede'].includes(erro?.name)) return
    if (SEM_INTERESSE.some((r) => r.test(mensagem)) || DE_FORA.test(pilha)) return
    /* so o caminho: o que vem depois do "?" pode ter dado de alguem */
    const caminho = window.location.pathname
    const tela = nomeDaTela(caminho)
    const qual = `${tela}\n${mensagem}`
    if (contados.has(qual) || contados.size >= POR_ABERTURA) return
    contados.add(qual)
    const detalhe = [caminho, pilha, pilhaDoReact && `Componentes:${pilhaDoReact}`].filter(Boolean).join('\n\n')
    fetch('/api/saude/erro', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tela, mensagem: mensagem.slice(0, 500), detalhe: detalhe.slice(0, 6000) }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* contar o erro nao pode virar outro erro */
  }
}

/** O que escapou de tudo: chega a janela. */
export function ouvirErrosDaTela() {
  window.addEventListener('error', (evento) => {
    /* sem `error`: a imagem que nao abriu, o script de outro endereco */
    if (evento.error) contarErro(evento.error)
  })
  window.addEventListener('unhandledrejection', (evento) => contarErro(evento.reason))
}
