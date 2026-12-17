import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { MapPin, Pencil, Trash2 } from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import Avatar from '@/components/Avatar/Avatar'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Dica from '@/components/Dica/Dica'
import { CampoSelecao } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import {
  SITUACOES_EQUIPAMENTO,
  TIPOS_DE_SEMPRE,
  TIPOS_EQUIPAMENTO,
  marcaDoEquipamento,
  rotuloDaSituacao,
  tipoDoEquipamento,
} from '@/domain/equipamentos'
import { chaveDoCargo } from '@/domain/obras'
import { quemSentaNosPostos } from '@/domain/planta'
import { apagarEquipamento, carregarEquipamentos } from '@/services/equipamentosService'
import { carregarSalas } from '@/services/plantaService'
import DetalhesEquipamento from './DetalhesEquipamento'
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
  const { pode, equipe, cargos, cargoPorChave, corDoCargo } = useDados()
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
  const [vendo, setVendo] = useState(null) // o item aberto no pop-up do clique no card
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

  /* as salas da planta: quem senta no posto onde o item esta (a foto do
     card) e o nome da sala (no local). Recarrega ao voltar da Planta */
  const [salas, setSalas] = useState([])
  useEffect(() => {
    if (!vePlanta || naPlanta) return undefined
    let vivo = true
    carregarSalas()
      .then((lidas) => vivo && setSalas(lidas))
      .catch(() => vivo && setSalas([]))
    return () => {
      vivo = false
    }
  }, [vePlanta, naPlanta])
  const sentados = useMemo(() => quemSentaNosPostos(salas), [salas])
  const nomeDaSala = useMemo(() => new Map(salas.map((s) => [String(s.id), s.nome])), [salas])

  const pessoa = useCallback((id) => equipe.find((p) => String(p.id) === String(id)) ?? null, [equipe])
  /* o setor escrito a mao (de quem nao tem cadastro) vira o cargo de mesmo nome */
  const chaveDoSetorEscrito = useCallback(
    (texto) => {
      const alvo = semAcento(String(texto ?? '').trim())
      if (!alvo) return null
      return (cargos ?? []).find((c) => semAcento(c.nome) === alvo || semAcento(c.chave) === alvo)?.chave ?? null
    },
    [cargos],
  )

  /**
   * Quem esta com o item: a pessoa da equipe, o nome escrito de quem nao
   * tem cadastro ou quem senta no posto da planta onde ele esta. Com o
   * setor (a chave do cargo), que pinta o card. null = ninguem.
   */
  const usoDoItem = useCallback(
    (e) => {
      if (e.responsavelId) {
        const p = pessoa(e.responsavelId)
        const nome = p?.nome ?? String(e.responsavelNome ?? '').trim()
        return nome ? { nome, foto: p?.foto ?? null, setor: chaveDoCargo(p) } : null
      }
      const escrito = String(e.quemUsa ?? '').trim()
      if (escrito) return { nome: escrito, foto: null, setor: chaveDoSetorEscrito(e.quemUsaSetor) }
      const sentado = e.plantaSalaId && e.plantaPosto ? sentados.get(`${e.plantaSalaId}|${e.plantaPosto}`) : null
      if (!sentado) return null
      const p = sentado.usuarioId ? pessoa(sentado.usuarioId) : null
      const nome = p?.nome ?? sentado.apelido
      return nome ? { nome, foto: p?.foto ?? null, setor: (p ? chaveDoCargo(p) : null) || sentado.setor || null } : null
    },
    [pessoa, chaveDoSetorEscrito, sentados],
  )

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
        [
          tipoDoEquipamento(e),
          e.patrimonio,
          e.numeroSerie,
          e.marca,
          e.modelo,
          e.responsavelNome,
          e.quemUsa,
          e.quemUsaSetor,
          usoDoItem(e)?.nome,
          e.local,
          e.plantaSalaId ? nomeDaSala.get(String(e.plantaSalaId)) : '',
        ]
          .filter(Boolean)
          .join(' '),
      ).includes(alvo)
    })
  }, [lista, tipo, situacao, busca, usoDoItem, nomeDaSala])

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

  /* a cor do setor de quem usa (ja ajustada ao tema); sem setor com cor, o card fica neutro */
  const corDoUso = (uso) => (uso?.setor && cargoPorChave(uso.setor)?.cor ? corDoCargo(uso.setor) : null)
  /* o item do pop-up: quem usa (com o nome do setor), a cor e a sala da planta */
  const usoVisto = vendo ? usoDoItem(vendo) : null
  const setorVisto = vendo
    ? (usoVisto?.setor ? cargoPorChave(usoVisto.setor)?.nome : '') || (usoVisto && !vendo.responsavelId ? String(vendo.quemUsaSetor ?? '').trim() : '')
    : ''

  useAcoesDoMais([edita && !naPlanta && { id: 'equipamento', rotulo: 'Novo equipamento', aoClicar: () => setEditando({}) }])

  return (
    <AppShell>
      <section className={`equip ${naPlanta ? 'equip--planta' : ''}`.trim()}>
        <header className="equip__topo">
          <div>
            <h1 className="tela__titulo">Inventário</h1>
            {!naPlanta && (
              <p className="tela__lead">Os equipamentos de informática da empresa: com quem está cada um, onde e em que situação.</p>
            )}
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
              const uso = usoDoItem(e)
              const cor = corDoUso(uso)
              const marca = marcaDoEquipamento(e)
              const nome = [tipoDoEquipamento(e), marca].filter(Boolean).join(' ')
              const tag = String(e.patrimonio ?? '').trim()
              /* o local escrito e a sala da planta, sem repetir */
              const local = [e.local, e.plantaSalaId ? nomeDaSala.get(String(e.plantaSalaId)) : '']
                .map((t) => String(t ?? '').trim())
                .filter((t, i, todos) => t && todos.findIndex((o) => semAcento(o) === semAcento(t)) === i)
                .join(' · ')
              return (
                <li
                  key={e.id}
                  className={`equipcard ${cor ? 'equipcard--setor' : ''} ${local ? 'equipcard--local' : ''}`.replace(/s+/g, ' ').trim()}
                  data-situacao={e.situacao}
                  style={cor ? { '--setor-cor': cor } : undefined}
                  onClick={() => setVendo(e)}
                >
                  {/* o tipo com a marca na frente ("PC (desktop) Dell") e a TAG embaixo.
                      E um botao: o clique (ou o Enter) no card abre o que esta cadastrado */}
                  <button type="button" className="equipcard__abrir" aria-label={`Ver ${nome}${tag ? ` (${tag})` : ''}`}>
                    <strong className="equipcard__nome" title={nome}>
                      {tipoDoEquipamento(e)}
                      {marca && <span className="equipcard__marca"> {marca}</span>}
                    </strong>
                    <span className={`equipcard__tag ${tag ? '' : 'is-sem'}`.trim()}>{tag || 'Sem TAG'}</span>
                  </button>
                  {/* no canto: a situacao e, embaixo, a foto de quem usa (o nome na dica).
                      Editar e apagar aparecem ao lado da situacao ao passar o mouse;
                      a foto fica parada no canto direito */}
                  <div className="equipcard__lado">
                    <div className="equipcard__linha">
                      <span className="equipcard__situacao" data-situacao={e.situacao}>
                        {rotuloDaSituacao(e.situacao)}
                      </span>
                      {edita && (
                        <div className="equipcard__acoes">
                          <button
                            type="button"
                            className="equipcard__icone"
                            onClick={(evento) => {
                              evento.stopPropagation()
                              setEditando(e)
                            }}
                            aria-label={`Editar ${nome}${tag ? ` (${tag})` : ''}`}
                            title="Editar"
                          >
                            <Pencil size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="equipcard__icone equipcard__icone--apagar"
                            onClick={(evento) => {
                              evento.stopPropagation()
                              setApagando(e)
                            }}
                            aria-label={`Apagar ${nome}${tag ? ` (${tag})` : ''}`}
                            title="Apagar"
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                    {uso && (
                      <Dica as="span" texto={uso.nome} className="equipcard__quem" role="img" aria-label={uso.nome}>
                        <Avatar nome={uso.nome} foto={uso.foto} tamanho={26} titulo="" />
                      </Dica>
                    )}
                  </div>
                  {/* o local: abre embaixo do card, da mesma largura, ao passar o mouse */}
                  {local && (
                    <p className="equipcard__local">
                      <MapPin size={13} aria-hidden="true" />
                      <span>{local}</span>
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        </>
        )}
      </section>

      <DetalhesEquipamento
        item={vendo}
        uso={usoVisto}
        setor={setorVisto}
        cor={corDoUso(usoVisto)}
        sala={vendo?.plantaSalaId ? nomeDaSala.get(String(vendo.plantaSalaId)) ?? '' : ''}
        edita={edita}
        aoEditar={() => {
          setEditando(vendo)
          setVendo(null)
        }}
        aoApagar={() => {
          setApagando(vendo)
          setVendo(null)
        }}
        aoFechar={() => setVendo(null)}
      />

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
