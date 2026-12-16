import { useEffect, useMemo, useRef, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Seletor from '@/components/Seletor/Seletor'
import { useDados } from '@/context/DadosContext'
import { rotuloDaUnidade } from '@/domain/clientes'
import { semAcento } from '@/domain/tarefasQualidade'
import * as qualidade from '@/services/qualidadeService'

const porNome = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR')

/**
 * QUEM CUIDA DE CADA CLIENTE (atualizacao 78): a regra da distribuicao. A
 * tarefa nova do cliente vai para a pessoa escolhida aqui; a unidade sem
 * ninguem proprio segue a do cliente de cima.
 *
 * Cada escolha grava na hora. Para cadastrar muitos de uma vez, marque os
 * clientes (com Shift, todos entre dois) e escolha a pessoa no alto.
 */
export default function ResponsaveisPorCliente({ aberto, painel, aoMudar, aoFechar }) {
  const { clientes, equipe, pessoaPorId } = useDados()
  const { regras } = painel
  const [busca, setBusca] = useState('')
  const [soSem, setSoSem] = useState(false)
  const [marcados, setMarcados] = useState([])
  const [gravando, setGravando] = useState(false)
  const [erro, setErro] = useState('')
  const ultimo = useRef(null)

  useEffect(() => {
    if (!aberto) return
    setBusca('')
    setSoSem(false)
    setMarcados([])
    setErro('')
  }, [aberto])

  /* cada cliente seguido das unidades dele */
  const todos = useMemo(() => {
    const unidades = new Map()
    ;(clientes ?? []).filter((c) => c.matrizId).forEach((u) => {
      const de = String(u.matrizId)
      unidades.set(de, [...(unidades.get(de) ?? []), u])
    })
    return (clientes ?? [])
      .filter((c) => !c.matrizId)
      .sort(porNome)
      .flatMap((c) => [c, ...(unidades.get(String(c.id)) ?? []).sort(porNome)])
  }, [clientes])

  const valeHoje = (c) => regras[String(c.id)] ?? (c.matrizId ? regras[String(c.matrizId)] : undefined)
  const semNinguem = todos.filter((c) => !valeHoje(c)).length
  const termo = semAcento(busca)
  const visiveis = todos.filter((c) => (!termo || semAcento(c.nome).includes(termo)) && (!soSem || !valeHoje(c) || marcados.includes(String(c.id))))

  const pessoas = equipe.filter((p) => p.ativo !== false).sort(porNome)
  const opcoesPessoa = pessoas.map((p) => ({ valor: String(p.id), rotulo: p.nome }))

  const gravar = async (ids, responsavelId) => {
    setGravando(true)
    setErro('')
    try {
      aoMudar(await qualidade.definirResponsavel(ids, responsavelId))
      return true
    } catch (falha) {
      setErro(falha.message)
      return false
    } finally {
      setGravando(false)
    }
  }

  const marcar = (e, id) => {
    const entra = e.target.checked
    const ids = visiveis.map((c) => String(c.id))
    const [a, b] = [ids.indexOf(ultimo.current), ids.indexOf(id)]
    const faixa = e.nativeEvent.shiftKey && a >= 0 ? ids.slice(Math.min(a, b), Math.max(a, b) + 1) : [id]
    ultimo.current = id
    setMarcados((antes) => (entra ? [...new Set([...antes, ...faixa])] : antes.filter((x) => !faixa.includes(x))))
  }

  const todosMarcados = visiveis.length > 0 && visiveis.every((c) => marcados.includes(String(c.id)))

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Responsáveis por cliente"
      subtitulo="A tarefa nova do cliente vai sozinha para a pessoa escolhida aqui."
      largura={720}
    >
      <div className="qresp">
        <div className="qresp__barra">
          <input
            type="search"
            className="qresp__busca"
            placeholder="Buscar cliente"
            aria-label="Buscar cliente"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <label className="qresp__filtro">
            <input type="checkbox" checked={soSem} onChange={(e) => setSoSem(e.target.checked)} />
            Só os sem responsável ({semNinguem})
          </label>
        </div>

        <div className="qresp__barra">
          <label className="qresp__filtro">
            <input
              type="checkbox"
              checked={todosMarcados}
              onChange={() => setMarcados(todosMarcados ? [] : visiveis.map((c) => String(c.id)))}
              disabled={visiveis.length === 0}
            />
            {marcados.length === 0 ? 'Marcar todos' : marcados.length === 1 ? '1 cliente marcado' : `${marcados.length} clientes marcados`}
          </label>
          {marcados.length > 0 && (
            <div className="qresp__varios">
              <Seletor
                largo
                valor=""
                vazio="Definir o responsável deles..."
                opcoes={[...opcoesPessoa, { valor: 'ninguem', rotulo: 'Ninguém (tirar)' }]}
                desabilitado={gravando}
                aoMudar={async (valor) => {
                  if (await gravar(marcados, valor === 'ninguem' ? null : valor)) setMarcados([])
                }}
                aria-label="Responsável dos clientes marcados"
              />
            </div>
          )}
        </div>

        {erro && (
          <p className="qualidade__erro" role="alert">
            {erro}
          </p>
        )}

        <ul className="qresp__lista">
          {visiveis.map((c) => {
            const id = String(c.id)
            const daMatriz = c.matrizId ? pessoaPorId(regras[String(c.matrizId)]) : null
            return (
              <li key={id} data-unidade={c.matrizId ? 'sim' : undefined}>
                <label className="qresp__cliente">
                  <input type="checkbox" checked={marcados.includes(id)} onChange={(e) => marcar(e, id)} />
                  {/* na busca a unidade pode vir sem o cliente em cima: o nome inteiro */}
                  <span title={c.nome}>{c.matrizId && !termo && !soSem ? rotuloDaUnidade(c) : c.nome}</span>
                </label>
                <Seletor
                  largo
                  valor={regras[id] ?? ''}
                  opcoes={[
                    { valor: '', rotulo: daMatriz ? `Igual ao cliente (${daMatriz.nome})` : 'Sem responsável' },
                    ...opcoesPessoa,
                  ]}
                  desabilitado={gravando}
                  aoMudar={(valor) => gravar([id], valor)}
                  aria-label={`Responsável de ${c.nome}`}
                />
              </li>
            )
          })}
          {visiveis.length === 0 && <li className="qresp__vazio">{todos.length ? 'Nenhum cliente aqui.' : 'Nenhum cliente cadastrado.'}</li>}
        </ul>
      </div>
    </Modal>
  )
}
