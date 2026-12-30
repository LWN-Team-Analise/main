import { ThumbsUp } from 'lucide-react'
import { Selo, useEnvio } from '@/components/Quadro/Quadro'
import { useDados } from '@/context/DadosContext'
import { conformidade, encerrado, marcadas, opcaoDe } from '@/domain/registrosExcelencia'
import { responder } from '@/services/excelenciaService'
import { dataBR } from '@/utils/formato'
import TelaDeRegistros, { Barra, Cartao, Grade, Levar, QuadroDeSituacoes } from './pecas/TelaDeRegistros'

/* ============================================================
   Auditorias e Melhoria Continua: Auditorias, Ocorrencias, Planos de Acao e
   Melhorias
   ============================================================ */

export function Auditorias() {
  const { cargoPorChave } = useDados()
  return (
    <TelaDeRegistros id="auditorias" filtros={['tipo', 'setor']}>
      {(ctx) => (
        <Grade
          registros={ctx.visiveis.toSorted((a, b) => encerrado(a) - encerrado(b) || (encerrado(a) ? b.prazo.localeCompare(a.prazo) : a.prazo.localeCompare(b.prazo)))}
        >
          {(r) => {
            const conta = conformidade(r.dados.itens)
            return (
              <Cartao
                registro={r}
                ctx={ctx}
                meta={
                  <>
                    <span>{opcaoDe(r, 'tipo')?.rotulo}</span>
                    {r.dados.setor && <span>{cargoPorChave(r.dados.setor)?.nome ?? r.dados.setor}</span>}
                  </>
                }
              >
                {conta.porcento !== null ? (
                  <>
                    <div className="exc-numeros">
                      <strong>{conta.porcento}%</strong>
                      conforme · {conta.vistos} de {conta.total} verificados
                    </div>
                    <Barra valor={conta.porcento} tom={conta.naoConformes ? 'laranja' : 'verde'} rotulo={`${conta.porcento}% conforme`} />
                    {conta.naoConformes > 0 && (
                      <div className="cartaoq__meta">
                        <Selo tom="vermelho">
                          {conta.naoConformes} {conta.naoConformes === 1 ? 'não conforme' : 'não conformes'}
                        </Selo>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="cartaoq__texto">{conta.total ? `${conta.total} itens para verificar` : 'Sem lista de verificação ainda.'}</p>
                )}
              </Cartao>
            )
          }}
        </Grade>
      )}
    </TelaDeRegistros>
  )
}

export function Ocorrencias() {
  return (
    <TelaDeRegistros
      id="ocorrencias"
      filtros={['tipo', 'gravidade', 'setor']}
      cartoes={[
        { id: 'abertas', rotulo: 'Sem solução', tom: 'laranja', vale: (r) => !encerrado(r) },
        { id: 'graves', rotulo: 'Altas ou críticas', tom: 'vermelho', vale: (r) => !encerrado(r) && ['alta', 'critica'].includes(r.dados.gravidade) },
        { id: 'atrasados', rotulo: 'Atrasadas', tom: 'vermelho', vale: (r, { hoje }) => Boolean(r.prazo && r.prazo < hoje && !encerrado(r)) },
        { id: 'resolvida', rotulo: 'Resolvidas', tom: 'verde', vale: (r) => r.situacao === 'resolvida' },
      ]}
    >
      {(ctx) => (
        <QuadroDeSituacoes ctx={ctx}>
          {(r, proxima) => {
            const gravidade = opcaoDe(r, 'gravidade')
            return (
              <Cartao
                registro={r}
                ctx={ctx}
                semSituacao
                selos={<Selo tom={gravidade.tom}>{gravidade.rotulo}</Selo>}
                meta={
                  <>
                    <span>{opcaoDe(r, 'tipo')?.rotulo}</span>
                    <span>Aconteceu em {dataBR(r.dados.ocorreuEm)}</span>
                  </>
                }
                /* resolver pede a causa: e no detalhe que ela se escreve */
                rodape={proxima && <Levar registro={r} proxima={proxima.rotulo === 'Resolvida' && !r.dados.causa ? { rotulo: 'Resolver', levar: () => ctx.abrir(r.id) } : proxima} />}
              />
            )
          }}
        </QuadroDeSituacoes>
      )}
    </TelaDeRegistros>
  )
}

export function Planos() {
  return (
    <TelaDeRegistros id="planos-de-acao">
      {(ctx) => (
        <QuadroDeSituacoes ctx={ctx}>
          {(r, proxima) => {
            const total = r.dados.acoes?.length ?? 0
            const feitas = marcadas(r.dados.acoes)
            return (
              <Cartao registro={r} ctx={ctx} semSituacao rodape={!encerrado(r) && proxima && <Levar registro={r} proxima={proxima} />}>
                {total > 0 && (
                  <>
                    <Barra valor={(feitas / total) * 100} tom={feitas === total ? 'verde' : 'azul'} rotulo={`${feitas} de ${total} ações feitas`} />
                    <div className="cartaoq__meta">
                      {feitas} de {total} {total === 1 ? 'ação feita' : 'ações feitas'}
                    </div>
                  </>
                )}
              </Cartao>
            )
          }}
        </QuadroDeSituacoes>
      )}
    </TelaDeRegistros>
  )
}

export function Melhorias() {
  return (
    <TelaDeRegistros id="melhorias" filtros={['setor', 'impacto', 'esforco']}>
      {(ctx) => {
        /* as mais apoiadas na frente */
        const ordenado = { ...ctx, visiveis: ctx.visiveis.toSorted((a, b) => b.respostas.length - a.respostas.length || b.id - a.id) }
        return (
          <QuadroDeSituacoes ctx={ordenado}>
            {(r, proxima) => {
              const impacto = opcaoDe(r, 'impacto')
              const esforco = opcaoDe(r, 'esforco')
              return (
                <Cartao
                  registro={r}
                  ctx={ctx}
                  semSituacao
                  meta={
                    <>
                      {impacto && <span>Ganho {impacto.rotulo.toLowerCase()}</span>}
                      {esforco && <span>Esforço {esforco.rotulo.toLowerCase()}</span>}
                    </>
                  }
                  rodape={
                    <>
                      <Apoio registro={r} ctx={ctx} />
                      {!encerrado(r) && <Levar registro={r} proxima={proxima} />}
                    </>
                  }
                />
              )
            }}
          </QuadroDeSituacoes>
        )
      }}
    </TelaDeRegistros>
  )
}

function Apoio({ registro: r, ctx }) {
  const { enviando, erro, enviar } = useEnvio()
  const meu = r.respostas.some((x) => x.usuarioId === ctx.eu)
  return (
    <button
      type="button"
      className={`chip ${meu ? 'is-atual' : ''}`.trim()}
      aria-pressed={meu}
      aria-label={`${meu ? 'Tirar o apoio de' : 'Apoiar'} ${r.titulo}: ${r.respostas.length}`}
      title={erro || r.respostas.map((x) => x.pessoa).join(', ') || 'Apoiar a ideia'}
      disabled={enviando}
      onClick={() => enviar(async () => ctx.trocar(await responder(r)))}
    >
      <ThumbsUp size={13} aria-hidden="true" /> {r.respostas.length}
    </button>
  )
}
