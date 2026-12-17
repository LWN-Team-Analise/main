import { useEffect, useState } from 'react'

/* ------------------------------------------------------------
   As notificacoes do site, repartidas entre o sino e o menu

   Quem le o servidor e o sino (Notificacoes, no AppShell): a cada minuto,
   ao trocar de tela e ao voltar a aba. Aqui fica a ultima leitura, para o
   menu mostrar o numero vermelho de cada aba sem ler o banco de novo — e
   para a tela nova ja nascer com o numero, sem piscar.

   { total, porTipo: { treinamento: 2, ... }, notificacoes: [...] }
   ------------------------------------------------------------ */

let atual = { total: 0, porTipo: {}, notificacoes: [] }
const ouvintes = new Set()
let recarregar = null

/** O sino publica cada leitura. */
export function publicarNovidades(leitura) {
  atual = { total: 0, porTipo: {}, notificacoes: [], ...leitura }
  ouvintes.forEach((avisar) => avisar(atual))
}

/** O sino diz como ler de novo (ver `pedirNovidades`). */
export function definirRecarga(funcao) {
  recarregar = funcao
}

/** Le de novo agora: a tela que acabou de concluir algo nao espera o minuto. */
export function pedirNovidades() {
  recarregar?.()
}

/** A ultima leitura, atualizada a cada nova. */
export function useNovidades() {
  const [valor, setValor] = useState(atual)
  useEffect(() => {
    ouvintes.add(setValor)
    setValor(atual)
    return () => {
      ouvintes.delete(setValor)
    }
  }, [])
  return valor
}

/* qual tipo de notificacao pendente acende o numero de cada aba do menu */
const TIPO_DA_ABA = {
  treinamentos: 'treinamento',
  'minhas-tarefas': 'tarefa_qualidade',
  /* a Excelencia perguntou algo, ou falta dar a nota */
  solicitacoes: 'solicitacao',
  /* as que esperam aprovacao na Central */
  demandas: 'demanda_nova',
}

/** Ha notificacao pendente deste tipo? Muda (e redesenha) so quando a resposta muda. */
export function useTemPendencia(tipo) {
  const [tem, setTem] = useState(() => Number(atual.porTipo?.[tipo] ?? 0) > 0)
  useEffect(() => {
    const ouvir = (leitura) => setTem(Number(leitura.porTipo?.[tipo] ?? 0) > 0)
    ouvintes.add(ouvir)
    ouvir(atual)
    return () => {
      ouvintes.delete(ouvir)
    }
  }, [tipo])
  return tem
}

/** Quantas pendencias a aba `itemId` mostra no numero vermelho (0 = nenhum). */
export function useSeloDaAba(itemId) {
  const { porTipo } = useNovidades()
  const tipo = TIPO_DA_ABA[itemId]
  return tipo ? Number(porTipo?.[tipo] ?? 0) : 0
}

/** Alguma aba de `itens` tem numero? (o pontinho na area fechada) */
export function useSeloDaArea(itens) {
  const { porTipo } = useNovidades()
  return (itens ?? []).some((item) => {
    const tipo = TIPO_DA_ABA[item.id]
    return tipo && Number(porTipo?.[tipo] ?? 0) > 0
  })
}
