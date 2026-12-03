import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import { useAuth } from '@/context/AuthContext'
import { dataHora } from '@/utils/formato'
import * as notifApi from '@/services/notificacoesService'
import './NotificacoesPopup.css'

/**
 * O POP-UP DE NOVAS NOTIFICACOES (atualizacao 60): no primeiro acesso
 * do dia, o que chegou desde o ultimo pop-up — e, quando nao chegou
 * nada, o aviso de que nao ha nada. O "ultima vez" e do SERVIDOR
 * (usuario.notificacoes_vistas_em): vale em todo aparelho.
 *
 * Uma vez por dia por pessoa: a data fica no localStorage, e a marca
 * de "ja mostrei nesta sessao" na memoria — o AppShell monta de novo
 * a cada tela e nem o React estrito (que roda o efeito duas vezes no
 * desenvolvimento) mostra o pop-up duas vezes.
 */
const CHAVE = (userId) => `customers.notificacoes-popup:${userId}`
const jaMostrou = new Set()

const hojeLocal = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function NotificacoesPopup() {
  const { user } = useAuth()
  const navegar = useNavigate()
  const [itens, setItens] = useState(null)

  useEffect(() => {
    const id = user?.id ? String(user.id) : ''
    if (!id || user?.painelTv) return undefined
    const hoje = hojeLocal()
    const marca = `${id}:${hoje}`
    if (jaMostrou.has(marca)) return undefined
    let vivo = true
    try {
      if (localStorage.getItem(CHAVE(id)) === hoje) {
        jaMostrou.add(marca)
        return undefined
      }
    } catch {
      /* storage bloqueado: a memoria segura a sessao */
    }
    jaMostrou.add(marca)

    notifApi
      .carregarNovas()
      .then((r) => vivo && setItens(r.itens ?? []))
      .catch(() => vivo && setItens([]))
      .finally(() => {
        /* o "visto" vale mesmo se a lista falhou: o pop-up nao pode
           virar cobranca a cada troca de tela */
        notifApi.marcarVisto().catch(() => {})
        try {
          localStorage.setItem(CHAVE(id), hoje)
        } catch {
          /* sem storage, a memoria segura ate recarregar */
        }
      })
    return () => {
      vivo = false
    }
  }, [user?.id, user?.painelTv])

  const fechar = () => setItens(null)

  const abrir = (item) => {
    fechar()
    notifApi.marcarLida(item.id).catch(() => {})
    if (item.url) navegar(item.url)
  }

  return (
    <Modal aberto={itens !== null} aoFechar={fechar} titulo="Notificações" largura={480}>
      <div className="notipopup">
        {itens === null ? null : itens.length === 0 ? (
          <p className="notipopup__vazio">Você não tem notificações novas.</p>
        ) : (
          <ul className="notipopup__lista">
            {itens.map((item) => (
              <li key={item.id}>
                <button type="button" className="notipopup__item" onClick={() => abrir(item)}>
                  <strong>{item.titulo}</strong>
                  {item.corpo && <span>{item.corpo}</span>}
                  <em>{dataHora(item.criadaEm)}</em>
                </button>
              </li>
            ))}
          </ul>
        )}
        <footer className="notipopup__acoes">
          <Button variant="ghost" onClick={fechar}>
            Entendi
          </Button>
        </footer>
      </div>
    </Modal>
  )
}
