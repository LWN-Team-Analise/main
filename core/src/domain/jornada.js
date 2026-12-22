/* ============================================================
   A JORNADA DO CLIENTE (atualizacao 92)

   O que a Excelencia > Jornada do Cliente, a pagina publica de rastreio
   (/core/rastreio) e a API (server/jornada.js) dividem: a conta da
   jornada, o numero do processo e os contatos da LWN.

   A jornada e contada pelas ETAPAS do roteiro da obra: cada etapa tem os
   checks que contam (o servidor ja tirou os que nao contam), e ela termina
   quando todos foram marcados — no dia do ultimo. A etapa atual e a
   primeira que ainda nao terminou. O % e o dos checks marcados sobre o
   total, como a barra do quadro. Os eventos sao o que o cliente ve, do
   mais novo para o mais antigo: a obra cadastrada, cada etapa terminada e,
   no fim, a obra concluida ou descontinuada. Nome de pessoa e de check nao
   entram: so as etapas.
   ============================================================ */

export const SITUACOES_DA_JORNADA = {
  em_andamento: { rotulo: 'Em andamento', tom: 'azul' },
  concluida: { rotulo: 'Concluída', tom: 'verde' },
  descontinuada: { rotulo: 'Descontinuada', tom: 'cinza' },
}

/* o numero do processo: XXXX-XXXX, sem 0, O, 1 e I (que se confundem) */
const LETRAS_DO_PROCESSO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export const PROCESSO_VALIDO = /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/

/**
 * O que a pessoa digitou no formato do processo: maiusculo, sem espaco, com
 * o traco no meio. Letra que nao existe no numero (0, O, 1, I) e o que passa
 * de 8 ficam de fora. '7kq3 m9xp' -> '7KQ3-M9XP'.
 */
export function processoDigitado(texto) {
  const letras = String(texto ?? '')
    .toUpperCase()
    .split('')
    .filter((c) => LETRAS_DO_PROCESSO.includes(c))
    .join('')
    .slice(0, 8)
  return letras.length > 4 ? `${letras.slice(0, 4)}-${letras.slice(4)}` : letras
}

/* os contatos da LWN no rodape do rastreio. Os mesmos do site
   (src/data/site.js, fora do Atmosfera): mudou la, muda aqui. */
export const CONTATOS_DA_LWN = {
  empresa: 'LWN Engenharia',
  telefone: '+55 11 4116-9210',
  telefoneLink: 'tel:+551141169210',
  whatsapp: 'https://wa.me/551141169210',
  email: 'contato@lwnengenharia.com.br',
  site: 'https://lwnengenharia.com.br/',
}

const maior = (datas) => datas.filter(Boolean).sort().at(-1) ?? null

/** "2° Etapa · Planejamento" (sem subtitulo, so o nome). */
export const rotuloDaEtapa = (e) => (e ? [e.nome, e.descricao].filter(Boolean).join(' · ') : '')

/**
 * A jornada de uma obra. `obra`: { criadoEm, concluidaEm, cancelada };
 * `etapas`: [{ nome, descricao, ordem, checks: [{ conta, feitoEm }] }] na
 * ordem do roteiro. A descricao e o subtitulo que a etapa tem no roteiro
 * ("Comercial", "Planejamento"...). Devolve { situacao, pct, etapaAtual,
 * etapas, eventos }.
 */
export function montarJornada(obra, etapas) {
  const comTrabalho = (etapas ?? [])
    .map((e) => ({ ...e, contados: (e.checks ?? []).filter((k) => k.conta) }))
    .filter((e) => e.contados.length > 0)
  const total = comTrabalho.reduce((n, e) => n + e.contados.length, 0)
  const feitos = comTrabalho.reduce((n, e) => n + e.contados.filter((k) => k.feitoEm).length, 0)

  const situacao = obra.cancelada ? 'descontinuada' : obra.concluidaEm ? 'concluida' : 'em_andamento'
  let atualAchada = false
  const lista = comTrabalho.map((e, i) => {
    const marcados = e.contados.filter((k) => k.feitoEm)
    const completa = marcados.length === e.contados.length
    let estado = completa ? 'concluida' : 'a_seguir'
    if (!completa && !atualAchada && situacao === 'em_andamento') {
      estado = 'atual'
      atualAchada = true
    }
    /* a obra encerrada pelo botao fecha todas as etapas */
    if (situacao === 'concluida') estado = 'concluida'
    return {
      numero: i + 1,
      nome: e.nome,
      descricao: String(e.descricao ?? '').trim(),
      estado,
      pct: Math.round((marcados.length / e.contados.length) * 100),
      concluidaEm: completa ? maior(marcados.map((k) => k.feitoEm)) : null,
    }
  })

  const pct = situacao === 'concluida' ? 100 : total ? Math.round((feitos / total) * 100) : 0
  const atual = lista.find((e) => e.estado === 'atual') ?? null

  const eventos = []
  if (obra.criadoEm) eventos.push({ quando: obra.criadoEm, texto: 'Obra cadastrada na LWN', tipo: 'inicio' })
  for (const e of lista) {
    if (e.concluidaEm) eventos.push({ quando: e.concluidaEm, texto: `${e.nome} concluída`, detalhe: e.descricao, tipo: 'etapa' })
  }
  if (situacao === 'concluida') eventos.push({ quando: obra.concluidaEm, texto: 'Obra concluída', tipo: 'fim' })
  if (situacao === 'descontinuada') eventos.push({ quando: obra.concluidaEm, texto: 'Obra descontinuada', tipo: 'fim' })
  /* do mais novo para o mais antigo; no mesmo instante, o que veio depois na jornada fica em cima */
  const ordenados = eventos
    .map((ev, i) => ({ ...ev, i }))
    .sort((a, b) => String(b.quando ?? '').localeCompare(String(a.quando ?? '')) || b.i - a.i)
    .map(({ i, ...ev }) => ev)

  return {
    situacao,
    pct,
    etapaAtual: atual ? { numero: atual.numero, nome: atual.nome, descricao: atual.descricao, pct: atual.pct } : null,
    etapas: lista,
    eventos: ordenados,
    atualizadaEm: maior(eventos.map((ev) => ev.quando)),
  }
}
