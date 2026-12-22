import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Seletor from '@/components/Seletor/Seletor'
import { carregarHistoricoDoUsuario } from '@/services/atividadesService'
import { filtrosDoHistorico } from '@/domain/historico'
import { dataBR, hojeISO } from '@/utils/formato'
import { Linha, diaDe, ontemISO } from '@/pages/Home/Historico'
import './ModalHistorico.css'

/**
 * O HISTORICO DE UMA PESSOA — Usuarios > card aberto > Historico.
 *
 * Tudo o que ela fez no site, do mais novo para o mais antigo e sem
 * limite de dias: o que cada tela registra do jeito dela ("Check
 * marcado", "Despesa enviada") e, para o resto, a linha que o servidor
 * grava sozinho (server/atividade.js). Entra tambem o que ela fez sem
 * internet no app e a decisao dela de mandar ou nao para o sistema (com
 * a lista das alteracoes).
 *
 * So com ver_historico_usuarios; a API confere de novo.
 */
export default function ModalHistorico({ pessoa, aoFechar }) {
  const aberto = Boolean(pessoa)
  const [filtro, setFiltro] = useState('todos')
  const [filtros, setFiltros] = useState([])
  const [atividades, setAtividades] = useState([])
  const [temMais, setTemMais] = useState(false)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const carga = useRef(0)

  /* em texto: a lista dos filtros chega a cada carga, e um array novo
     com as mesmas categorias nao pode carregar de novo */
  const tipos = filtro === 'todos' ? '' : (filtros.find((f) => f.nome === filtro)?.categorias ?? []).join(',')

  const carregar = useCallback(
    async (antes) => {
      if (!pessoa) return
      const minha = (carga.current += 1)
      setCarregando(true)
      setErro('')
      if (!antes) setAtividades([])
      try {
        const categorias = tipos ? tipos.split(',') : []
        const r = await carregarHistoricoDoUsuario(pessoa.id, { antes, categorias })
        if (minha !== carga.current) return
        setAtividades((atual) => (antes ? [...atual, ...r.atividades] : r.atividades))
        setTemMais(Boolean(r.temMais))
        /* a lista dos filtros vem na primeira pagina sem filtro */
        if (!antes && !categorias.length && r.categorias) setFiltros(filtrosDoHistorico(r.categorias))
        if (r.aviso) setErro(r.aviso)
      } catch (e) {
        if (minha === carga.current) setErro(e.message)
      } finally {
        if (minha === carga.current) setCarregando(false)
      }
    },
    [pessoa, tipos],
  )

  /* outra pessoa: comeca do zero, sem filtro */
  useEffect(() => {
    setFiltro('todos')
    setFiltros([])
  }, [pessoa?.id])

  useEffect(() => {
    if (aberto) carregar()
  }, [aberto, carregar])

  const opcoes = useMemo(
    () => [
      { valor: 'todos', rotulo: 'Tudo' },
      ...filtros.map((f) => ({ valor: f.nome, rotulo: `${f.nome} (${f.total})` })),
    ],
    [filtros],
  )

  /* agrupado por dia, na ordem em que veio */
  const dias = []
  atividades.forEach((a) => {
    const dia = diaDe(a.criadoEm)
    const ultimo = dias[dias.length - 1]
    if (ultimo?.dia === dia) ultimo.itens.push(a)
    else dias.push({ dia, itens: [a] })
  })
  const hoje = hojeISO()
  const ontem = ontemISO()

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={`Histórico${pessoa ? ` — ${pessoa.nome}` : ''}`}
      subtitulo="Tudo o que a pessoa fez no site e no app, do mais novo para o mais antigo."
      largura={640}
    >
      <div className="hist hist--usuario">
        <div className="hist__topo">
          <div className="hist__filtro hist__filtro--largo">
            <Seletor largo valor={filtro} aoMudar={setFiltro} opcoes={opcoes} aria-label="Filtrar o histórico" />
          </div>
        </div>

        {erro && (
          <p className="hist__erro" role="alert">
            {erro}{' '}
            <button type="button" onClick={() => carregar()}>
              Tentar de novo
            </button>
          </p>
        )}

        {!erro && !carregando && atividades.length === 0 && (
          <p className="hist__vazio">Nada registrado{filtro === 'todos' ? '' : ' neste filtro'}.</p>
        )}

        {dias.map(({ dia, itens }, i) => (
          <div key={`${i}-${dia}`} className="hist__dia">
            <h3 className="hist__data">
              {dataBR(dia)}
              {dia === hoje && <em>hoje</em>}
              {dia === ontem && <em>ontem</em>}
            </h3>
            <ul className="hist__lista">
              {itens.map((a) => (
                <Linha key={a.id} atividade={a} />
              ))}
            </ul>
          </div>
        ))}

        {carregando && atividades.length === 0 && !erro && <p className="hist__vazio">Carregando...</p>}

        {temMais && (
          <button
            type="button"
            className="acao acao--fraca hist__mais"
            onClick={() => carregar(atividades[atividades.length - 1]?.id)}
            disabled={carregando}
          >
            {carregando ? 'Carregando...' : 'Ver mais'}
          </button>
        )}
      </div>
    </Modal>
  )
}
