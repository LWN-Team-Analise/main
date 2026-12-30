import { useState } from 'react'
import { ChevronLeft, ChevronRight, Megaphone } from 'lucide-react'
import Confirma from '@/components/Confirma/Confirma'
import { Erro, Selo, useEnvio } from '@/components/Quadro/Quadro'
import { useDados } from '@/context/DadosContext'
import { atrasado, encerrado, opcaoDe, situacaoDe, somarDiasISO, tomDoGasto, usoDoOrcamento } from '@/domain/registrosExcelencia'
import { publicarComunicado } from '@/services/excelenciaService'
import { dataBR, reais } from '@/utils/formato'
import TelaDeRegistros, { Barra, Cartao, Grade } from './pecas/TelaDeRegistros'
import { mesPorExtenso } from './pecas/Medicoes'

/* ============================================================
   Comunicacao e Marketing: Calendario Editorial, Comunicacao e Campanhas
   ============================================================ */

const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

/** As semanas inteiras que cobrem o mes 'AAAA-MM'. */
function diasDoMes(mes) {
  const primeiro = `${mes}-01`
  const comeco = somarDiasISO(primeiro, -new Date(`${primeiro}T12:00:00Z`).getUTCDay())
  const dias = Array.from({ length: 42 }, (_, i) => somarDiasISO(comeco, i))
  /* a sexta semana so entra quando o mes chega nela */
  return dias[35].slice(0, 7) === mes ? dias : dias[28].slice(0, 7) === mes ? dias.slice(0, 35) : dias.slice(0, 28)
}
const mudarMes = (mes, n) => {
  const [ano, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(ano, m - 1 + n, 1)).toISOString().slice(0, 7)
}

export function CalendarioEditorial() {
  return (
    <TelaDeRegistros id="calendario-editorial" vazio={false} filtros={['canal', 'formato']}>
      {(ctx) => <Mes ctx={ctx} />}
    </TelaDeRegistros>
  )
}

function Mes({ ctx }) {
  const [mes, setMes] = useState(ctx.hoje.slice(0, 7))
  const doDia = Map.groupBy(ctx.visiveis, (r) => r.prazo)
  return (
    <>
      <div className="exc-mes">
        <button type="button" className="exc-lista__botao" aria-label="Mês anterior" onClick={() => setMes(mudarMes(mes, -1))}>
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <h2 aria-live="polite">{mesPorExtenso(mes)}</h2>
        <button type="button" className="exc-lista__botao" aria-label="Próximo mês" onClick={() => setMes(mudarMes(mes, 1))}>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        {mes !== ctx.hoje.slice(0, 7) && (
          <button type="button" className="dlink" onClick={() => setMes(ctx.hoje.slice(0, 7))}>
            Hoje
          </button>
        )}
      </div>
      <div className="exc-calendario">
        {SEMANA.map((d) => (
          <span key={d}>{d}</span>
        ))}
        {diasDoMes(mes).map((dia) => {
          const posts = (doDia.get(dia) ?? []).toSorted((a, b) => (a.dados.hora || '99').localeCompare(b.dados.hora || '99') || a.id - b.id)
          const numero = String(Number(dia.slice(8)))
          const classe = ['exc-dia', dia.slice(0, 7) !== mes && 'is-fora', dia === ctx.hoje && 'is-hoje', posts.length === 0 && 'is-vazio'].filter(Boolean).join(' ')
          return (
            <div key={dia} className={classe}>
              {ctx.pode.criar ? (
                <button type="button" className="exc-dia__numero" aria-label={`Nova publicação em ${dataBR(dia)}`} onClick={() => ctx.novo({ prazo: dia })}>
                  {numero}
                </button>
              ) : (
                <span className="exc-dia__numero">{numero}</span>
              )}
              {posts.map((r) => {
                const s = situacaoDe(r)
                return (
                  <button
                    key={r.id}
                    type="button"
                    className="exc-post quadro-tom"
                    data-tom={atrasado(r, ctx.hoje) ? 'vermelho' : s.tom}
                    title={`${r.titulo} · ${opcaoDe(r, 'canal')?.rotulo} · ${s.rotulo}${atrasado(r, ctx.hoje) ? ' (atrasado)' : ''}`}
                    onClick={() => ctx.abrir(r.id)}
                  >
                    {r.dados.hora && `${r.dados.hora} `}
                    {r.titulo}
                    <br />
                    <small>
                      {opcaoDe(r, 'canal')?.rotulo} · {atrasado(r, ctx.hoje) ? 'Atrasado' : s.rotulo}
                    </small>
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>
      {![...doDia.keys()].some((dia) => dia.startsWith(mes)) && <p className="dvazio">Nenhuma publicação neste mês.{ctx.pode.criar && ' Clique em um dia para criar.'}</p>}
    </>
  )
}

/* ---------------- Comunicacao ---------------- */

export function Comunicacao() {
  const { cargoPorChave } = useDados()
  return (
    <TelaDeRegistros
      id="comunicacao"
      cartoes={[
        { id: 'rascunho', rotulo: 'Rascunhos', tom: 'cinza', vale: (r) => r.situacao === 'rascunho' },
        { id: 'pronto', rotulo: 'Prontos para publicar', tom: 'laranja', vale: (r) => r.situacao === 'pronto' },
        { id: 'publicado', rotulo: 'Publicados', tom: 'verde', vale: (r) => r.situacao === 'publicado' },
      ]}
      extraDoDetalhe={(r, ctx) => <Publicar registro={r} ctx={ctx} />}
    >
      {(ctx) => (
        <Grade registros={ctx.visiveis.toSorted((a, b) => encerrado(a) - encerrado(b) || b.id - a.id)}>
          {(r) => (
            <Cartao
              registro={r}
              ctx={ctx}
              rotuloDoPrazo="Publicar em"
              selos={r.dados.importante === 'sim' && <Selo tom="vermelho">Importante</Selo>}
              meta={<span>{r.dados.setor ? `Para ${cargoPorChave(r.dados.setor)?.nome ?? r.dados.setor}` : 'Para todos'}</span>}
            >
              <p className="cartaoq__texto exc-curto">{r.dados.mensagem}</p>
            </Cartao>
          )}
        </Grade>
      )}
    </TelaDeRegistros>
  )
}

/** Leva o comunicado para o Quadro de avisos da pagina inicial. */
function Publicar({ registro: r, ctx }) {
  const [confirmando, setConfirmando] = useState(false)
  const { enviando, erro, enviar } = useEnvio()
  const { cargoPorChave } = useDados()
  if (r.dados.avisoId) return <p className="quadro-form__aviso">Publicado no Quadro de avisos da página inicial. Para tirar de lá, encerre o aviso no próprio quadro.</p>
  if (encerrado(r) || !ctx.pode.editar) return null
  if (!ctx.pode.publicar) return <p className="quadro-form__aviso">Para publicar no Quadro de avisos é preciso a permissão de publicar avisos.</p>
  const para = r.dados.setor ? `Só o setor ${cargoPorChave(r.dados.setor)?.nome ?? r.dados.setor} vai ver.` : 'Toda a equipe vai ver.'
  return (
    <section>
      <button type="button" className="acao acao--padrao exc-cabe" disabled={enviando} onClick={() => setConfirmando(true)}>
        <Megaphone size={15} aria-hidden="true" />
        Publicar
      </button>
      <Erro>{erro}</Erro>
      <Confirma
        aberto={confirmando}
        nivel={1}
        titulo="Publicar comunicado"
        mensagem={`"${r.titulo}" vai para o Quadro de avisos da página inicial agora. ${para} Depois de publicado, o texto não muda mais.`}
        rotuloConfirmar="Publicar"
        aoConfirmar={() => enviar(async () => ctx.trocar(await publicarComunicado(r)))}
        aoFechar={() => setConfirmando(false)}
      />
    </section>
  )
}

/* ---------------- Campanhas ---------------- */

export function Campanhas() {
  return (
    <TelaDeRegistros id="campanhas" filtros={['canal']} antes={(ctx) => ctx.registros.length > 0 && <Resumo registros={ctx.visiveis} />}>
      {(ctx) => (
        <Grade registros={ctx.visiveis.toSorted((a, b) => encerrado(a) - encerrado(b) || (b.dados.inicio || '').localeCompare(a.dados.inicio || '') || b.id - a.id)}>
          {(r) => {
            const { orcamento, investido, contatos, vendas, cliques, alcance } = r.dados
            const uso = usoDoOrcamento(investido ?? 0, orcamento ?? 0)
            const numeros = [
              contatos > 0 && `${contatos.toLocaleString('pt-BR')} contatos`,
              contatos > 0 && investido > 0 && `${reais(investido / contatos / 100)} por contato`,
              !contatos && cliques > 0 && `${cliques.toLocaleString('pt-BR')} cliques`,
              !contatos && !cliques && alcance > 0 && `${alcance.toLocaleString('pt-BR')} pessoas alcançadas`,
              vendas > 0 && `${reais(vendas / 100)} em vendas`,
            ].filter(Boolean)
            return (
              <Cartao
                registro={r}
                ctx={ctx}
                rotuloDoPrazo="Até"
                meta={
                  <>
                    {r.dados.canal && <span>{opcaoDe(r, 'canal')?.rotulo}</span>}
                    {r.dados.inicio && <span>De {dataBR(r.dados.inicio)}</span>}
                  </>
                }
              >
                {(orcamento > 0 || investido > 0) && (
                  <>
                    <div className="exc-numeros">
                      <strong>{reais((investido ?? 0) / 100)}</strong>
                      {orcamento > 0 ? `investidos de ${reais(orcamento / 100)}` : 'investidos, sem orçamento definido'}
                    </div>
                    {orcamento > 0 && <Barra valor={uso * 100} tom={tomDoGasto(uso)} rotulo={`${Math.round(uso * 100)}% do orçamento`} />}
                    {uso > 1 && orcamento > 0 && (
                      <div className="cartaoq__meta">
                        <Selo tom="vermelho">Passou do orçamento</Selo>
                      </div>
                    )}
                  </>
                )}
                <p className="cartaoq__texto">{numeros.length ? numeros.join(' · ') : 'Sem resultados lançados ainda.'}</p>
              </Cartao>
            )
          }}
        </Grade>
      )}
    </TelaDeRegistros>
  )
}

function Resumo({ registros }) {
  const soma = (campo) => registros.reduce((t, r) => t + (r.dados[campo] ?? 0), 0)
  const investido = soma('investido')
  const contatos = soma('contatos')
  return (
    <div className="exc-resumo">
      <div>
        Investido
        <strong>{reais(investido / 100)}</strong>
      </div>
      <div>
        Contatos gerados
        <strong>{contatos.toLocaleString('pt-BR')}</strong>
      </div>
      <div>
        Custo por contato
        <strong>{contatos ? reais(investido / contatos / 100) : '–'}</strong>
      </div>
      <div>
        Vendas geradas
        <strong>{reais(soma('vendas') / 100)}</strong>
      </div>
    </div>
  )
}
