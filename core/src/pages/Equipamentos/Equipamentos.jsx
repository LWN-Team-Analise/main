import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import AppShell from '@/components/AppShell/AppShell'
import Avatar from '@/components/Avatar/Avatar'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import { CampoSelecao } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import {
  SITUACOES_EQUIPAMENTO,
  TIPOS_DE_SEMPRE,
  TIPOS_EQUIPAMENTO,
  detalheDoEquipamento,
  marcaDoEquipamento,
  quemUsaOEquipamento,
  rotuloDaSituacao,
  rotuloDoTipo,
  setorDeQuemUsa,
  tituloDoEquipamento,
} from '@/domain/equipamentos'
import { apagarEquipamento, carregarEquipamentos } from '@/services/equipamentosService'
import { dataBR, hojeISO } from '@/utils/formato'
import ModalEquipamento from './ModalEquipamento'
import Planta from './Planta'
import './Equipamentos.css'

const semAcento = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/**
 * NOTEBOOKS E PCS (atualizacao 59) — na Area da excelencia.
 *
 * O mapeamento dos equipamentos de informatica: o que a empresa tem (tipo,
 * TAG — a coluna patrimonio —, marca, configuracao), com quem esta, em que
 * filial e em que situacao. Filtra por tipo e situacao e procura por TAG,
 * marca, local ou pessoa. Cadastrar, editar e apagar e de quem tem `editar_equipamentos`.
 *
 * A PLANTA do escritorio (atualizacao 65, `ver_planta`) e a outra vista da
 * mesma tela (?ver=planta): as salas, os postos e os itens de cada um
 * (Planta.jsx). A lista de equipamentos e uma so, carregada aqui.
 */
export default function Equipamentos() {
  const { pode, equipe, cargoPorChave } = useDados()
  const edita = pode('editar_equipamentos')
  const vePlanta = pode('ver_planta') || pode('editar_planta')
  const [parametros, setParametros] = useSearchParams()
  const naPlanta = vePlanta && parametros.get('ver') === 'planta'
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')
  const [tipo, setTipo] = useState('todos')
  const [situacao, setSituacao] = useState('ativos')
  const [busca, setBusca] = useState('')
  const [editando, setEditando] = useState(null) // {} = novo; o equipamento = editar
  const [apagando, setApagando] = useState(null)
  const [recado, setRecado] = useState('')

  const ler = useCallback(async () => {
    try {
      setLista(await carregarEquipamentos())
      setErro('')
    } catch (falha) {
      setErro(falha.message)
      setLista([])
    }
  }, [])

  useEffect(() => {
    ler()
  }, [ler])

  const contagem = useMemo(() => {
    const c = { todos: 0 }
    for (const e of lista ?? []) {
      if (e.situacao === 'baixado') continue
      c.todos += 1
      c[e.tipo] = (c[e.tipo] ?? 0) + 1
    }
    return c
  }, [lista])

  const visiveis = useMemo(() => {
    const alvo = semAcento(busca.trim())
    return (lista ?? []).filter((e) => {
      if (tipo !== 'todos' && e.tipo !== tipo) return false
      if (situacao === 'ativos' ? e.situacao === 'baixado' : situacao !== 'todas' && e.situacao !== situacao) return false
      if (!alvo) return true
      return semAcento(
        [e.patrimonio, e.numeroSerie, e.marca, e.modelo, e.responsavelNome, e.quemUsa, e.quemUsaSetor, e.local].filter(Boolean).join(' '),
      ).includes(alvo)
    })
  }, [lista, tipo, situacao, busca])

  const apagar = async () => {
    const alvo = apagando
    setApagando(null)
    try {
      await apagarEquipamento(alvo.id)
      setLista((atual) => (atual ?? []).filter((e) => e.id !== alvo.id))
      setRecado('Equipamento apagado.')
    } catch (falha) {
      setRecado(falha.message)
    }
  }

  const pessoa = (id) => equipe.find((p) => String(p.id) === String(id)) ?? null
  /* o setor de quem usa: o da pessoa da equipe, ou o escrito de quem nao tem cadastro */
  const setorDaPessoa = (id) => {
    const p = pessoa(id)
    return p ? cargoPorChave(p.cargo)?.nome ?? p.cargoNome ?? '' : ''
  }
  const hoje = hojeISO()

  return (
    <AppShell>
      <section className={`equip ${naPlanta ? 'equip--planta' : ''}`.trim()}>
        <header className="equip__topo">
          <div>
            <h1 className="tela__titulo">Inventário</h1>
            <p className="tela__lead">
              {naPlanta
                ? 'A planta do escritório: cada posto, quem senta ali e os itens que estão nele.'
                : 'Os equipamentos de informática da empresa: com quem está cada um, onde e em que situação.'}
            </p>
          </div>
          <div className="equip__acoestopo">
            {vePlanta && (
              <div className="equip__vistas" role="tablist" aria-label="Vista">
                {[
                  ['lista', 'Lista'],
                  ['planta', 'Planta'],
                ].map(([id, rotulo]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={(id === 'planta') === naPlanta}
                    className={(id === 'planta') === naPlanta ? 'is-atual' : ''}
                    onClick={() => setParametros(id === 'planta' ? { ver: 'planta' } : {}, { replace: true })}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>
            )}
            {edita && !naPlanta && (
              <Button type="button" onClick={() => setEditando({})}>
                Novo equipamento
              </Button>
            )}
          </div>
        </header>

        {recado && (
          <p className="recado" role="status">
            {recado}
            <button type="button" onClick={() => setRecado('')} aria-label="Fechar aviso">
              ×
            </button>
          </p>
        )}

        {naPlanta ? (
          <Planta equipamentos={lista} aoMudarEquipamentos={setLista} />
        ) : (
        <>
        <div className="equip__filtros">
          <label className="procura">
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por TAG, marca, local ou pessoa..."
              aria-label="Buscar equipamento"
            />
          </label>
          <div className="equip__chips" role="group" aria-label="Tipo">
            {/* os tipos de sempre e os que tem algum cadastrado (sao doze) */}
            {[
              { id: 'todos', rotulo: 'Todos' },
              ...TIPOS_EQUIPAMENTO.filter((t) => TIPOS_DE_SEMPRE.includes(t.id) || contagem[t.id] || tipo === t.id),
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                className={`chip ${tipo === t.id ? 'is-atual' : ''}`.trim()}
                aria-pressed={tipo === t.id}
                onClick={() => setTipo(t.id)}
              >
                {t.rotulo}
                <span className="equip__conta">{contagem[t.id] ?? 0}</span>
              </button>
            ))}
          </div>
          <CampoSelecao
            aria-label="Situação"
            opcoes={[
              { valor: 'ativos', rotulo: 'Sem os baixados' },
              ...SITUACOES_EQUIPAMENTO.map((s) => ({ valor: s.id, rotulo: s.rotulo })),
              { valor: 'todas', rotulo: 'Todas as situações' },
            ]}
            value={situacao}
            onChange={(e) => setSituacao(e.target.value)}
          />
        </div>

        {erro && (
          <p className="equip__erro" role="alert">
            {erro}
          </p>
        )}

        {lista === null ? (
          <p className="equip__vazio">Carregando os equipamentos...</p>
        ) : visiveis.length === 0 ? (
          <div className="equip__vazio">
            <strong>{lista.length === 0 ? 'Nenhum equipamento cadastrado' : 'Nada com esse filtro'}</strong>
            <span>
              {lista.length === 0
                ? edita
                  ? 'Use "Novo equipamento" para montar o inventário da empresa.'
                  : 'Quando alguém cadastrar os equipamentos, eles aparecem aqui.'
                : 'Mude o tipo, a situação ou a busca.'}
            </span>
          </div>
        ) : (
          <ul className="equip__grade">
            {visiveis.map((e) => {
              const dono = e.responsavelId ? pessoa(e.responsavelId) : null
              const quem = quemUsaOEquipamento(e)
              const setor = setorDeQuemUsa(e, setorDaPessoa)
              const config = [e.processador, e.memoria, e.armazenamento, e.sistema].filter(Boolean).join(' · ')
              const garantiaVencida = e.garantiaAte && e.garantiaAte < hoje
              return (
                <li key={e.id} className="equipcard" data-situacao={e.situacao}>
                  <div className="equipcard__topo">
                    <span className="equipcard__tipo">{rotuloDoTipo(e.tipo)}</span>
                    <span className="equipcard__situacao" data-situacao={e.situacao}>
                      {rotuloDaSituacao(e.situacao)}
                    </span>
                  </div>
                  {/* a TAG em cima e a marca embaixo; sem TAG, a marca sobe */}
                  <strong className="equipcard__nome">{tituloDoEquipamento(e)}</strong>
                  <p className="equipcard__ids">
                    {detalheDoEquipamento(e) || 'Sem marca'}
                    {e.numeroSerie ? ` · Série ${e.numeroSerie}` : ''}
                  </p>
                  {config && <p className="equipcard__config">{config}</p>}
                  <p className="equipcard__dono">
                    {/* alguem da equipe (com a foto) ou quem nao tem cadastro (nome e setor escritos) */}
                    {quem ? (
                      <>
                        <Avatar nome={quem} foto={dono?.foto} tamanho={22} />
                        <span>{setor ? `${quem} · ${setor}` : quem}</span>
                      </>
                    ) : (
                      <span className="equipcard__sem">Sem responsável</span>
                    )}
                    {e.local && <em>{e.local}</em>}
                  </p>
                  {(e.aquisicao || e.garantiaAte) && (
                    <p className="equipcard__datas">
                      {e.aquisicao ? `Compra ${dataBR(e.aquisicao)}` : ''}
                      {e.aquisicao && e.garantiaAte ? ' · ' : ''}
                      {e.garantiaAte && (
                        <span className={garantiaVencida ? 'equipcard__vencida' : ''}>
                          {garantiaVencida ? 'Garantia vencida em' : 'Garantia até'} {dataBR(e.garantiaAte)}
                        </span>
                      )}
                    </p>
                  )}
                  {e.observacao && <p className="equipcard__obs">{e.observacao}</p>}
                  {edita && (
                    <div className="equipcard__acoes">
                      <button type="button" className="acao acao--fraca" onClick={() => setEditando(e)}>
                        Editar
                      </button>
                      <button type="button" className="acao acao--fraca equipcard__apagar" onClick={() => setApagando(e)}>
                        Apagar
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        </>
        )}
      </section>

      <ModalEquipamento
        alvo={editando}
        aoFechar={() => setEditando(null)}
        aoSalvo={(salvo, novo) => {
          setLista((atual) => (novo ? [salvo, ...(atual ?? [])] : (atual ?? []).map((e) => (e.id === salvo.id ? salvo : e))))
          setRecado(novo ? 'Equipamento cadastrado.' : 'Equipamento salvo.')
        }}
      />

      <Confirma
        aberto={Boolean(apagando)}
        titulo="Apagar equipamento"
        mensagem={
          apagando
            ? `${marcaDoEquipamento(apagando) || 'O equipamento'}${apagando.patrimonio ? ` (TAG ${apagando.patrimonio})` : ''} sai do mapeamento. Para guardar o histórico, prefira a situação "Baixado".`
            : ''
        }
        rotuloConfirmar="Apagar"
        aoConfirmar={apagar}
        aoFechar={() => setApagando(null)}
      />
    </AppShell>
  )
}
