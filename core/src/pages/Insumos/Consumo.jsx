import { useCallback, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { CampoPastilhas, CampoSelecao } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { Erro, useCarregar, useEnvio } from '@/components/Quadro/Quadro'
import { comUnidade } from '@/domain/insumos'
import { carregarConsumo } from '@/services/insumosService'
import { dataBR, hojeISO } from '@/utils/formato'
import { baixarPlanilha } from '@/utils/planilha'
import { inicioDoPeriodo } from './Movimentos'

/* ============================================================
   O CONSUMO DO PERIODO (atualizacao 94): as saidas somadas por item, setor,
   pessoa ou obra. Itens de unidades diferentes nao se somam (3 caixas mais 2
   litros nao e 5 de nada): com todos os itens, setor, pessoa e obra contam
   as RETIRADAS; escolhido um item, contam a quantidade dele.
   ============================================================ */

const GRUPOS = [
  { valor: 'item', rotulo: 'Itens', vazio: '' },
  { valor: 'setor', rotulo: 'Setores', vazio: 'Sem setor' },
  { valor: 'pessoa', rotulo: 'Pessoas', vazio: 'Sem pessoa' },
  { valor: 'obra', rotulo: 'Obras', vazio: 'Sem obra' },
]
const retiradas = (n) => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'retirada' : 'retiradas'}`

export default function Consumo() {
  const [periodo, setPeriodo] = useState(() => ({ de: inicioDoPeriodo(2), ate: hojeISO() }))
  const [por, setPor] = useState('item')
  const [item, setItem] = useState('')
  const ler = useCallback(() => carregarConsumo(periodo), [periodo])
  const { dados: linhas, erro } = useCarregar(ler)
  const planilha = useEnvio()
  const mudar = (campo) => (v) => setPeriodo((p) => ({ ...p, [campo]: v ?? '' }))

  const itens = useMemo(() => [...new Set((linhas ?? []).map((l) => l.item))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [linhas])
  /* o item escolhido pode nao ter saido no periodo novo */
  const escolhido = por !== 'item' && itens.includes(item) ? item : ''
  const grupo = GRUPOS.find((g) => g.valor === por)
  const emQuantidade = por === 'item' || Boolean(escolhido)

  const barras = useMemo(() => {
    const de = new Map()
    for (const l of linhas ?? []) {
      if (escolhido && l.item !== escolhido) continue
      const nome = l[por] || grupo.vazio
      const g = de.get(nome) ?? { nome, quantidade: 0, saidas: 0, unidade: l.unidade, itens: new Map() }
      g.quantidade += l.quantidade
      g.saidas += l.saidas
      g.itens.set(l.item, { n: (g.itens.get(l.item)?.n ?? 0) + l.quantidade, unidade: l.unidade })
      de.set(nome, g)
    }
    return [...de.values()]
      .map((g) => ({
        ...g,
        valor: emQuantidade ? g.quantidade : g.saidas,
        /* o que mais saiu para cada um */
        detalhe: emQuantidade
          ? retiradas(g.saidas)
          : [...g.itens]
              .sort((a, b) => b[1].n - a[1].n)
              .slice(0, 4)
              .map(([nome, i]) => `${nome}: ${comUnidade(i.n, i.unidade)}`)
              .join(' · ') + (g.itens.size > 4 ? ` e mais ${g.itens.size - 4}` : ''),
      }))
      .sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [linhas, por, escolhido, emQuantidade, grupo])
  const maior = barras[0]?.valor ?? 1

  const exportar = () =>
    planilha.enviar(() =>
      baixarPlanilha(
        [
          {
            nome: 'Consumo',
            titulo: 'Consumo de insumos',
            info: [`De ${dataBR(periodo.de)} a ${dataBR(periodo.ate)}`],
            tabela: true,
            colunas: [
              { titulo: 'Item', tipo: 'texto', largura: 32 },
              { titulo: 'Unidade', tipo: 'texto', largura: 12 },
              { titulo: 'Setor', tipo: 'texto', largura: 20 },
              { titulo: 'Pessoa', tipo: 'texto', largura: 28 },
              { titulo: 'Obra', tipo: 'texto', largura: 32 },
              { titulo: 'Quantidade', tipo: 'inteiro', largura: 12 },
              { titulo: 'Retiradas', tipo: 'inteiro', largura: 12 },
            ],
            linhas: linhas.filter((l) => !escolhido || l.item === escolhido).map((l) => [l.item, l.unidade, l.setor, l.pessoa, l.obra, l.quantidade, l.saidas]),
          },
        ],
        `consumo-insumos-${periodo.de}-a-${periodo.ate}`,
      ),
    )

  return (
    <>
      <div className="insumos__periodo">
        <CampoData rotulo="De" valor={periodo.de} aoMudar={mudar('de')} max={periodo.ate || hojeISO()} />
        <CampoData rotulo="Até" valor={periodo.ate} aoMudar={mudar('ate')} max={hojeISO()} />
        {por !== 'item' && (
          <CampoSelecao
            rotulo="Item"
            vazio="Todos os itens"
            opcoes={[{ valor: '', rotulo: 'Todos os itens' }, ...itens.map((i) => ({ valor: i, rotulo: i }))]}
            busca="Procurar item"
            value={escolhido}
            onChange={(e) => setItem(e.target.value)}
          />
        )}
        <button type="button" className="acao acao--fraca" onClick={exportar} disabled={!linhas?.length || planilha.enviando}>
          <Download size={16} aria-hidden="true" />
          Exportar
        </button>
      </div>
      <CampoPastilhas rotulo="Ver por" opcoes={GRUPOS} valor={por} aoMudar={setPor} />
      <Erro>{erro || planilha.erro}</Erro>
      {!linhas ? (
        !erro && <p className="dvazio">Carregando...</p>
      ) : barras.length === 0 ? (
        <p className="dvazio">Nada foi entregue nesse período.</p>
      ) : (
        <section className="dcaixa">
          <h2 className="insumos__graficotitulo">
            {por === 'item' ? 'O que mais saiu' : escolhido ? `${escolhido}, quantidade entregue` : 'Número de retiradas'}
          </h2>
          <ol className="insumos__barras">
            {barras.map((b) => {
              const valor = emQuantidade ? comUnidade(b.quantidade, b.unidade) : retiradas(b.saidas)
              return (
                <li key={b.nome} title={`${b.nome}: ${valor}`}>
                  <span className="insumos__barranome">{b.nome}</span>
                  <strong>{valor}</strong>
                  <span className="insumos__trilho" aria-hidden="true">
                    <span style={{ width: `${Math.max(1, (b.valor * 100) / maior)}%` }} />
                  </span>
                  <small>{b.detalhe}</small>
                </li>
              )
            })}
          </ol>
        </section>
      )}
    </>
  )
}
