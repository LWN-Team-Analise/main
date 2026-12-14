import { useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import { MEIO_DE_CONTATO, NOME_DO_ENVIO } from '@/domain/formularios'
import { mandarPendentes } from '@/services/enviosService'
import './FormularioCliente.css'

/* ============================================================
   As tarefas automaticas que esperavam o cadastro do cliente
   (atualizacao 67)

   A mensagem da 2a etapa (ou a pesquisa da 5a) nao sai quando o contato
   esta sem nome: a Excelencia e avisada. Quem salva o cadastro com o
   nome agora ve este pop-up — "Sim" manda na hora; "Não" deixa pendente,
   a vista em Avaliacoes > Formularios, para mandar depois.
   ============================================================ */

const nomeDaTarefa = (e) => (e.tipo === 'apresentacao' ? 'Mensagem de apresentação (Contato com o cliente)' : NOME_DO_ENVIO[e.tipo])
const daObra = (e) => (e.obraProposta ? `${e.clienteNome} - ${e.obraProposta}` : e.clienteNome)

export default function ModalPendentes({ pendentes, aoFechar }) {
  const [ocupado, setOcupado] = useState(false)
  const [resultados, setResultados] = useState(null)
  const [erro, setErro] = useState('')
  const lista = pendentes ?? []

  const enviar = async () => {
    setOcupado(true)
    setErro('')
    try {
      setResultados(await mandarPendentes(lista.map((e) => e.id)))
    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupado(false)
    }
  }

  const fechar = () => {
    setResultados(null)
    setErro('')
    aoFechar()
  }

  return (
    <Modal aberto={lista.length > 0} aoFechar={fechar} titulo="Tarefas automáticas pendentes" largura={500}>
      <div className="fc">
        {!resultados && (
          <p className="fc__nota">
            {lista.length === 1 ? 'Esta mensagem esperava' : 'Estas mensagens esperavam'} o cadastro do cliente. Enviar agora?
          </p>
        )}
        <ul className="fc__pendentes">
          {lista.map((e) => {
            const r = resultados?.find((x) => String(x.id) === String(e.id))
            return (
              <li key={e.id} className="fc__pendente">
                <strong>{nomeDaTarefa(e)}</strong>
                <span>Obra {daObra(e)}</span>
                {e.para && (
                  <span>
                    Para {e.para.nome} · {MEIO_DE_CONTATO[e.para.meio]?.rotulo} {e.para.valor}
                  </span>
                )}
                {r && (r.ok ? <span className="fc__estado fc__estado--verde">Enviado</span> : <span className="fc__estado fc__estado--vermelho">{r.motivo ?? 'Não foi possível enviar'}</span>)}
              </li>
            )
          })}
        </ul>
        {erro && (
          <p className="fc__erro" role="alert">
            {erro}
          </p>
        )}
        <footer className="fc__acoes">
          {resultados ? (
            <Button onClick={fechar}>Fechar</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={fechar} disabled={ocupado}>
                Não
              </Button>
              <Button onClick={enviar} loading={ocupado}>
                Sim, enviar
              </Button>
            </>
          )}
        </footer>
      </div>
    </Modal>
  )
}
