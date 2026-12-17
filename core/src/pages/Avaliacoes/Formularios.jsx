import { useCallback, useEffect, useMemo, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import { LinkDoFormulario } from '@/components/FormularioCliente/ModalEnviarFormulario'
import { useDados } from '@/context/DadosContext'
import { MEIO_DE_CONTATO, PENDENCIA, estadoDoEnvio, nomeDoEnvio as nomeDoFormulario, perguntasERespostas } from '@/domain/formularios'
import { carregarEnvios, excluirEnvio, mandarPendentes, marcarManual, marcarVista } from '@/services/enviosService'
import { dataHora, hojeISO } from '@/utils/formato'
import { baixarPlanilha } from '@/utils/planilha'
import ListaDeFormularios from './ListaDeFormularios'
import { abasDosMontados } from './formulario/planilhaDaEquipe'
import { abasDosFormularios, respondidosNaPlanilha } from './planilhaFormularios'
import '@/components/FormularioCliente/FormularioCliente.css'
import './Formularios.css'

/* ============================================================
   Avaliacoes > Formularios > Do cliente (atualizacao 67)

   Em cima, os formularios que podem ir ao cliente: os dois de sempre e os
   montados no site (atualizacao 80). Embaixo, tudo o que o site mandou ao cliente: a mensagem de apresentacao da
   2a etapa, o "Compartilhe sua experiência" e a pesquisa de satisfacao
   da 5a etapa — com o estado de cada um e, respondido, as respostas.
   O que ficou pendente (WhatsApp ainda nao ligado, contato sem nome,
   falha) sai daqui pelo "Enviar agora". O "Exportar planilha" baixa as
   respostas no formato da planilha do Microsoft Forms
   (planilhaFormularios.js) — so para quem ve as respostas.
   ============================================================ */

const SUBFILTROS = [
  { valor: 'todos', rotulo: 'Todos' },
  { valor: 'respondidos', rotulo: 'Respondidos' },
  { valor: 'aguardando', rotulo: 'Aguardando resposta' },
  { valor: 'pendentes', rotulo: 'Pendentes' },
]

const ehPendente = (e) => !e.respondidoEm && (e.situacao === 'pendente' || e.situacao === 'falhou')
const confere = {
  todos: () => true,
  respondidos: (e) => Boolean(e.respondidoEm),
  aguardando: (e) => !e.respondidoEm && e.tipo !== 'apresentacao' && (e.situacao === 'enviado' || e.situacao === 'manual'),
  pendentes: ehPendente,
}

const nomeDoEnvio = (e) => (e.tipo === 'apresentacao' ? 'Mensagem de apresentação' : nomeDoFormulario(e))
const daObra = (e) => (e.obraId ? (e.obraProposta ? `${e.clienteNome} - ${e.obraProposta}` : `obra de ${e.clienteNome}`) : null)

/** NPS do "Compartilhe sua experiência": % de 9-10 menos % de 0-6. */
function nps(envios) {
  const notas = envios.filter((e) => e.tipo === 'experiencia' && e.respondidoEm && e.nota !== null).map((e) => Number(e.nota))
  if (notas.length === 0) return null
  const promotores = notas.filter((n) => n >= 9).length
  const detratores = notas.filter((n) => n <= 6).length
  return { valor: Math.round(((promotores - detratores) / notas.length) * 100), total: notas.length }
}

function mediaDaSatisfacao(envios) {
  const notas = envios.filter((e) => e.tipo === 'satisfacao' && e.respondidoEm && e.nota !== null).map((e) => Number(e.nota))
  if (notas.length === 0) return null
  return { valor: notas.reduce((a, b) => a + b, 0) / notas.length, total: notas.length }
}

/**
 * `recarregar` muda quando a tela de tras manda um formulario novo;
 * `abrirId` abre um envio (o ?resposta= do aviso de resposta).
 */
export default function Formularios({ recarregar = 0, abrirId = null, aoAbrirConsumido }) {
  const { pode } = useDados()
  const [envios, setEnvios] = useState(null)
  const [erro, setErro] = useState('')
  const [subfiltro, setSubfiltro] = useState('todos')
  const [aberto, setAberto] = useState(null)

  const ler = useCallback(async () => {
    try {
      const { envios: lidos } = await carregarEnvios()
      setEnvios(lidos)
      setErro('')
    } catch (e) {
      setErro(e.message)
      setEnvios((atual) => atual ?? [])
    }
  }, [])

  useEffect(() => {
    ler()
  }, [ler, recarregar])

  /* o envio pedido pelo endereco abre quando a lista chega */
  useEffect(() => {
    if (!abrirId || !envios) return
    if (envios.some((e) => e.id === String(abrirId))) setAberto(String(abrirId))
    aoAbrirConsumido?.()
  }, [abrirId, envios, aoAbrirConsumido])

  const lista = useMemo(() => (envios ?? []).filter(confere[subfiltro]), [envios, subfiltro])
  const contagem = useMemo(
    () => Object.fromEntries(SUBFILTROS.map((f) => [f.valor, (envios ?? []).filter(confere[f.valor]).length])),
    [envios],
  )
  const indicadorNps = useMemo(() => nps(envios ?? []), [envios])
  const satisfacao = useMemo(() => mediaDaSatisfacao(envios ?? []), [envios])

  const trocar = (novo) => setEnvios((atual) => (atual ?? []).map((e) => (e.id === novo.id ? novo : e)))
  const tirar = (id) => setEnvios((atual) => (atual ?? []).filter((e) => e.id !== id))
  const envioAberto = aberto ? (envios ?? []).find((e) => e.id === aberto) ?? null : null
  const veRespostas = pode('ver_respostas_cliente')
  const paraExportar = useMemo(() => respondidosNaPlanilha(envios), [envios])
  const exportar = () =>
    baixarPlanilha([...abasDosFormularios(envios ?? []), ...abasDosMontados(envios ?? [])], `formularios-do-cliente-${hojeISO()}.xlsx`)

  return (
    <div className="formularios">
      {pode('editar_avaliacoes') && (
        <>
          <h2 className="formularios__titulo">Formulários</h2>
          <ListaDeFormularios publico="cliente" envios={envios} recarregar={recarregar} />
          <h2 className="formularios__titulo">Enviados</h2>
        </>
      )}
      {(indicadorNps || satisfacao) && (
        <div className="formularios__indicadores">
          {indicadorNps && (
            <div className="formularios__indicador">
              <strong>{indicadorNps.valor}</strong>
              <span>
                NPS · {indicadorNps.total} resposta{indicadorNps.total === 1 ? '' : 's'} do “Compartilhe sua experiência”
              </span>
            </div>
          )}
          {satisfacao && (
            <div className="formularios__indicador">
              <strong>{satisfacao.valor.toFixed(1)}</strong>
              <span>
                satisfação média · {satisfacao.total} pesquisa{satisfacao.total === 1 ? '' : 's'} das obras
              </span>
            </div>
          )}
        </div>
      )}

      <div className="avaliacoes__filtro">
        {SUBFILTROS.map((f) => (
          <button
            key={f.valor}
            type="button"
            className={`chip ${subfiltro === f.valor ? 'is-atual' : ''}`.trim()}
            onClick={() => setSubfiltro(f.valor)}
          >
            {f.rotulo} ({contagem[f.valor] ?? 0})
          </button>
        ))}
        {/* as respostas numa planilha, como a do Forms: na linha dos filtros, a direita */}
        {veRespostas && (
          <button
            type="button"
            className="chip avaliacoes__enviar"
            onClick={exportar}
            disabled={paraExportar === 0}
            title={
              paraExportar === 0
                ? 'Nenhum formulário respondido ainda'
                : 'Baixar as respostas numa planilha do Excel, no formato da planilha do Forms'
            }
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3.5v11.5M7 10.5l5 5 5-5M4.5 20.5h15" />
            </svg>
            Exportar planilha
          </button>
        )}
      </div>

      {erro && <p className="fc__erro">{erro}</p>}

      {envios === null ? (
        <p className="avaliacoes__vazio">Carregando...</p>
      ) : lista.length === 0 ? (
        <p className="avaliacoes__vazio">Nada por aqui.</p>
      ) : (
        <ul className="formularios__lista">
          {lista.map((e) => {
            const estado = estadoDoEnvio(e)
            return (
              <li key={e.id}>
                <button type="button" className="formulario" onClick={() => setAberto(e.id)}>
                  <span className="formulario__topo">
                    <strong>{nomeDoEnvio(e)}</strong>
                    <span className={`fc__estado fc__estado--${estado.cor}`}>{estado.rotulo}</span>
                  </span>
                  <span className="formulario__empresa">{e.clienteNome}</span>
                  {daObra(e) && <span className="formulario__obra">Obra {daObra(e)}</span>}
                  <span className="formulario__base">
                    <span>
                      {e.respondidoEm
                        ? `respondido ${dataHora(e.respondidoEm)}`
                        : e.enviadoEm
                          ? `${e.situacao === 'manual' ? 'com a equipe' : 'enviado'} ${dataHora(e.enviadoEm)}`
                          : `criado ${dataHora(e.criadoEm)}`}
                    </span>
                    {e.respondidoEm && e.nota !== null && <span className="formulario__nota">nota {e.nota}</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <ModalEnvio
        envio={envioAberto}
        podeMexer={pode('editar_avaliacoes')}
        veRespostas={veRespostas}
        aoFechar={() => setAberto(null)}
        aoMudar={trocar}
        aoTirar={tirar}
      />
    </div>
  )
}

function ModalEnvio({ envio, podeMexer, veRespostas, aoFechar, aoMudar, aoTirar }) {
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [apagando, setApagando] = useState(false)

  const id = envio?.id
  const respondido = Boolean(envio?.respondidoEm)
  useEffect(() => {
    setErro('')
    /* aberta a resposta, o aviso dela sai do sino */
    if (id && respondido && veRespostas) marcarVista(id).catch(() => {})
  }, [id, respondido, veRespostas])

  if (!envio) return null
  const estado = estadoDoEnvio(envio)
  const pares = perguntasERespostas(envio.tipo, envio.respostas)

  const enviarAgora = async () => {
    setOcupado(true)
    setErro('')
    try {
      const [r] = await mandarPendentes([envio.id])
      if (r?.envio) aoMudar(r.envio)
      if (!r?.ok) setErro(r?.motivo ?? PENDENCIA[r?.pendencia] ?? 'Não foi possível enviar: confira o contato do cliente.')
    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupado(false)
    }
  }

  const manual = async () => {
    setOcupado(true)
    setErro('')
    try {
      aoMudar(await marcarManual(envio.id))
    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupado(false)
    }
  }

  const apagar = async () => {
    await excluirEnvio(envio.id)
    aoTirar(envio.id)
    aoFechar()
  }

  return (
    <>
      <Modal aberto={Boolean(envio)} aoFechar={aoFechar} titulo={nomeDoEnvio(envio)} subtitulo={envio.clienteNome} largura={600}>
        <div className="fc">
          <p className="fc__nota">
            <span className={`fc__estado fc__estado--${estado.cor}`}>{estado.rotulo}</span>
            {daObra(envio) && <span>Obra {daObra(envio)}</span>}
          </p>

          <dl className="formulario__dados">
            <dt>Criado</dt>
            <dd>
              {dataHora(envio.criadoEm)}
              {envio.origem === 'automatico' ? ' · automático, pela etapa da obra' : envio.criadoPorNome ? ` · por ${envio.criadoPorNome}` : ''}
            </dd>
            {envio.enviadoEm && (
              <>
                <dt>{envio.situacao === 'manual' ? 'Com a equipe' : 'Enviado'}</dt>
                <dd>
                  {dataHora(envio.enviadoEm)}
                  {envio.destino && envio.situacao !== 'manual'
                    ? ` · ${MEIO_DE_CONTATO[envio.meio]?.rotulo ?? ''} ${envio.destino}${envio.contatoNome ? ` (${envio.contatoNome})` : ''}`
                    : ''}
                  {envio.enviadoPorNome ? ` · por ${envio.enviadoPorNome}` : ''}
                </dd>
              </>
            )}
            {envio.abertoEm && (
              <>
                <dt>Aberto</dt>
                <dd>{dataHora(envio.abertoEm)}</dd>
              </>
            )}
            {envio.respondidoEm && (
              <>
                <dt>Respondido</dt>
                <dd>{dataHora(envio.respondidoEm)}</dd>
              </>
            )}
            {envio.erro && envio.situacao === 'falhou' && (
              <>
                <dt>Erro</dt>
                <dd>{envio.erro}</dd>
              </>
            )}
          </dl>

          {envio.link && !respondido && <LinkDoFormulario link={envio.link} />}

          {respondido && !veRespostas && (
            <p className="fc__aviso">
              As respostas do cliente ficam com a Excelência (permissão “Ver as respostas dos formulários do cliente”).
            </p>
          )}

          {veRespostas && pares.length > 0 && (
            <dl className="formulario__respostas">
              {pares.map(([pergunta, resposta]) => (
                <div key={pergunta}>
                  <dt>{pergunta}</dt>
                  <dd>{resposta}</dd>
                </div>
              ))}
            </dl>
          )}

          {erro && (
            <p className="fc__erro" role="alert">
              {erro}
            </p>
          )}

          {podeMexer && (
            <footer className="fc__acoes formulario__acoes">
              <Button variant="ghost" onClick={() => setApagando(true)} disabled={ocupado}>
                Excluir
              </Button>
              <span className="formulario__espaco" />
              {!respondido && envio.situacao !== 'manual' && (
                <Button variant="ghost" onClick={manual} disabled={ocupado}>
                  {envio.tipo === 'apresentacao' ? 'Feito pela equipe' : 'A equipe envia'}
                </Button>
              )}
              {/* o ja enviado nao sai de novo por aqui (o link continua a mao para copiar) */}
              {!respondido && envio.situacao !== 'enviado' && (
                <Button onClick={enviarAgora} loading={ocupado}>
                  {envio.situacao === 'manual' ? 'Enviar pelo sistema' : 'Enviar agora'}
                </Button>
              )}
            </footer>
          )}
        </div>
      </Modal>
      <Confirma
        aberto={apagando}
        nivel={1}
        titulo="Excluir este envio?"
        mensagem={envio.link ? 'O link deixa de abrir para o cliente, e a resposta (se houver) sai da lista.' : 'O registro da mensagem sai da lista.'}
        rotuloConfirmar="Excluir"
        aoConfirmar={apagar}
        aoFechar={() => setApagando(false)}
      />
    </>
  )
}
