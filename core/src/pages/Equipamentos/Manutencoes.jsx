import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Wrench } from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { CampoArea } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { marcaDoEquipamento, quemUsaOEquipamento, rotuloDaSituacao, tipoDoEquipamento } from '@/domain/equipamentos'
import { lugarDoLado, nomeDoItem, pessoaDoLado } from '@/domain/movimentacoes'
import { carregarEquipamentos, carregarManutencoes, enviarParaManutencao, voltarDaManutencao } from '@/services/equipamentosService'
import { dataHora } from '@/utils/formato'
import { ModalHistorico } from './HistoricoDoItem'
import './Movimentacoes.css'

const semAcento = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

const DIA_MS = 24 * 60 * 60 * 1000
/* "há 3 dias", "hoje" */
function haQuanto(iso) {
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / DIA_MS)
  if (!Number.isFinite(dias) || dias <= 0) return 'hoje'
  return dias === 1 ? 'há 1 dia' : `há ${dias} dias`
}
/* "4 dias" entre a ida e a volta */
function quantoTempo(de, ate) {
  const dias = Math.round((new Date(ate) - new Date(de)) / DIA_MS)
  if (!Number.isFinite(dias)) return ''
  return dias <= 0 ? 'no mesmo dia' : dias === 1 ? '1 dia' : `${dias} dias`
}
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

/* como o item estava quando foi: "com Fulana · Principal · Assento de Fulana" */
function comoEstava(estava) {
  const pessoa = pessoaDoLado(estava)
  const lugar = lugarDoLado(estava)
  return [pessoa && `com ${pessoa}`, lugar && `em ${lugar}`].filter(Boolean).join(' · ')
}

/**
 * O POP-UP DE ESCOLHER O QUE VAI PARA A MANUTENCAO: os itens que podem ir
 * (nem em manutencao, nem baixados), com busca. Marca um ou varios: o
 * clique marca, o Shift+clique marca do ultimo ate ali, Ctrl+A marca todos
 * os da busca. O motivo e opcional e vai para o historico de cada um.
 */
function EscolherParaManutencao({ aberto, lista, aoFechar, aoEnviado }) {
  const [busca, setBusca] = useState('')
  const [marcados, setMarcados] = useState(() => new Set())
  const [nota, setNota] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const ultimo = useRef(null)

  useEffect(() => {
    if (!aberto) return
    setBusca('')
    setMarcados(new Set())
    setNota('')
    setErro('')
    ultimo.current = null
  }, [aberto])

  const podem = useMemo(
    () =>
      (lista ?? [])
        .filter((i) => i.situacao !== 'manutencao' && i.situacao !== 'baixado')
        .sort((a, b) => nomeDoItem(a).localeCompare(nomeDoItem(b), 'pt-BR')),
    [lista],
  )
  const alvo = semAcento(busca.trim())
  const visiveis = useMemo(
    () =>
      podem.filter(
        (i) =>
          !alvo ||
          semAcento([tipoDoEquipamento(i), marcaDoEquipamento(i), i.patrimonio, i.numeroSerie, quemUsaOEquipamento(i), i.local].join(' ')).includes(
            alvo,
          ),
      ),
    [podem, alvo],
  )

  const alternar = (id, evento) => {
    setMarcados((atual) => {
      const novo = new Set(atual)
      const de = ultimo.current ? visiveis.findIndex((i) => i.id === ultimo.current) : -1
      const ate = visiveis.findIndex((i) => i.id === id)
      if (evento?.shiftKey && de >= 0 && ate >= 0) {
        /* do ultimo clicado ate este, todos ficam como este vai ficar */
        const marcar = !atual.has(id)
        for (const i of visiveis.slice(Math.min(de, ate), Math.max(de, ate) + 1)) {
          if (marcar) novo.add(i.id)
          else novo.delete(i.id)
        }
      } else if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })
    ultimo.current = id
  }

  const todosVisiveis = visiveis.length > 0 && visiveis.every((i) => marcados.has(i.id))
  const marcarVisiveis = (marcar) =>
    setMarcados((atual) => {
      const novo = new Set(atual)
      for (const i of visiveis) {
        if (marcar) novo.add(i.id)
        else novo.delete(i.id)
      }
      return novo
    })

  const enviar = async () => {
    if (!marcados.size) return setErro('Marque pelo menos um equipamento.')
    setEnviando(true)
    setErro('')
    try {
      const foram = await enviarParaManutencao([...marcados], nota)
      aoEnviado(foram)
      aoFechar()
    } catch (falha) {
      setErro(falha.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Enviar para manutenção" subtitulo="Inventário" largura={620}>
      <div className="manut__escolher">
        <label className="procura">
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por TAG, marca, tipo ou pessoa..."
            aria-label="Buscar equipamento"
            autoFocus
          />
        </label>
        <div className="manut__barra">
          <label className="manut__todos">
            <input
              type="checkbox"
              className="manut__marca"
              checked={todosVisiveis}
              disabled={!visiveis.length}
              onChange={(e) => marcarVisiveis(e.target.checked)}
            />
            {alvo ? `Marcar os ${visiveis.length} da busca` : `Marcar todos (${visiveis.length})`}
          </label>
          <span>{plural(marcados.size, 'marcado', 'marcados')}</span>
        </div>
        {visiveis.length === 0 ? (
          <p className="mov__vazio">{podem.length ? 'Nada com essa busca.' : 'Nenhum equipamento pode ir: todos estão em manutenção ou baixados.'}</p>
        ) : (
          <ul
            className="manut__opcoes"
            tabIndex={0}
            aria-label="Equipamentos que podem ir para a manutenção"
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
                e.preventDefault()
                marcarVisiveis(true)
              }
            }}
          >
            {visiveis.map((i) => {
              const marcado = marcados.has(i.id)
              const quem = quemUsaOEquipamento(i)
              const onde = [quem && `Com ${quem}`, i.plantaPosto && 'na planta', i.local].filter(Boolean).join(' · ')
              return (
                <li key={i.id}>
                  <label
                    className={`manut__opcao ${marcado ? 'is-marcado' : ''}`.trim()}
                    onClick={(e) => {
                      /* o Shift+clique precisa do evento: o label decide, o checkbox so mostra */
                      e.preventDefault()
                      alternar(i.id, e)
                    }}
                  >
                    <input type="checkbox" className="manut__marca" checked={marcado} readOnly aria-label={`Marcar ${nomeDoItem(i)}`} />
                    <span>
                      <strong>{nomeDoItem(i)}</strong>
                      {onde && <small>{onde}</small>}
                    </span>
                    <span className="equipcard__situacao" data-situacao={i.situacao}>
                      {rotuloDaSituacao(i.situacao)}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        )}
        <CampoArea
          rotulo="Motivo (opcional)"
          linhas={2}
          maxLength={500}
          placeholder="Ex.: tela quebrada, foi para a assistência técnica"
          value={nota}
          onChange={(e) => setNota(e.target.value)}
        />
        <p className="manut__aviso">
          Ao enviar, cada um passa para <strong>Em manutenção</strong>, sai de quem estava com ele e sai da mesa da planta. Tudo entra no
          histórico do item.
        </p>
        {erro && (
          <p className="mov__erro" role="alert">
            {erro}
          </p>
        )}
        <footer className="manut__rodape">
          <span className="manut__dica">Shift+clique marca vários de uma vez; Ctrl+A marca todos da lista.</span>
          <Button type="button" loading={enviando} disabled={!marcados.size} onClick={enviar}>
            {marcados.size ? `Enviar ${plural(marcados.size, 'equipamento', 'equipamentos')}` : 'Enviar'}
          </Button>
        </footer>
      </div>
    </Modal>
  )
}

/**
 * MANUTENCOES (Excelencia > Inventario, atualizacao 89).
 *
 * Em cima, o que esta em manutencao agora: desde quando, quem mandou, o
 * motivo e como o item estava (com quem, em que mesa). Marca um ou varios
 * e marca a volta. Embaixo, as manutencoes que ja acabaram.
 *
 * Mandar para a manutencao (o botao do topo) escolhe um ou varios: a
 * situacao muda na aba Equipamentos, o item sai de quem estava com ele e
 * da mesa da planta. Na volta fica disponivel, sem responsavel e sem mesa,
 * ate alguem dar de novo. Tudo isso entra no historico de cada item. Mexer
 * e de quem tem `editar_equipamentos`; ver, de quem tem a tela.
 */
export default function Manutencoes() {
  const { pode } = useDados()
  const edita = pode('editar_equipamentos')
  const [dados, setDados] = useState(null) // { emManutencao, voltaram }
  const [lista, setLista] = useState([])
  const [erro, setErro] = useState('')
  const [recado, setRecado] = useState('')
  const [marcados, setMarcados] = useState(() => new Set())
  const [escolhendo, setEscolhendo] = useState(false)
  const [voltando, setVoltando] = useState(null) // os ids que voltam (a confirmacao)
  const [notaDaVolta, setNotaDaVolta] = useState('')
  const [aberto, setAberto] = useState(null) // { id, item }: o historico

  const ler = useCallback(async () => {
    try {
      const [manutencoes, equipamentos] = await Promise.all([carregarManutencoes(), carregarEquipamentos()])
      setDados(manutencoes)
      setLista(equipamentos)
      setErro('')
    } catch (falha) {
      setErro(falha.message)
      setDados({ emManutencao: [], voltaram: [] })
    }
  }, [])

  useEffect(() => {
    ler()
  }, [ler])

  /* o que nao esta mais em manutencao sai da marca */
  useEffect(() => {
    const ainda = new Set((dados?.emManutencao ?? []).map((i) => i.id))
    setMarcados((atual) => new Set([...atual].filter((id) => ainda.has(id))))
  }, [dados])

  const emManutencao = dados?.emManutencao ?? []
  const todos = emManutencao.length > 0 && emManutencao.every((i) => marcados.has(i.id))
  const alternar = (id) =>
    setMarcados((atual) => {
      const novo = new Set(atual)
      if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })

  const voltar = async () => {
    const ids = voltando
    try {
      const voltaram = await voltarDaManutencao(ids, notaDaVolta)
      setRecado(`${plural(voltaram.length, 'equipamento voltou', 'equipamentos voltaram')} da manutenção: ${voltaram.length === 1 ? 'ficou disponível' : 'ficaram disponíveis'}, sem responsável e sem mesa.`)
      setMarcados(new Set())
    } catch (falha) {
      setRecado(falha.message)
    }
    await ler()
  }

  useAcoesDoMais([edita && { id: 'manutencao', rotulo: 'Enviar para manutenção', aoClicar: () => setEscolhendo(true) }])

  return (
    <AppShell>
      <section className="mov">
        <header className="mov__topo">
          <div>
            <h1 className="tela__titulo">Manutenções</h1>
            <p className="tela__lead">Os equipamentos em manutenção, desde quando e por quê, e os que já voltaram.</p>
          </div>
          {edita && (
            <Button type="button" onClick={() => setEscolhendo(true)}>
              <Wrench size={16} aria-hidden="true" /> Enviar para manutenção
            </Button>
          )}
        </header>

        {recado && (
          <p className="recado" role="status">
            {recado}
            <button type="button" onClick={() => setRecado('')} aria-label="Fechar aviso">
              ×
            </button>
          </p>
        )}
        {erro && (
          <p className="mov__erro" role="alert">
            {erro}
          </p>
        )}

        <section className="manut__secao" aria-labelledby="manut-agora">
          <header>
            <h2 id="manut-agora">
              Em manutenção agora <span className="manut__conta">{emManutencao.length}</span>
            </h2>
            {edita && emManutencao.length > 0 && (
              <div className="manut__barra">
                <label className="manut__todos">
                  <input
                    type="checkbox"
                    className="manut__marca"
                    checked={todos}
                    onChange={(e) => setMarcados(e.target.checked ? new Set(emManutencao.map((i) => i.id)) : new Set())}
                  />
                  Marcar todos
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!marcados.size}
                  onClick={() => {
                    setNotaDaVolta('')
                    setVoltando([...marcados])
                  }}
                >
                  {marcados.size ? `Marcar a volta de ${marcados.size}` : 'Marcar a volta'}
                </Button>
              </div>
            )}
          </header>

          {dados === null ? (
            <p className="mov__vazio">Carregando as manutenções...</p>
          ) : emManutencao.length === 0 ? (
            <div className="mov__caixa">
              <strong>Nenhum equipamento em manutenção</strong>
              <span>{edita ? 'Use "Enviar para manutenção" quando um ou vários forem para o conserto.' : 'Quando algum for para o conserto, ele aparece aqui.'}</span>
            </div>
          ) : (
            <ul className="manut__lista">
              {emManutencao.map((m) => {
                const marcado = marcados.has(m.id)
                const estava = comoEstava(m.estava)
                return (
                  <li key={m.id} className={`manut__item ${edita ? '' : 'manut__item--sem-marca'} ${marcado ? 'is-marcado' : ''}`.replace(/\s+/g, ' ').trim()}>
                    {edita && (
                      <input
                        type="checkbox"
                        className="manut__marca"
                        checked={marcado}
                        onChange={() => alternar(m.id)}
                        aria-label={`Marcar ${nomeDoItem(m.item)}`}
                      />
                    )}
                    <div className="manut__info">
                      <button type="button" className="mov__item" onClick={() => setAberto({ id: m.id, item: m.item })} title="Ver o histórico do item">
                        {nomeDoItem(m.item)}
                      </button>
                      <p className="manut__linha">
                        <span>{m.exato ? 'Desde' : 'Desde (pelo menos)'}</span> {dataHora(m.desde)} ({haQuanto(m.desde)})
                        {m.por && (
                          <>
                            {' '}
                            <span>· enviado por</span> {m.por}
                          </>
                        )}
                      </p>
                      {estava && (
                        <p className="manut__linha">
                          <span>Estava</span> {estava}
                        </p>
                      )}
                      {m.motivo && (
                        <p className="manut__linha">
                          <span>Motivo:</span> {m.motivo}
                        </p>
                      )}
                    </div>
                    {edita && (
                      <div className="manut__acoes">
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            setNotaDaVolta('')
                            setVoltando([m.id])
                          }}
                        >
                          Voltou
                        </Button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="manut__secao" aria-labelledby="manut-voltaram">
          <header>
            <h2 id="manut-voltaram">
              Já voltaram <span className="manut__conta">{dados?.voltaram?.length ?? 0}</span>
            </h2>
          </header>
          {dados && !dados.voltaram.length ? (
            <p className="mov__vazio">Nenhuma manutenção terminada ainda.</p>
          ) : (
            <ul className="manut__lista">
              {(dados?.voltaram ?? []).map((v) => {
                const estava = comoEstava(v.estava)
                return (
                  <li key={v.id} className="manut__item manut__item--sem-marca">
                    <div className="manut__info">
                      <button
                        type="button"
                        className="mov__item"
                        onClick={() => setAberto({ id: v.equipamentoId, item: v.item })}
                        title="Ver o histórico do item"
                      >
                        {nomeDoItem(v.item)}
                        {v.excluido && <span className="mov__excluido"> (excluído)</span>}
                      </button>
                      <p className="manut__linha">
                        {v.foi && (
                          <>
                            <span>Foi</span> {dataHora(v.foi)}
                            {v.foiPor && <span> por {v.foiPor}</span>}
                            {' · '}
                          </>
                        )}
                        <span>voltou</span> {dataHora(v.voltou)}
                        {v.voltouPor && <span> por {v.voltouPor}</span>}
                        {v.foi && <span> ({quantoTempo(v.foi, v.voltou)})</span>}
                      </p>
                      {estava && (
                        <p className="manut__linha">
                          <span>Estava</span> {estava}
                        </p>
                      )}
                      {v.motivo && (
                        <p className="manut__linha">
                          <span>Motivo:</span> {v.motivo}
                        </p>
                      )}
                      {v.notaDaVolta && (
                        <p className="manut__linha">
                          <span>Na volta:</span> {v.notaDaVolta}
                        </p>
                      )}
                    </div>
                    {v.ficou && v.ficou !== 'disponivel' && (
                      <span className="equipcard__situacao" data-situacao={v.ficou}>
                        {rotuloDaSituacao(v.ficou)}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </section>

      <EscolherParaManutencao
        aberto={escolhendo}
        lista={lista}
        aoFechar={() => setEscolhendo(false)}
        aoEnviado={(foram) => {
          setRecado(
            `${plural(foram.length, 'equipamento enviado', 'equipamentos enviados')} para manutenção: ${foram.length === 1 ? 'saiu' : 'saíram'} de quem estava e da mesa da planta.`,
          )
          ler()
        }}
      />

      <Confirma
        aberto={Boolean(voltando)}
        tom="acao"
        titulo="Voltou da manutenção"
        mensagem={
          voltando
            ? `${plural(voltando.length, 'equipamento volta', 'equipamentos voltam')} e ${voltando.length === 1 ? 'fica disponível' : 'ficam disponíveis'}, sem responsável e sem mesa, até alguém dar de novo.`
            : ''
        }
        detalhes={
          <CampoArea
            rotulo="Observação da volta (opcional)"
            linhas={2}
            maxLength={500}
            placeholder="Ex.: trocaram a bateria"
            value={notaDaVolta}
            onChange={(e) => setNotaDaVolta(e.target.value)}
          />
        }
        rotuloConfirmar="Marcar a volta"
        aoConfirmar={voltar}
        aoFechar={() => setVoltando(null)}
      />

      <ModalHistorico alvo={aberto} aoFechar={() => setAberto(null)} />
    </AppShell>
  )
}
