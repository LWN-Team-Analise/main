import { useMemo, useState } from 'react'
import { BookOpenCheck, Check, CircleAlert, ExternalLink, X } from 'lucide-react'
import { CampoArea } from '@/components/Campo/Campo'
import { Erro, Selo, useEnvio } from '@/components/Quadro/Quadro'
import { useDados } from '@/context/DadosContext'
import { atrasado, encerrado, opcaoDe, respostasDaVersao } from '@/domain/registrosExcelencia'
import { responder } from '@/services/excelenciaService'
import { dataHora, reais } from '@/utils/formato'
import TelaDeRegistros, { Cartao, Grade, Vazio } from './pecas/TelaDeRegistros'
import { plural } from './pecas/valores'

/* ============================================================
   Processos e Governanca: Processos, Procedimentos, Decisoes e Aprovacoes
   ============================================================ */

export function Processos() {
  const { cargoPorChave } = useDados()
  return (
    <TelaDeRegistros id="processos" filtros={['setor']}>
      {(ctx) => {
        if (ctx.visiveis.length === 0) return <Vazio />
        const setorDe = (r) => (r.dados.setor ? (cargoPorChave(r.dados.setor)?.nome ?? r.dados.setor) : 'Sem setor')
        const grupos = [...Map.groupBy(ctx.visiveis, setorDe)].sort(
          ([a], [b]) => (a === 'Sem setor') - (b === 'Sem setor') || a.localeCompare(b, 'pt-BR'),
        )
        return grupos.map(([setor, itens]) => (
          <section key={setor} className="exc-grupo">
            <h2>
              {setor} <span>({itens.length})</span>
            </h2>
            <Grade registros={itens.toSorted((a, b) => encerrado(a) - encerrado(b) || a.titulo.localeCompare(b.titulo, 'pt-BR'))}>
              {(r) => (
                <Cartao registro={r} ctx={ctx} rotuloDoPrazo="Revisar até" meta={r.dados.etapas?.length > 0 && <span>{plural(r.dados.etapas.length, 'etapa', 'etapas')}</span>}>
                  {r.dados.objetivo && <p className="cartaoq__texto exc-curto">{r.dados.objetivo}</p>}
                </Cartao>
              )}
            </Grade>
          </section>
        ))
      }}
    </TelaDeRegistros>
  )
}

/* ---------------- Procedimentos ---------------- */

const leu = (r, eu) => respostasDaVersao(r).some((x) => x.usuarioId === eu)
const faltaLer = (r, { eu }) => r.situacao === 'vigente' && !leu(r, eu)

const DOS_PROCEDIMENTOS = [
  { id: 'vigente', rotulo: 'Vigentes', tom: 'verde', vale: (r) => r.situacao === 'vigente' },
  { id: 'ler', rotulo: 'Falta você ler', tom: 'laranja', Icone: BookOpenCheck, vale: faltaLer },
  { id: 'fazendo', rotulo: 'Em elaboração ou revisão', tom: 'azul', vale: (r) => ['elaboracao', 'revisao'].includes(r.situacao) },
  { id: 'atrasados', rotulo: 'Revisão atrasada', tom: 'vermelho', Icone: CircleAlert, vale: (r, { hoje }) => atrasado(r, hoje) },
]

export function Procedimentos() {
  return (
    <TelaDeRegistros id="procedimentos" cartoes={DOS_PROCEDIMENTOS} filtros={['tipo', 'setor']} extraDoDetalhe={(r, ctx) => <Leitura registro={r} ctx={ctx} />}>
      {(ctx) => (
        <Grade
          registros={ctx.visiveis.toSorted(
            (a, b) => encerrado(a) - encerrado(b) || (a.dados.codigo || '~').localeCompare(b.dados.codigo || '~', 'pt-BR', { numeric: true }) || a.titulo.localeCompare(b.titulo, 'pt-BR'),
          )}
        >
          {(r) => (
            <Cartao
              registro={r}
              ctx={ctx}
              rotuloDoPrazo="Revisar até"
              meta={
                <>
                  <span>{[opcaoDe(r, 'tipo')?.rotulo, r.dados.codigo, `versão ${r.dados.versao}`].filter(Boolean).join(' · ')}</span>
                  {r.situacao === 'vigente' && <span>{plural(respostasDaVersao(r).length, 'pessoa leu', 'pessoas leram')}</span>}
                </>
              }
              rodape={
                (r.dados.link || faltaLer(r, ctx)) && (
                  <>
                    {r.dados.link && (
                      <a className="dlink" href={r.dados.link} target="_blank" rel="noopener noreferrer">
                        <ExternalLink size={14} aria-hidden="true" />
                        Abrir documento
                      </a>
                    )}
                    {faltaLer(r, ctx) && <Selo tom="laranja">Falta você ler</Selo>}
                  </>
                )
              }
            >
              {r.dados.resumo && <p className="cartaoq__texto exc-curto">{r.dados.resumo}</p>}
            </Cartao>
          )}
        </Grade>
      )}
    </TelaDeRegistros>
  )
}

/** Quem confirmou a versao de agora, e o botao de quem ainda nao. */
function Leitura({ registro: r, ctx }) {
  const { enviando, erro, enviar } = useEnvio()
  const lidos = respostasDaVersao(r)
  if (r.situacao !== 'vigente' && lidos.length === 0) return null
  return (
    <section>
      <h3>Quem já leu a versão {r.dados.versao}</h3>
      {lidos.length === 0 ? (
        <p className="dvazio">Ninguém confirmou a leitura ainda.</p>
      ) : (
        <ul className="exc-votos">
          {lidos.map((x) => (
            <li key={x.usuarioId}>
              <Check size={14} aria-hidden="true" />
              {x.pessoa}
              <small>{dataHora(x.em)}</small>
            </li>
          ))}
        </ul>
      )}
      {faltaLer(r, ctx) && (
        <button type="button" className="acao acao--padrao exc-cabe" disabled={enviando} onClick={() => enviar(async () => ctx.trocar(await responder(r)))}>
          <BookOpenCheck size={15} aria-hidden="true" />
          Li e estou ciente
        </button>
      )}
      <Erro>{erro}</Erro>
    </section>
  )
}

/* ---------------- Decisoes e Aprovacoes ---------------- */

const votoDe = (r, pessoa) => r.respostas.find((x) => x.usuarioId === pessoa)
const esperaVoce = (r, { eu }) => r.situacao === 'pendente' && Boolean(r.dados.aprovadores?.includes(eu)) && !votoDe(r, eu)

const DAS_DECISOES = [
  { id: 'voce', rotulo: 'Esperando você', tom: 'laranja', Icone: CircleAlert, vale: esperaVoce },
  { id: 'pendente', rotulo: 'Aguardando', tom: 'azul', vale: (r) => r.situacao === 'pendente' },
  { id: 'aprovada', rotulo: 'Aprovadas', tom: 'verde', Icone: Check, vale: (r) => r.situacao === 'aprovada' },
  { id: 'rejeitada', rotulo: 'Rejeitadas', tom: 'vermelho', Icone: X, vale: (r) => r.situacao === 'rejeitada' },
]

export function Decisoes() {
  return (
    <TelaDeRegistros id="decisoes-e-aprovacoes" cartoes={DAS_DECISOES} filtros={['tipo']} extraDoDetalhe={(r, ctx) => <Votacao registro={r} ctx={ctx} />}>
      {(ctx) => (
        <Grade
          registros={ctx.visiveis.toSorted(
            (a, b) => esperaVoce(b, ctx) - esperaVoce(a, ctx) || encerrado(a) - encerrado(b) || (encerrado(a) ? 0 : (a.prazo || '9').localeCompare(b.prazo || '9')) || b.id - a.id,
          )}
        >
          {(r) => {
            const quem = r.dados.aprovadores ?? []
            const sim = r.respostas.filter((x) => x.resposta === 'aprovado').length
            return (
              <Cartao
                registro={r}
                ctx={ctx}
                rotuloDoPrazo="Decidir até"
                selos={esperaVoce(r, ctx) && <Selo tom="laranja">Esperando você</Selo>}
                meta={
                  <>
                    <span>{opcaoDe(r, 'tipo')?.rotulo}</span>
                    {r.dados.valor ? <span>{reais(r.dados.valor / 100)}</span> : null}
                    {quem.length > 0 && r.situacao === 'pendente' && (
                      <span>
                        {sim} de {quem.length} {quem.length === 1 ? 'aprovação' : 'aprovações'}
                      </span>
                    )}
                  </>
                }
              >
                {r.dados.descricao && <p className="cartaoq__texto exc-curto">{r.dados.descricao}</p>}
              </Cartao>
            )
          }}
        </Grade>
      )}
    </TelaDeRegistros>
  )
}

/** Quem aprova, o que cada um respondeu e a resposta de quem esta vendo. */
function Votacao({ registro: r, ctx }) {
  const { pessoaPorId } = useDados()
  const [rejeitando, setRejeitando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const { enviando, erro, enviar } = useEnvio()
  const quem = useMemo(() => [...new Set([...(r.dados.aprovadores ?? []), ...r.respostas.map((x) => x.usuarioId)])], [r])
  if (quem.length === 0) return null
  const votar = (resposta) => enviar(async () => ctx.trocar(await responder(r, { resposta, comentario: motivo })))
  return (
    <section>
      <h3>Aprovação</h3>
      <ul className="exc-votos">
        {quem.map((id) => {
          const voto = votoDe(r, id)
          return (
            <li key={id}>
              {voto?.pessoa ?? pessoaPorId(id)?.nome ?? 'Pessoa removida'}
              {voto ? <Selo tom={voto.resposta === 'aprovado' ? 'verde' : 'vermelho'}>{voto.resposta === 'aprovado' ? 'Aprovou' : 'Rejeitou'}</Selo> : <Selo>Falta responder</Selo>}
              {voto && <small>{dataHora(voto.em)}</small>}
              {voto?.comentario && <p>{voto.comentario}</p>}
            </li>
          )
        })}
      </ul>
      {esperaVoce(r, ctx) && (
        <div className="exc-andamento">
          <CampoArea
            rotulo={rejeitando ? 'Por que rejeitar' : 'Comentário (opcional)'}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            maxLength={1000}
            linhas={2}
          />
          <div className="dtrocar">
            <button type="button" className="acao acao--padrao" disabled={enviando} onClick={() => votar('aprovado')}>
              <Check size={15} aria-hidden="true" />
              Aprovar
            </button>
            {/* rejeitar precisa do motivo: sem ele, o campo muda de nome e espera */}
            <button type="button" className="acao acao--fraca" disabled={enviando || (rejeitando && !motivo.trim())} onClick={() => (motivo.trim() ? votar('rejeitado') : setRejeitando(true))}>
              <X size={15} aria-hidden="true" />
              Rejeitar
            </button>
          </div>
          <Erro>{erro}</Erro>
        </div>
      )}
    </section>
  )
}
