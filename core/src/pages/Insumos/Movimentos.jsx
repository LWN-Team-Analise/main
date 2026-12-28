import { useCallback, useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { CampoSelecao } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { Erro, Selo, emOpcoes, useCarregar, useEnvio } from '@/components/Quadro/Quadro'
import { TIPOS_MOVIMENTO } from '@/domain/insumos'
import { carregarEstoque, carregarMovimentos } from '@/services/insumosService'
import { dataBR, dataHora, hojeISO } from '@/utils/formato'
import { baixarPlanilha } from '@/utils/planilha'

const TIPO = Object.fromEntries(TIPOS_MOVIMENTO.map((t) => [t.id, t]))
const comSinal = (n) => `${n > 0 ? '+' : '−'}${Math.abs(n).toLocaleString('pt-BR')}`

/** O primeiro dia de dois meses atras: 3 meses na tela ao abrir. */
export function inicioDoPeriodo(mesesAntes) {
  const [ano, mes] = hojeISO().split('-').map(Number)
  return new Date(Date.UTC(ano, mes - 1 - mesesAntes, 1)).toISOString().slice(0, 10)
}

/** O historico dos movimentos do estoque, com os filtros e a exportacao. */
export default function Movimentos({ itemInicial }) {
  const [filtros, setFiltros] = useState(() => ({ de: inicioDoPeriodo(2), ate: hojeISO(), item: itemInicial, tipo: '' }))
  const { dados: itens } = useCarregar(carregarEstoque)
  const ler = useCallback(() => carregarMovimentos(filtros), [filtros])
  const { dados, erro } = useCarregar(ler)
  const planilha = useEnvio()
  const mudar = (campo) => (e) => setFiltros((f) => ({ ...f, [campo]: e?.target ? e.target.value : (e ?? '') }))
  useEffect(() => setFiltros((f) => ({ ...f, item: itemInicial })), [itemInicial])

  const exportar = () =>
    planilha.enviar(() =>
      baixarPlanilha(
        [
          {
            nome: 'Movimentações',
            titulo: 'Movimentações do estoque de insumos',
            info: [`De ${dataBR(filtros.de)} a ${dataBR(filtros.ate)}`],
            tabela: true,
            colunas: [
              { titulo: 'Dia', tipo: 'data', largura: 12 },
              { titulo: 'Tipo', tipo: 'texto', largura: 11 },
              { titulo: 'Item', tipo: 'texto', largura: 32 },
              { titulo: 'Quantidade', tipo: 'inteiro', largura: 12 },
              { titulo: 'Unidade', tipo: 'texto', largura: 12 },
              { titulo: 'Pessoa', tipo: 'texto', largura: 26 },
              { titulo: 'Setor', tipo: 'texto', largura: 18 },
              { titulo: 'Obra', tipo: 'texto', largura: 30 },
              { titulo: 'Origem', tipo: 'texto', largura: 12 },
              { titulo: 'Justificativa ou observação', tipo: 'texto', largura: 40 },
              { titulo: 'Registrado por', tipo: 'texto', largura: 26 },
              { titulo: 'Registrado em', tipo: 'dataHora', largura: 18 },
            ],
            linhas: dados.movimentos.map((m) => [
              m.dia, TIPO[m.tipo].rotulo, m.item, m.delta, m.unidade, m.pessoa, m.setor, m.obra, m.doPedido ? 'Pedido' : 'Manual',
              m.justificativa, m.feitoPor, m.criadoEm,
            ]),
          },
        ],
        `movimentacoes-insumos-${filtros.de}-a-${filtros.ate}`,
      ),
    )

  return (
    <>
      <div className="insumos__periodo">
        <CampoData rotulo="De" valor={filtros.de} aoMudar={mudar('de')} max={filtros.ate || hojeISO()} />
        <CampoData rotulo="Até" valor={filtros.ate} aoMudar={mudar('ate')} max={hojeISO()} />
        <CampoSelecao
          rotulo="Item"
          vazio="Todos os itens"
          opcoes={[{ valor: '', rotulo: 'Todos os itens' }, ...(itens ?? []).map((i) => ({ valor: i.id, rotulo: i.nome }))]}
          busca="Procurar item"
          value={filtros.item}
          onChange={mudar('item')}
        />
        <CampoSelecao
          rotulo="Tipo"
          vazio="Todos os tipos"
          opcoes={[{ valor: '', rotulo: 'Todos os tipos' }, ...emOpcoes(TIPOS_MOVIMENTO)]}
          value={filtros.tipo}
          onChange={mudar('tipo')}
        />
        <button type="button" className="acao acao--fraca" onClick={exportar} disabled={!dados?.movimentos.length || planilha.enviando}>
          <Download size={16} aria-hidden="true" />
          Exportar
        </button>
      </div>
      <Erro>{erro || planilha.erro}</Erro>
      {!dados ? (
        !erro && <p className="dvazio">Carregando...</p>
      ) : dados.movimentos.length === 0 ? (
        <p className="dvazio">Nenhum movimento nesse período.</p>
      ) : (
        <>
          {dados.cortado && <p className="quadro-form__aviso">Mostrando os 2.000 mais novos. Diminua o período para ver o resto.</p>}
          <ul className="insumos__movimentos">
            {dados.movimentos.map((m) => (
              <li key={m.id}>
                <strong className="insumos__delta">{comSinal(m.delta)}</strong>
                <div>
                  <strong>{m.item}</strong>
                  <p className="cartaoq__meta">
                    <span>{dataBR(m.dia)}</span>
                    {m.pessoa && <span>Para {m.pessoa}</span>}
                    {m.setor && <span>{m.setor}</span>}
                    {m.obra && <span>Obra: {m.obra}</span>}
                    {m.doPedido && <span>Entrega de pedido</span>}
                    <span title={dataHora(m.criadoEm)}>Registrado por {m.feitoPor || 'alguém que saiu'}</span>
                  </p>
                  {m.justificativa && <p className="cartaoq__texto">{m.justificativa}</p>}
                </div>
                <Selo tom={TIPO[m.tipo].tom}>{TIPO[m.tipo].rotulo}</Selo>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
