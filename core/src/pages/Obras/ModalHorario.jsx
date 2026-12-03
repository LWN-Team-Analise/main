import { Fragment, useEffect, useMemo, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import Avatar from '@/components/Avatar/Avatar'
import { SeletorMulti } from '@/components/Seletor/Seletor'
import { CampoData, CampoHora } from '@/components/CampoData/CampoData'
import { useDados } from '@/context/DadosContext'
import { LOCAIS_DO_ENCONTRO, diasDaExecucao, etapaSeguinteComCheck, recadoEtapaSeguinte } from '@/domain/obras'
import { enderecoCompleto } from '@/domain/clientes'
import { dataBR } from '@/utils/formato'
import './ModalHorario.css'
import './ModalProposta.css'

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const diaDaSemana = (iso) => SEMANA[new Date(`${iso}T12:00:00`).getDay()]
const ENDERECO_MAXIMO = 300

/* a data que a linha nasce quando a obra ainda nao tem nenhuma: o
   encontro costuma ser no dia seguinte */
const amanhaISO = () => {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * O CHECK COM HORARIO (atualizacao 31) — ex.: "Ponto de encontro".
 *
 * Uma linha por DATA da obra: os dias da execucao (o calendario do
 * "Prazo da execucao") e as datas que alguem acrescentou aqui. Em cada
 * uma, o HORARIO (06:30) e QUEM VAI naquele dia.
 *
 * Em cima, ONDE e o encontro (atualizacao 56): no local da obra (o
 * endereco do cliente), na empresa (LWN) ou em outro lugar, com o
 * endereco escrito. Vale para todas as datas.
 *
 *   - quem vai e ainda nao e membro da obra recebe a solicitacao de
 *     inclusao (o membro parcial) — e o "adicionar membros" por aqui;
 *   - cada pessoa de cada data vira um turno na aba Turnos;
 *   - "Salvar e marcar" grava e marca o check; com o check ja marcado,
 *     "Salvar" so grava (e, sem nenhuma data com horario, desmarca);
 *   - "Desmarcar o check" tira a marca e guarda os horarios — so enquanto
 *     as etapas seguintes estao sem check (a API recusa igual).
 *
 * Data sem horario nao e gravada. Quem nao marca o check (outro setor,
 * obra fechada) ve tudo, sem mexer.
 */
export default function ModalHorario({ aberto, obra, check, somenteLeitura = false, aoFechar }) {
  const { equipe, pessoaPorId, cargoPorChave, clientePorId, roteiroDaObra, definirHorarios, desmarcarCheck } = useDados()
  const [linhas, setLinhas] = useState([])
  const [local, setLocal] = useState('obra')
  const [endereco, setEndereco] = useState('')
  const [novaData, setNovaData] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  const execucao = useMemo(() => new Set(obra ? diasDaExecucao(obra) : []), [obra])

  useEffect(() => {
    if (!aberto || !obra || !check) return
    const salvos = obra.horarios?.[check.id] ?? []
    const dias = [...new Set([...execucao, ...salvos.map((h) => h.dia)])].sort()
    /* uma linha por ponto de encontro: o mesmo dia pode ter varios
       (o grupo separa — atualizacao 60). Dia sem nenhum salvo ganha
       o ponto 0 em branco, como antes. */
    const novas = []
    for (const dia of dias) {
      const doDia = salvos.filter((h) => h.dia === dia)
      if (doDia.length === 0) {
        novas.push({ dia, grupo: 0, hora: '', membros: [] })
      } else {
        for (const h of doDia) {
          novas.push({ dia, grupo: h.grupo ?? 0, hora: h.hora ?? '', membros: h.membros ?? [] })
        }
      }
    }
    /* sem nenhuma data (a obra ainda nao tem execucao nem horario
       salvo): a linha ja nasce — data de amanha, horario e pessoas
       aparecem direto, sem o "Acrescentar data" no meio do caminho */
    if (novas.length === 0 && !somenteLeitura) {
      novas.push({ dia: amanhaISO(), grupo: 0, hora: '', membros: [] })
    }
    setLinhas(novas)
    /* o local e o mesmo em todas as datas: o da primeira salva */
    setLocal(salvos[0]?.local ?? 'obra')
    setEndereco(salvos.find((h) => h.local === 'outro')?.endereco ?? '')
    setNovaData('')
    setErro('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, check?.id])

  /* quem pode ir: SO quem esta na obra (membro ou incluido e aceito —
     a obra.membros da carga ja junta os dois) e ainda nao e a TV */
  const pessoas = useMemo(() => {
    const naObra = new Set((obra?.membros ?? []).map(String))
    return equipe
      .filter((p) => naObra.has(String(p.id)) && p.ativo !== false && !cargoPorChave(p.cargo)?.painelTv)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [equipe, cargoPorChave, obra?.membros])

  if (!obra || !check) return null

  const marcado = Boolean(obra.checks?.[check.id])
  const enderecoDoCliente = enderecoCompleto(clientePorId(obra.clienteId))
  /* a etapa seguinte com check marcado trava o desmarcar */
  const etapaDepois = marcado ? etapaSeguinteComCheck(roteiroDaObra(obra), obra, check.id) : null

  const mesmaLinha = (x, l) => x.dia === l.dia && x.grupo === l.grupo
  const mudar = (l, campo, valor) => {
    setLinhas((atual) => atual.map((x) => (mesmaLinha(x, l) ? { ...x, [campo]: valor } : x)))
    setErro('')
  }

  const acrescentarData = () => {
    if (!novaData) return
    if (linhas.some((l) => l.dia === novaData)) {
      setErro('Essa data já está na lista.')
      return
    }
    setLinhas((atual) => [...atual, { dia: novaData, grupo: 0, hora: '', membros: [] }].sort((a, b) => a.dia.localeCompare(b.dia) || a.grupo - b.grupo))
    setNovaData('')
    setErro('')
  }

  /* o "outro ponto de encontro" do dia: grupo novo, com as proprias
     pessoas — hoje o Luis e o Marcos, amanha o Marcelo e a Beatriz */
  const acrescentarPonto = (dia) => {
    const proximo = Math.max(-1, ...linhas.filter((l) => l.dia === dia).map((l) => l.grupo)) + 1
    const novo = { dia, grupo: proximo, hora: '', membros: [] }
    setLinhas((atual) =>
      [...atual, novo].sort((a, b) => a.dia.localeCompare(b.dia) || a.grupo - b.grupo),
    )
    setErro('')
  }

  /* tira UM ponto da data; a data inteira sai quando era o unico dela
     e ela nao e da execucao */
  const tirarPonto = (l) => {
    setLinhas((atual) => atual.filter((x) => !mesmaLinha(x, l)))
    setErro('')
  }

  const comHorario = linhas.filter((l) => l.hora)

  /* `marcar`: true marca junto; sem ele, o check fica como esta (e sai
     se nao sobrar nenhuma data com horario) */
  const salvar = async (marcar) => {
    const semHora = linhas.find((l) => !l.hora && l.membros.length > 0)
    if (semHora) {
      setErro(`Informe o horário de ${dataBR(semHora.dia).slice(0, 5)}: há pessoas nesse dia.`)
      return
    }
    if (local === 'outro' && !endereco.trim()) {
      setErro('Escreva o endereço do encontro.')
      return
    }
    if (marcar && comHorario.length === 0) {
      setErro('Defina o horário de ao menos uma data antes de marcar o check.')
      return
    }
    setSalvando(true)
    try {
      /* o concluido SEM o horario (atualizacao 36) ja esta marcado de
         proposito: continua marcado, e o horario que vier tira a marca
         de "sem informacao" no servidor */
      const marca = obra.checks?.[check.id]
      const pedido = marca?.semInformacao
        ? undefined
        : marcar && !marca
          ? true
          : marca && comHorario.length === 0
            ? false
            : undefined
      await definirHorarios(obra.id, check.id, {
        dias: comHorario.map(({ dia, grupo, hora, membros }) => ({
          dia,
          grupo,
          hora,
          membros,
          local,
          endereco: local === 'outro' ? endereco.trim() : '',
        })),
        marcar: pedido,
      })
      aoFechar()
    } catch (e) {
      setErro(e.message)
    } finally {
      setSalvando(false)
    }
  }

  const desmarcar = async () => {
    setSalvando(true)
    try {
      await desmarcarCheck(obra.id, check.id)
      aoFechar()
    } catch (e) {
      setErro(e.message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo={check.titulo} subtitulo="Onde, o horário de cada data e quem vai" largura={640}>
      <form
        className="horario"
        onSubmit={(e) => {
          e.preventDefault()
          salvar(!marcado)
        }}
        noValidate
      >
        {/* onde e o encontro: o mesmo em todas as datas */}
        <fieldset className="horario__local">
          <legend>Local do encontro</legend>
          {somenteLeitura ? (
            <p className="horario__localtexto">
              {LOCAIS_DO_ENCONTRO.find((l) => l.id === local)?.rotulo}
              {local === 'obra' && enderecoDoCliente ? ` · ${enderecoDoCliente}` : ''}
              {local === 'outro' && endereco ? ` · ${endereco}` : ''}
            </p>
          ) : (
            <>
              <div className="horario__locais" role="radiogroup" aria-label="Local do encontro">
                {LOCAIS_DO_ENCONTRO.map((l) => (
                  <label key={l.id} className={`chip ${local === l.id ? 'is-atual' : ''}`.trim()}>
                    <input
                      type="radio"
                      name="local-encontro"
                      value={l.id}
                      checked={local === l.id}
                      onChange={() => {
                        setLocal(l.id)
                        setErro('')
                      }}
                    />
                    {l.rotulo}
                  </label>
                ))}
              </div>
              {local === 'obra' && (
                <p className="horario__localtexto">
                  {enderecoDoCliente || 'O cliente desta obra ainda não tem endereço no cadastro.'}
                </p>
              )}
              {local === 'outro' && (
                <input
                  className="horario__endereco"
                  value={endereco}
                  onChange={(e) => {
                    setEndereco(e.target.value)
                    setErro('')
                  }}
                  placeholder="Rua, número, bairro e cidade"
                  maxLength={ENDERECO_MAXIMO}
                  aria-label="Endereço do encontro"
                />
              )}
            </>
          )}
        </fieldset>

        {linhas.length === 0 ? (
          <p className="horario__vazio">
            A obra ainda não tem as datas da execução. Defina o período de execução ou acrescente uma data abaixo.
          </p>
        ) : (
          <ul className="horario__lista">
            {linhas.map((l, i) => {
              /* a ultima linha do dia ganha o "+ outro ponto" embaixo */
              const ultimoDoDia = i === linhas.length - 1 || linhas[i + 1].dia !== l.dia
              /* o x tira ESTE ponto; na data da execucao so sai o ponto
                 extra (o grupo 0 e a data dela) */
              const podeTirar = !somenteLeitura && (!execucao.has(l.dia) || l.grupo > 0)
              return (
                <Fragment key={`${l.dia}|${l.grupo}`}>
                  <li className={`horario__linha ${l.hora ? 'is-definida' : ''}`.trim()}>
                    <span className="horario__data">
                      <em>
                        {diaDaSemana(l.dia)}
                        {l.grupo > 0 && ` · ${l.grupo + 1}º ponto`}
                      </em>
                      <strong>{dataBR(l.dia).slice(0, 5)}</strong>
                    </span>

                    <div className="horario__hora">
                      {somenteLeitura ? (
                        <span className="horario__horatexto">{l.hora || '—'}</span>
                      ) : (
                        <CampoHora valor={l.hora} aoMudar={(hora) => mudar(l, 'hora', hora)} vazio="--:--" />
                      )}
                    </div>

                    <div className="horario__pessoas">
                      {l.membros.map((id) => {
                        const p = pessoaPorId(id)
                        return (
                          <span key={id} className="horario__pessoa">
                            <Avatar nome={p?.nome} foto={p?.foto} tamanho={22} titulo={p?.nome} />
                            <span>{p?.nome?.split(' ')[0] ?? 'Pessoa'}</span>
                            {!somenteLeitura && (
                              <button
                                type="button"
                                onClick={() => mudar(l, 'membros', l.membros.filter((m) => m !== id))}
                                aria-label={`Tirar ${p?.nome ?? 'a pessoa'} de ${dataBR(l.dia)}`}
                              >
                                ×
                              </button>
                            )}
                          </span>
                        )
                      })}
                      {!somenteLeitura && pessoas.length > 0 && (
                        <div className="horario__adicionar">
                          {/* so membro da obra entra: a lista e a equipe
                              filtrada por obra.membros, e o multi-select
                              deixa marcar varios de uma vez */}
                          <SeletorMulti
                            valores={l.membros}
                            aoMudar={(v) => mudar(l, 'membros', v.map(String))}
                            opcoes={pessoas.map((p) => ({ valor: String(p.id), rotulo: p.nome }))}
                            vazio="+ Pessoas"
                            mostrarSelecionados={false}
                            aria-label={`Adicionar pessoas em ${dataBR(l.dia)}`}
                          />
                        </div>
                      )}
                      {somenteLeitura && l.membros.length === 0 && <span className="horario__ninguem">ninguém</span>}
                    </div>

                    {podeTirar ? (
                      <button
                        type="button"
                        className="horario__tirar"
                        onClick={() => tirarPonto(l)}
                        aria-label={`Tirar o ponto de ${dataBR(l.dia)} ${l.hora}`}
                        title="Tirar este ponto de encontro"
                      >
                        ×
                      </button>
                    ) : (
                      <span aria-hidden="true" />
                    )}
                  </li>
                  {ultimoDoDia && !somenteLeitura && (
                    <li className="horario__linha horario__linha--outro">
                      <button type="button" className="ferramenta horario__outro" onClick={() => acrescentarPonto(l.dia)}>
                        + Outro ponto de encontro neste dia
                      </button>
                    </li>
                  )}
                </Fragment>
              )
            })}
          </ul>
        )}

        {!somenteLeitura && (
          <div className="horario__nova">
            <CampoData valor={novaData} aoMudar={setNovaData} vazio="Outra data" />
            <button type="button" className="ferramenta" onClick={acrescentarData} disabled={!novaData}>
              Acrescentar data
            </button>
          </div>
        )}

        {erro && (
          <p className="formrot__erro" role="alert">
            {erro}
          </p>
        )}

        {!somenteLeitura && (
          <footer className="formobra__acoes horario__acoes">
            {marcado ? (
              <button
                type="button"
                className="proposta__desmarcar"
                onClick={desmarcar}
                disabled={salvando || Boolean(etapaDepois)}
                title={etapaDepois ? recadoEtapaSeguinte(etapaDepois) : 'Tira a marca do check e guarda os horários'}
              >
                Desmarcar o check
              </button>
            ) : (
              <button type="button" className="formobra__cancelar" onClick={() => salvar(false)} disabled={salvando}>
                Só salvar
              </button>
            )}
            <Button type="submit" loading={salvando}>
              {marcado ? 'Salvar' : 'Salvar e marcar'}
            </Button>
          </footer>
        )}
        {etapaDepois && !somenteLeitura && <p className="horario__trava">{recadoEtapaSeguinte(etapaDepois)}</p>}
      </form>
    </Modal>
  )
}
