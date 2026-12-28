import { useEffect, useState } from 'react'

/* ------------------------------------------------------------
   As notificacoes do site, repartidas entre o sino e o menu

   Quem le o servidor e o sino (Notificacoes, no AppShell): a cada minuto,
   ao trocar de tela e ao voltar a aba. Aqui fica a ultima leitura, para o
   menu mostrar o numero vermelho de cada aba sem ler o banco de novo — e
   para a tela nova ja nascer com o numero, sem piscar.

   { total, porTipo: { treinamento: 2, ... }, abas: { demandas: 1, ... }, notificacoes: [...] }
   ------------------------------------------------------------ */

const VAZIA = { total: 0, porTipo: {}, abas: {}, notificacoes: [] }
let atual = VAZIA
const ouvintes = new Set()
let recarregar = null

/** O sino publica cada leitura. */
export function publicarNovidades(leitura) {
  atual = { ...VAZIA, ...leitura }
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

/* qual tipo de notificacao pendente acende o numero de cada aba do menu. As
   solicitacoes (as minhas em aberto) e a Central de Demandas (as novas) vem
   prontas do servidor, em `abas` */
const TIPO_DA_ABA = {
  treinamentos: 'treinamento',
  'minhas-tarefas': 'tarefa_qualidade',
}

/* as abas que mostram um "!" piscando no lugar do numero: a avaliacao de
   desempenho, que so para quando a pessoa responde (atualizacao 93) */
export const ABAS_URGENTES = new Set(['minhas-avaliacoes'])

const numeroDaAba = ({ porTipo, abas }, id) => Number(abas?.[id] ?? porTipo?.[TIPO_DA_ABA[id]] ?? 0)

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
  return numeroDaAba(useNovidades(), itemId)
}

/** Alguma aba de `itens` tem numero? (o pontinho na area) */
export function useSeloDaArea(itens) {
  const leitura = useNovidades()
  return (itens ?? []).some((item) => numeroDaAba(leitura, item.id) > 0)
}
