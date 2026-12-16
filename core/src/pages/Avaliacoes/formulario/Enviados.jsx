import { useEffect, useState } from 'react'
import { BellRing, Send, X } from 'lucide-react'
import Avatar from '@/components/Avatar/Avatar'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { CopiarLink, EscolhaDeMeios, MEIOS, NOME_DO_MEIO, ResultadoDoEnvio } from '@/components/FormularioEquipe/ModalEnviarEquipe'
import { useDados } from '@/context/DadosContext'
import { cancelarEnvio, carregarPessoas, lembrarFormulario } from '@/services/formulariosService'
import { dataHora } from '@/utils/formato'

/* ============================================================
   A aba "Enviados" do formulario da equipe: para quem foi, em que pe esta
   cada um, o link de quem falta e o lembrete.

   No anonimo a lista so diz para quem foi: quem abriu e quem respondeu nem
   chega a esta tela (server/formularioEquipe.js).

   No do cliente (atualizacao 80) cada linha e uma empresa, e nao ha
   lembrete: o link de quem falta se copia daqui.
   ============================================================ */

const estadoDo = (e) => {
  if (e.respondidoEm) return { cor: 'verde', rotulo: 'Respondeu', quando: e.respondidoEm }
  if (e.abertoEm) return { cor: 'amarelo', rotulo: 'Abriu e não respondeu', quando: e.abertoEm }
  if (e.falhou) return { cor: 'vermelho', rotulo: 'Não saiu', quando: e.criadoEm }
  if (e.enviadoEm) return { cor: 'amarelo', rotulo: 'Enviado', quando: e.enviadoEm }
  return { cor: 'amarelo', rotulo: 'Link gerado', quando: e.criadoEm }
}

const FILTROS = [
  { id: 'todos', rotulo: 'Todos', confere: () => true },
  { id: 'faltam', rotulo: 'Faltam responder', confere: (e) => !e.respondidoEm },
  { id: 'responderam', rotulo: 'Responderam', confere: (e) => Boolean(e.respondidoEm) },
]

function ModalLembrar({ aberto, aoFechar, id, faltam, anonimo, aoMudar }) {
  const [canais, setCanais] = useState(null)
  const [meios, setMeios] = useState([])
  const [recado, setRecado] = useState('')
  const [feito, setFeito] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (!aberto) return
    setFeito(null)
    setErro('')
    setRecado('')
    setCanais(null)
    carregarPessoas(id)
      .then((d) => {
        setCanais(d.canais)
        setMeios(MEIOS.filter((m) => m.id !== 'whatsapp' && d.canais[m.id]).map((m) => m.id))
      })
      .catch((e) => setErro(e.message))
  }, [aberto, id])

  const aoConectarTeams = async () => {
    const d = await carregarPessoas(id)
    setCanais(d.canais)
    if (d.canais.teams) setMeios((atual) => [...new Set([...atual, 'teams'])])
  }

  const lembrar = async () => {
    setOcupado(true)
    setErro('')
    try {
      setFeito(await lembrarFormulario(id, { meios, recado }))
      aoMudar()
    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupado(false)
    }
  }

  const pessoas = (n) => `${n} pessoa${n === 1 ? '' : 's'}`

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Lembrar quem falta" subtitulo={`${pessoas(faltam)} ainda não ${faltam === 1 ? 'respondeu' : 'responderam'}`} largura={520}>
      <div className="fc">
        {feito ? (
          <>
            <p className="fc__ok">Lembrete enviado para {pessoas(feito.lembrados)}.</p>
            {!anonimo && feito.resultados.length > 0 && <ResultadoDoEnvio resultados={feito.resultados} />}
          </>
        ) : (
          canais && (
            <>
              <EscolhaDeMeios canais={canais} meios={meios} aoMudar={setMeios} aoConectar={aoConectarTeams} />
              <label className="ee-recado">
                <span>Recado (opcional)</span>
                <textarea
                  rows={2}
                  maxLength={600}
                  value={recado}
                  onChange={(e) => setRecado(e.target.value)}
                  placeholder="Ainda falta a sua resposta neste formulário."
                />
              </label>
            </>
          )
        )}
        {!canais && !erro && <p className="fc__nota">Carregando...</p>}
        {erro && (
          <p className="fc__erro" role="alert">
            {erro}
          </p>
        )}
        <footer className="fc__acoes">
          {feito ? (
            <Button onClick={aoFechar}>Fechar</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={aoFechar}>
                Cancelar
              </Button>
              <Button onClick={lembrar} loading={ocupado} disabled={!canais}>
                Enviar lembrete
              </Button>
            </>
          )}
        </footer>
      </div>
    </Modal>
  )
}

export default function Enviados({ id, formulario, doCliente = false, lidas, encerrado, aoMudar, aoEnviar }) {
  const { pessoaPorId } = useDados()
  const [filtro, setFiltro] = useState('todos')
  const [lembrando, setLembrando] = useState(false)
  const [cancelando, setCancelando] = useState(null)
  const { anonimo } = formulario
  const faltam = lidas.enviados - lidas.respondidos

  if (lidas.enviados === 0) {
    return (
      <div className="avaliacoes__vazio rf-vazio">
        <p>O formulário ainda não foi enviado para ninguém.</p>
        <button type="button" className="ef-botao ef-botao--forte" onClick={aoEnviar}>
          Enviar
        </button>
      </div>
    )
  }

  const filtrados = lidas.envios.filter(FILTROS.find((f) => f.id === filtro).confere)

  return (
    <div className="rf">
      <div className="rf-topo">
        {anonimo ? (
          <p className="rf-fraco">
            {lidas.respondidos} de {lidas.enviados} responderam. Formulário anônimo: a lista não diz quem.
          </p>
        ) : (
          <div className="rf-modos" role="group" aria-label="Filtrar">
            {FILTROS.map((f) => (
              <button key={f.id} type="button" aria-pressed={filtro === f.id} className={`chip ${filtro === f.id ? 'is-atual' : ''}`.trim()} onClick={() => setFiltro(f.id)}>
                {f.rotulo} ({lidas.envios.filter(f.confere).length})
              </button>
            ))}
          </div>
        )}
        <span className="ef-espaco" />
        {faltam > 0 && !encerrado && !doCliente && (
          <button type="button" className="ef-botao" onClick={() => setLembrando(true)}>
            <BellRing size={16} aria-hidden="true" />
            <span>Lembrar quem falta</span>
          </button>
        )}
        <button type="button" className="ef-botao" onClick={aoEnviar}>
          <Send size={16} aria-hidden="true" />
          <span>{doCliente ? 'Enviar para outro cliente' : 'Enviar para mais pessoas'}</span>
        </button>
      </div>

      <ul className="rf-envios">
        {filtrados.map((e) => {
          const estado = anonimo ? null : estadoDo(e)
          return (
            <li key={e.id}>
              <Avatar nome={e.nome} foto={pessoaPorId(e.usuarioId)?.foto} tamanho={34} />
              <span className="rf-envios__quem">
                <strong>{e.nome}</strong>
                <span className="rf-fraco">
                  {[e.obra && `Obra ${e.obra}`, e.setor, e.para, e.meios.length > 0 ? `pelo ${e.meios.map((m) => NOME_DO_MEIO[m]).join(', ')}` : null].filter(Boolean).join(' · ')}
                </span>
              </span>
              {estado && (
                <span className="rf-envios__estado">
                  <span className={`fc__estado fc__estado--${estado.cor}`}>{estado.rotulo}</span>
                  <span className="rf-fraco">{dataHora(estado.quando)}</span>
                </span>
              )}
              <span className="rf-envios__acoes">
                {e.link && !encerrado && <CopiarLink link={e.link} />}
                {!anonimo && !e.respondidoEm && (
                  <button type="button" className="ef-icone" onClick={() => setCancelando(e)} title="Cancelar o link" aria-label={`Cancelar o link de ${e.nome}`}>
                    <X size={17} aria-hidden="true" />
                  </button>
                )}
              </span>
            </li>
          )
        })}
        {filtrados.length === 0 && <li className="rf-fraco">Ninguém por aqui.</li>}
      </ul>

      <ModalLembrar aberto={lembrando} aoFechar={() => setLembrando(false)} id={id} faltam={faltam} anonimo={anonimo} aoMudar={aoMudar} />
      <Confirma
        aberto={Boolean(cancelando)}
        titulo="Cancelar este link?"
        mensagem={`O link de ${cancelando?.nome ?? ''} deixa de abrir${doCliente ? '' : ', e o aviso sai do sino'}. Dá para enviar de novo depois.`}
        rotuloConfirmar="Cancelar o link"
        aoConfirmar={async () => {
          await cancelarEnvio(id, cancelando.id)
          await aoMudar()
        }}
        aoFechar={() => setCancelando(null)}
      />
    </div>
  )
}
