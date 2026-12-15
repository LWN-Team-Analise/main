import { useEffect, useMemo, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import { CampoSelecao } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { clientesParaEscolher, localDoEndereco } from '@/domain/clientes'
import { ETAPA_DA_AVALIACAO, FORMULARIOS, MEIO_DE_CONTATO, estadoDoEnvio } from '@/domain/formularios'
import { naEtapaDaAvaliacao, obraCancelada, tituloDaObra } from '@/domain/obras'
import { gerarFormulario, mandarEnvio, marcarManual } from '@/services/enviosService'
import { dataHora } from '@/utils/formato'
import EscolhaDaObra from './EscolhaDaObra'
import './FormularioCliente.css'

/* ============================================================
   "Enviar formulário para o cliente" (atualizacao 67)

   O mesmo pop-up nas Avaliacoes ("Compartilhe sua experiência") e na
   obra (a pesquisa de satisfacao da 5a etapa):

     1. a empresa — escolhida na lista (Avaliacoes) ou a da obra — e os
        dados dela, para conferir. Em Avaliacoes, tambem a obra dela que
        esta na 5a etapa (opcional): a nota aparece na obra;
     2. Confirmar gera o link aleatorio (/core/pesquisa/<token>), que
        aparece com o "Copiar";
     3. automatico: escolhe-se o contato do cadastro (WhatsApp ou
        e-mail) e o site manda; manual: a equipe leva o link ao cliente.

   Na obra a pesquisa e uma so: abrir de novo traz a mesma (o servidor
   devolve a que ja existe), com o estado dela.
   ============================================================ */

const COPIA_DURA = 1800

/* por que o contato nao serve para o automatico (o mesmo que o servidor
   confere em contatoNaoServe) */
function motivoDoContato(k, canais) {
  if (k.meio === 'ligacao') return 'Ligação: a equipe liga'
  if (!k.automatico) return 'Marcado como manual no cadastro'
  if (!String(k.nome ?? '').trim()) return 'Falta o nome do contato no cadastro'
  if (k.meio === 'whatsapp' && !canais.whatsapp) return 'WhatsApp ainda não conectado'
  if (k.meio === 'email' && !canais.email) return 'E-mail não configurado neste servidor'
  return null
}

function DadosDaEmpresa({ cliente, matriz, setor }) {
  if (!cliente) return null
  /* a unidade sem contato proprio usa os do cliente dela */
  const contatos = (cliente.contatos?.length ? cliente.contatos : matriz?.contatos) ?? []
  const local = localDoEndereco(cliente)
  return (
    <div className="fc__empresa">
      <div className="fc__empresa-topo">
        {cliente.logo ? (
          <img className="fc__empresa-logo" src={cliente.logo} alt="" />
        ) : (
          <span className="fc__empresa-logo fc__empresa-logo--vazia" aria-hidden="true">
            {String(cliente.nome ?? '?').slice(0, 1)}
          </span>
        )}
        <div>
          <p className="fc__empresa-nome">{cliente.nome}</p>
          <p className="fc__empresa-sub">{[setor, local].filter(Boolean).join(' · ') || 'Sem setor e endereço'}</p>
        </div>
      </div>
      <dl className="fc__empresa-dados">
        <dt>Contato</dt>
        <dd>
          {contatos.length === 0 ? (
            <span className="fc__fraco">Nenhum contato cadastrado</span>
          ) : (
            <ul className="fc__contatos-mini">
              {contatos.map((k) => (
                <li key={k.id}>
                  <strong>{MEIO_DE_CONTATO[k.meio]?.rotulo ?? k.meio}</strong> {k.valor}
                  {k.nome ? ` — ${k.nome}` : ' — sem nome'}
                  {k.meio !== 'ligacao' && !k.automatico ? ' (manual)' : ''}
                </li>
              ))}
            </ul>
          )}
        </dd>
        {(cliente.pessoas?.length ?? 0) > 0 && (
          <>
            <dt>Pessoas</dt>
            <dd>{cliente.pessoas.map((p) => p.nome).join(', ')}</dd>
          </>
        )}
      </dl>
    </div>
  )
}

export function LinkDoFormulario({ link }) {
  const [copiado, setCopiado] = useState(false)
  useEffect(() => {
    if (!copiado) return undefined
    const t = setTimeout(() => setCopiado(false), COPIA_DURA)
    return () => clearTimeout(t)
  }, [copiado])
  if (!link) return null
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopiado(true)
    } catch {
      /* sem permissao de area de transferencia: o campo fica selecionavel */
    }
  }
  return (
    <div className="fc__link">
      <input readOnly value={link} aria-label="Link do formulário" onFocus={(e) => e.target.select()} />
      <button type="button" className="fc__link-botao" onClick={copiar}>
        {copiado ? 'Copiado!' : 'Copiar'}
      </button>
      <a className="fc__link-botao" href={link} target="_blank" rel="noreferrer">
        Abrir
      </a>
    </div>
  )
}

/**
 * `tipo`: 'experiencia' (escolhe-se a empresa) ou 'satisfacao' (a da obra,
 * `obraId`). `clienteId` fixa a empresa. `aoMudar(envio)` avisa a tela de
 * tras a cada passo gravado. `autoConfirmar`: a pesquisa da obra ja existe —
 * o pop-up abre direto no link e no estado dela.
 */
export default function ModalEnviarFormulario({
  aberto,
  aoFechar,
  tipo = 'experiencia',
  obraId = null,
  clienteId = null,
  autoConfirmar = false,
  aoMudar,
}) {
  const { clientes, clientePorId, obras, obraPorId, roteiroDaObra, setores } = useDados()
  const obra = obraId ? obraPorId?.(obraId) ?? null : null
  const fixo = tipo === 'satisfacao' ? obra?.clienteId ?? clienteId : clienteId

  const [escolhido, setEscolhido] = useState('')
  const [obraEscolhida, setObraEscolhida] = useState('')
  const [envio, setEnvio] = useState(null)
  const [contatos, setContatos] = useState([])
  const [canais, setCanais] = useState({ email: false, whatsapp: false })
  const [passo, setPasso] = useState('empresa')
  const [contatoId, setContatoId] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState('')

  /* abre do comeco a cada vez */
  useEffect(() => {
    if (!aberto) return
    setEscolhido(fixo ? String(fixo) : '')
    setObraEscolhida('')
    setEnvio(null)
    setContatos([])
    setPasso('empresa')
    setContatoId('')
    setErro('')
    setFeito('')
    if (autoConfirmar && fixo) confirmar(String(fixo))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto])

  const opcoes = useMemo(
    () =>
      clientesParaEscolher(clientes, escolhido)
        .map((c) => ({ valor: String(c.id), rotulo: c.nome }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
    [clientes, escolhido],
  )

  /* o cliente so avalia a obra que chegou a 5a etapa (a API confere) */
  const escolheObra = tipo === 'experiencia' && !obraId
  const paraAvaliar = useMemo(
    () =>
      !aberto || !escolheObra
        ? []
        : obras
            .filter((o) => !obraCancelada(o) && naEtapaDaAvaliacao(roteiroDaObra(o), o))
            .map((o) => ({
              id: String(o.id),
              clienteId: String(o.clienteId),
              titulo: tituloDaObra(o, clientePorId(o.clienteId)),
              detalhe: o.descricao || `${ETAPA_DA_AVALIACAO}ª etapa`,
            }))
            .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR')),
    [aberto, escolheObra, obras, roteiroDaObra, clientePorId],
  )
  const obrasDaEmpresa = escolhido ? paraAvaliar.filter((o) => o.clienteId === escolhido) : paraAvaliar

  const cliente = escolhido ? clientePorId(escolhido) : null
  const matriz = cliente?.matrizId ? clientePorId(cliente.matrizId) : null
  const setor = cliente ? setores.find((s) => String(s.id) === String(cliente.setorId ?? matriz?.setorId))?.nome : null
  const formulario = FORMULARIOS[tipo]

  const atualizar = (novo) => {
    setEnvio(novo)
    aoMudar?.(novo)
  }

  const confirmar = async (qual = escolhido) => {
    if (!qual) {
      setErro('Escolha a empresa.')
      return
    }
    setOcupado(true)
    setErro('')
    try {
      const r = await gerarFormulario({ tipo, clienteId: qual, obraId: obraId ?? (obraEscolhida || null) })
      setContatos(r.contatos)
      setCanais(r.canais)
      atualizar(r.envio)
      const primeiro = r.contatos.find((k) => !motivoDoContato(k, r.canais))
      setContatoId(primeiro ? primeiro.id : '')
      setPasso('link')
    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupado(false)
    }
  }

  const mandar = async () => {
    if (!contatoId) {
      setErro('Escolha o contato.')
      return
    }
    setOcupado(true)
    setErro('')
    try {
      const novo = await mandarEnvio(envio.id, contatoId)
      atualizar(novo)
      const k = contatos.find((c) => c.id === contatoId)
      setFeito(`Enviado para ${k?.nome || k?.valor} por ${MEIO_DE_CONTATO[k?.meio]?.rotulo ?? 'mensagem'}.`)
      setPasso('feito')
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
      atualizar(await marcarManual(envio.id))
      setFeito('Combinado: a equipe entra em contato com o cliente. Copie o link acima e mande a ele.')
      setPasso('feito')
    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupado(false)
    }
  }

  const estado = envio ? estadoDoEnvio(envio) : null
  const respondido = Boolean(envio?.respondidoEm)

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Enviar formulário para o cliente"
      subtitulo={formulario?.titulo}
      largura={560}
    >
      <div className="fc">
        {passo === 'empresa' && (
          <>
            {!fixo && (
              <CampoSelecao
                rotulo="Empresa"
                value={escolhido}
                onChange={(e) => {
                  setEscolhido(e.target.value)
                  setObraEscolhida('')
                  setErro('')
                }}
                opcoes={opcoes}
                vazio="Escolha a empresa..."
              />
            )}
            {obra && <p className="fc__nota">Obra: {obra.proposta ? `${cliente?.nome ?? ''} - ${obra.proposta}` : cliente?.nome}</p>}
            {escolheObra && (
              <EscolhaDaObra
                obras={obrasDaEmpresa}
                escolhida={obraEscolhida}
                porqueNao={
                  obrasDaEmpresa.length > 0
                    ? ''
                    : `Nenhuma obra ${escolhido ? 'desta empresa ' : ''}na ${ETAPA_DA_AVALIACAO}ª etapa agora`
                }
                nota={`A nota vai aparecer na ${ETAPA_DA_AVALIACAO}ª etapa da obra.`}
                aoEscolher={(id) => {
                  setObraEscolhida(id)
                  /* a empresa e a da obra */
                  if (id) setEscolhido(paraAvaliar.find((o) => o.id === id).clienteId)
                  setErro('')
                }}
              />
            )}
            <DadosDaEmpresa cliente={cliente} matriz={matriz} setor={setor} />
            {erro && (
              <p className="fc__erro" role="alert">
                {erro}
              </p>
            )}
            <footer className="fc__acoes">
              <Button variant="ghost" onClick={aoFechar}>
                Cancelar
              </Button>
              <Button onClick={() => confirmar()} loading={ocupado} disabled={!escolhido}>
                Confirmar
              </Button>
            </footer>
          </>
        )}

        {passo !== 'empresa' && envio && (
          <>
            <p className="fc__nota">
              <strong>{envio.clienteNome}</strong>
              {envio.obraProposta && <span>Obra {envio.obraProposta}</span>}
              {estado && <span className={`fc__estado fc__estado--${estado.cor}`}>{estado.rotulo}</span>}
            </p>
            <LinkDoFormulario link={envio.link} />
            {!respondido && (
              <p className="fc__nota fc__fraco">O link vale para uma resposta. Para responder de novo, gere outro.</p>
            )}
            {respondido && <p className="fc__ok">O cliente respondeu em {dataHora(envio.respondidoEm)}. As respostas estão em Avaliações.</p>}
            {!respondido && envio.enviadoEm && passo === 'link' && (
              <p className="fc__nota">
                {envio.situacao === 'manual' ? 'Com a equipe desde' : 'Enviado em'} {dataHora(envio.enviadoEm)}
                {envio.destino ? ` para ${envio.contatoNome || envio.destino}` : ''}. Dá para mandar de novo.
              </p>
            )}
          </>
        )}

        {passo === 'link' && envio && !respondido && (
          <>
            <p className="fc__pergunta">Como enviar ao cliente?</p>
            <div className="fc__modos">
              <button type="button" className="fc__modo" onClick={() => setPasso('contato')}>
                <strong>Automático</strong>
                <span>O sistema manda pelo contato do cadastro (WhatsApp ou e-mail).</span>
              </button>
              <button type="button" className="fc__modo" onClick={manual} disabled={ocupado}>
                <strong>Manual</strong>
                <span>Nós mesmos entraremos em contato com o cliente.</span>
              </button>
            </div>
            {erro && (
              <p className="fc__erro" role="alert">
                {erro}
              </p>
            )}
          </>
        )}

        {passo === 'contato' && envio && (
          <>
            <p className="fc__pergunta">Para qual contato?</p>
            {contatos.length === 0 ? (
              <p className="fc__aviso">
                Este cliente não tem contato cadastrado. Cadastre em Clientes (Contato com o cliente) ou envie manualmente.
              </p>
            ) : (
              <ul className="fc__escolhas" role="radiogroup" aria-label="Contato">
                {contatos.map((k) => {
                  const porque = motivoDoContato(k, canais)
                  return (
                    <li key={k.id}>
                      <label className={`fc__escolha ${porque ? 'is-travada' : ''}`.trim()}>
                        <input
                          type="radio"
                          name="contato"
                          value={k.id}
                          checked={contatoId === k.id}
                          disabled={Boolean(porque)}
                          onChange={() => setContatoId(k.id)}
                        />
                        <span>
                          <strong>{MEIO_DE_CONTATO[k.meio]?.rotulo}</strong> {k.valor}
                          {k.nome ? ` — ${k.nome}` : ''}
                          {porque && <em>{porque}</em>}
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            )}
            {erro && (
              <p className="fc__erro" role="alert">
                {erro}
              </p>
            )}
            <footer className="fc__acoes">
              <Button variant="ghost" onClick={() => setPasso('link')}>
                Voltar
              </Button>
              <Button onClick={mandar} loading={ocupado} disabled={!contatoId}>
                Enviar
              </Button>
            </footer>
          </>
        )}

        {passo === 'feito' && (
          <>
            <p className="fc__ok">{feito}</p>
            <footer className="fc__acoes">
              <Button onClick={aoFechar}>Fechar</Button>
            </footer>
          </>
        )}

        {passo === 'link' && respondido && (
          <footer className="fc__acoes">
            <Button onClick={aoFechar}>Fechar</Button>
          </footer>
        )}
      </div>
    </Modal>
  )
}
