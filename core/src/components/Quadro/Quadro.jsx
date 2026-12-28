import { useCallback, useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import { useDados } from '@/context/DadosContext'
import '@/pages/Demandas/Demandas.css'
import './Quadro.css'

/* ============================================================
   As pecas que as telas da atualizacao 93 dividem (Licenças, Chamados,
   Desenvolvimento, Segurança Digital, Avaliações, Cultura), com o mesmo
   desenho de Demandas e Projetos.
   ============================================================ */

/** Le ao abrir e ao voltar para a janela: outra pessoa pode ter mexido. */
export function useCarregar(carregar) {
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const ler = useCallback(
    () =>
      carregar()
        .then((d) => {
          setDados(d)
          setErro('')
        })
        .catch((falha) => setErro(falha.message)),
    [carregar],
  )
  useEffect(() => {
    ler()
    window.addEventListener('focus', ler)
    return () => window.removeEventListener('focus', ler)
  }, [ler])
  return { dados, setDados, erro, ler }
}

/** O envio de um formulario: `enviar(fazer)` cuida do carregando e do erro. */
export function useEnvio() {
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const enviar = useCallback(async (fazer) => {
    setEnviando(true)
    setErro('')
    try {
      await fazer()
      return true
    } catch (falha) {
      setErro(falha.message)
      return false
    } finally {
      setEnviando(false)
    }
  }, [])
  return { enviando, erro, enviar }
}

/** A equipe ativa, para um CampoSelecao. */
export function usePessoas() {
  const { equipe } = useDados()
  return useMemo(
    () =>
      equipe
        .filter((u) => u.ativo !== false)
        .map((u) => ({ valor: String(u.id), rotulo: u.nome }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
    [equipe],
  )
}

/** [{ id, rotulo }] -> as opcoes dos campos. */
export const emOpcoes = (lista) => lista.map((o) => ({ valor: o.id, rotulo: o.rotulo }))

/** A tela: o titulo, os botoes do alto, e o erro ou o "Carregando" no lugar do conteudo. */
export function Tela({ titulo, lead, acoes, dados = true, erro = '', estreita = false, children }) {
  return (
    <AppShell>
      <section className={`demandas quadro ${estreita ? 'demandas--estreita' : ''}`.trim()}>
        <header className="demandas__topo">
          <div>
            <h1 className="tela__titulo">{titulo}</h1>
            {lead && <p className="tela__lead">{lead}</p>}
          </div>
          {acoes && <div className="quadro__acoes">{acoes}</div>}
        </header>
        <Erro>{erro}</Erro>
        {dados ? children : !erro && <p className="dvazio">Carregando...</p>}
      </section>
    </AppShell>
  )
}

export const Erro = ({ children }) =>
  children ? (
    <p className="demandas__erro" role="alert">
      {children}
    </p>
  ) : null

/** Os cartoes do alto: contam e, clicados, filtram. [{ id, rotulo, tom, total }] */
export function Cartoes({ itens, atual, aoEscolher }) {
  return (
    <div className="dcards quadro__cartoes">
      {itens.map((c) => (
        <button
          key={c.id}
          type="button"
          className={`dcard ${atual === c.id ? 'is-atual' : ''}`.trim()}
          data-tom={c.tom}
          aria-pressed={atual === c.id}
          onClick={() => aoEscolher(atual === c.id ? '' : c.id)}
        >
          <span className="dcard__rotulo">{c.rotulo}</span>
          <strong className="dcard__numero">{c.total}</strong>
          {c.Icone && <c.Icone size={24} strokeWidth={1.7} aria-hidden="true" />}
        </button>
      ))}
    </div>
  )
}

export function Busca({ valor, aoMudar, rotulo }) {
  return (
    <label className="dbusca">
      <Search size={17} aria-hidden="true" />
      <input type="search" placeholder={rotulo} aria-label={rotulo} value={valor} onChange={(e) => aoMudar(e.target.value)} />
    </label>
  )
}

/** O selo colorido; vale tambem dentro de um pop-up. */
export const Selo = ({ tom = 'cinza', children }) => (
  <span className="dselo quadro-tom" data-tom={tom}>
    {children}
  </span>
)
