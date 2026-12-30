import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Selo } from '@/components/Quadro/Quadro'
import { campoDe, encerrado, gastoDe, opcaoDe, tomDoGasto, usoDoOrcamento } from '@/domain/registrosExcelencia'
import { reais } from '@/utils/formato'
import TelaDeRegistros, { Barra, Cartao, ColunasDeRegistros, Levar, Vazio } from './pecas/TelaDeRegistros'

/* ============================================================
   Gestao da Excelencia: Planejamento e Orcamento, um ano por vez
   ============================================================ */

/** O ano escolhido, com as setas. */
function Ano({ ano, aoMudar }) {
  return (
    <div className="exc-mes">
      <button type="button" className="exc-lista__botao" aria-label="Ano anterior" onClick={() => aoMudar(String(Number(ano) - 1))}>
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <h2 aria-live="polite">{ano}</h2>
      <button type="button" className="exc-lista__botao" aria-label="Próximo ano" onClick={() => aoMudar(String(Number(ano) + 1))}>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
  )
}

/* o que se cria vendo outro ano ja nasce nele */
const doAnoEscolhido = (ano) => (ano ? { dados: { ano } } : undefined)

const TRIMESTRES = campoDe('planejamento', 'trimestre').opcoes
const trimestreDe = (dia) => String(Math.ceil(Number(dia.slice(5, 7)) / 3))

export function Planejamento() {
  const [escolhido, setEscolhido] = useState('')
  return (
    <TelaDeRegistros id="planejamento" cartoes={[]} vazio={false} filtros={['pilar']} inicial={doAnoEscolhido(escolhido)}>
      {(ctx) => {
        const ano = escolhido || ctx.hoje.slice(0, 4)
        const doAno = { ...ctx, visiveis: ctx.visiveis.filter((r) => r.dados.ano === ano).toSorted((a, b) => encerrado(a) - encerrado(b) || a.id - b.id) }
        const valem = doAno.visiveis.filter((r) => r.situacao !== 'cancelada')
        const avancoDe = (r) => (r.situacao === 'concluida' ? 100 : (r.dados.avanco ?? 0))
        const media = valem.length ? Math.round(valem.reduce((t, r) => t + avancoDe(r), 0) / valem.length) : 0
        const prontas = valem.filter((r) => r.situacao === 'concluida').length
        const agora = trimestreDe(ctx.hoje)
        return (
          <>
            <Ano ano={ano} aoMudar={setEscolhido} />
            {valem.length > 0 && (
              <section className="dcaixa">
                <div className="exc-numeros">
                  <strong>{media}%</strong>
                  do ano feito · {prontas} de {valem.length} {valem.length === 1 ? 'iniciativa concluída' : 'iniciativas concluídas'}
                </div>
                <Barra valor={media} rotulo={`${media}% do planejamento de ${ano}`} />
              </section>
            )}
            <ColunasDeRegistros
              ctx={doAno}
              colunas={TRIMESTRES.map((t) => ({ ...t, nota: ano === ctx.hoje.slice(0, 4) && t.id === agora ? ' (agora)' : '' }))}
              colunaDe={(r) => r.dados.trimestre}
              /* o trimestre e de quem edita a tela; o responsavel muda o avanco */
              podeMover={() => ctx.pode.editar}
              aoLevar={(r, trimestre) => ctx.mudar(r, { dados: { trimestre } })}
            >
              {(r, proxima) => (
                <Cartao registro={r} ctx={ctx} selos={<Selo tom="azul">{opcaoDe(r, 'pilar')?.rotulo}</Selo>} rodape={!encerrado(r) && proxima && <Levar registro={r} proxima={proxima} />}>
                  <Barra valor={avancoDe(r)} tom={r.situacao === 'concluida' ? 'verde' : 'azul'} rotulo={`${avancoDe(r)}% feito`} />
                  <div className="cartaoq__meta">{avancoDe(r)}% feito</div>
                </Cartao>
              )}
            </ColunasDeRegistros>
          </>
        )
      }}
    </TelaDeRegistros>
  )
}

export function Orcamento() {
  const [escolhido, setEscolhido] = useState('')
  return (
    <TelaDeRegistros id="orcamento" cartoes={[]} vazio={false} inicial={doAnoEscolhido(escolhido)}>
      {(ctx) => {
        const ano = escolhido || ctx.hoje.slice(0, 4)
        const doAno = ctx.registros.filter((r) => r.dados.ano === ano)
        const previsto = doAno.reduce((t, r) => t + (r.dados.previsto ?? 0), 0)
        const gasto = doAno.reduce((t, r) => t + gastoDe(r), 0)
        const uso = usoDoOrcamento(gasto, previsto)
        const itens = ctx.visiveis
          .filter((r) => r.dados.ano === ano)
          .toSorted((a, b) => usoDoOrcamento(gastoDe(b), b.dados.previsto) - usoDoOrcamento(gastoDe(a), a.dados.previsto) || b.dados.previsto - a.dados.previsto)
        return (
          <>
            <Ano ano={ano} aoMudar={setEscolhido} />
            {doAno.length > 0 && (
              <div className="exc-resumo">
                <div>
                  Previsto
                  <strong>{reais(previsto / 100)}</strong>
                </div>
                <div>
                  Gasto
                  <strong>{reais(gasto / 100)}</strong>
                </div>
                <div>
                  {gasto > previsto ? 'Passou' : 'Sobra'}
                  <strong>{reais(Math.abs(previsto - gasto) / 100)}</strong>
                </div>
                <div>
                  Já usado
                  <strong>{Number.isFinite(uso) ? `${Math.round(uso * 100)}%` : '–'}</strong>
                </div>
              </div>
            )}
            {doAno.length === 0 ? (
              <Vazio>Nenhum item no orçamento de {ano}.</Vazio>
            ) : itens.length === 0 ? (
              <Vazio />
            ) : (
              <section className="dcaixa">
                <ul className="exc-linhas">
                  {itens.map((r) => (
                    <Item key={r.id} registro={r} ctx={ctx} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )
      }}
    </TelaDeRegistros>
  )
}

function Item({ registro: r, ctx }) {
  const gasto = gastoDe(r)
  const { previsto } = r.dados
  const uso = usoDoOrcamento(gasto, previsto)
  return (
    <li>
      <div className="exc-linhas__topo">
        <button type="button" className="dlink" onClick={() => ctx.abrir(r.id)}>
          {r.titulo}
        </button>
        <span>
          {reais(gasto / 100)} de {reais(previsto / 100)}
          {Number.isFinite(uso) && ` (${Math.round(uso * 100)}%)`}
        </span>
      </div>
      <Barra valor={uso * 100} tom={tomDoGasto(uso)} rotulo={`${r.titulo}: ${reais(gasto / 100)} de ${reais(previsto / 100)}`} />
      <div className="cartaoq__meta">
        {uso > 1 && <Selo tom="vermelho">Passou {reais((gasto - previsto) / 100)}</Selo>}
        {uso >= 0.85 && uso <= 1 && <Selo tom="laranja">Perto do limite</Selo>}
        {encerrado(r) && <Selo>Encerrado</Selo>}
        {r.responsavel && <span>{r.responsavel}</span>}
        <span>{r.valores.length === 1 ? '1 gasto lançado' : `${r.valores.length} gastos lançados`}</span>
      </div>
    </li>
  )
}
