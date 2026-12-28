import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, CalendarDays, Check, ChevronDown, ExternalLink, FileText, Trash2, Upload, UserMinus } from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import Avatar from '@/components/Avatar/Avatar'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { CampoArea, CampoPastilhas, CampoSelecao } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { useAuth } from '@/context/AuthContext'
import { useDados } from '@/context/DadosContext'
import { REGIMES } from '@/domain/colaborador'
import {
  CONCLUIDA,
  ETAPAS,
  ETAPA_POR_ID,
  LIMITE_POP,
  MOTIVOS_DESLIGAMENTO,
  MOTIVO_POR_ID,
  ehEstagio,
  situacaoDaEtapa,
} from '@/domain/integracao'
import { dataBR, dataHora, hojeISO } from '@/utils/formato'
import {
  ENDERECO_DO_POP,
  carregarDesligamentos,
  carregarIntegracao,
  enviarPop,
  excluirPop,
  desligar,
  mudarEtapa,
  mudarInicio,
  tirarPessoa,
} from '@/services/integracaoService'
import './Integracao.css'

/* ============================================================
   INTEGRACAO E DESLIGAMENTO (/app/excelencia/integracao-e-desligamento),
   em Pessoas e Cultura. Atualizacao 90.

   Em integracao   quem chegou: todo usuario novo entra sozinho. Cada um
                   mostra as etapas do POP em sequencia, com o prazo, a
                   data e quem marcou; `integracao_etapas` escolhe a etapa
                   em que a pessoa esta (as de antes ficam marcadas).
   Concluídas      quem ja passou por todas.
   Desligamento    quem saiu do Atmosfera e quem trocou de cargo.

   O botao Desligamento (atualizacao 93) serve aos dois casos: a pessoa so
   troca de cargo (a "Efetivação", para quem e estagiario) ou sai de vez.
   Pede as mesmas permissoes da aba Usuarios.

   O botao do POP abre o PDF numa janela da propria tela; ali dentro,
   `integracao_pop` troca o arquivo ou exclui.
   ============================================================ */

const ABAS = [
  { id: 'andamento', rotulo: 'Em integração' },
  { id: 'concluidas', rotulo: 'Concluídas' },
  { id: 'desligamento', rotulo: 'Desligamento' },
]

const OPCOES_ETAPA = [
  ...ETAPAS.map((e, i) => ({ valor: e.id, rotulo: `${i + 1}. ${e.rotulo}` })),
  { valor: CONCLUIDA, rotulo: 'Integração concluída' },
]

const posicaoDe = (etapa) => (etapa === CONCLUIDA ? ETAPAS.length : ETAPAS.findIndex((e) => e.id === etapa))

const tamanhoLegivel = (bytes) =>
  !bytes ? '' : bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

const umaOuVarias = (n, uma, varias) => `${n} ${n === 1 ? uma : varias}`

/* o dia (AAAA-MM-DD) de um carimbo do banco, no fuso de Sao Paulo */
const DIA_SP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })
const diaDe = (carimbo) => (carimbo ? DIA_SP.format(new Date(carimbo)) : '')

export default function Integracao() {
  const { pode } = useDados()
  const [parametros, setParametros] = useSearchParams()
  const aba = ABAS.find((a) => a.id === parametros.get('aba'))?.id ?? 'andamento'
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const [vendoPop, setVendoPop] = useState(false)
  const [desligando, setDesligando] = useState(false)
  /* muda a cada desligamento: a lista da aba le de novo */
  const [versao, setVersao] = useState(0)
  const podeMudar = pode('integracao_etapas')
  const podeTrocar = pode('editar_cargo_titulo')
  const podeExcluir = pode('editar_usuario')

  const ler = useCallback(() => {
    carregarIntegracao()
      .then((d) => {
        setDados(d)
        setErro('')
      })
      .catch((falha) => setErro(falha.message))
  }, [])
  /* ao abrir e ao voltar para a janela: outra pessoa pode ter marcado */
  useEffect(() => {
    ler()
    window.addEventListener('focus', ler)
    return () => window.removeEventListener('focus', ler)
  }, [ler])

  const trocarPessoa = useCallback(
    (pessoa) =>
      setDados((d) =>
        d && {
          ...d,
          pessoas: d.pessoas.some((p) => p.id === pessoa.id)
            ? d.pessoas.map((p) => (p.id === pessoa.id ? pessoa : p))
            : [pessoa, ...d.pessoas],
        },
      ),
    [],
  )
  const tirarDaLista = useCallback((id) => setDados((d) => d && { ...d, pessoas: d.pessoas.filter((p) => p.id !== id) }), [])

  /* no celular as abas rolam de lado: a aberta fica a vista */
  const barra = useRef(null)
  useEffect(() => {
    const atual = barra.current?.querySelector('.is-atual')
    if (atual) barra.current.scrollLeft = atual.offsetLeft - barra.current.offsetLeft - 24
  }, [aba])

  const pessoas = dados?.pessoas ?? []
  const emAndamento = pessoas.filter((p) => p.atual !== CONCLUIDA)
  const concluidas = pessoas
    .filter((p) => p.atual === CONCLUIDA)
    .sort((a, b) => String(b.concluidaEm ?? '').localeCompare(String(a.concluidaEm ?? '')))
  const contagem = { andamento: emAndamento.length, concluidas: concluidas.length }

  return (
    <AppShell>
      <section className="integ">
        <header className="integ__topo">
          <div>
            <h1 className="tela__titulo">Integração e Desligamento</h1>
            <p className="tela__lead">Pessoas e Cultura</p>
          </div>
          {dados && (
            /* um botao so (22/12): abre o POP, e quem pode troca ou exclui ali dentro */
            <div className="integ__pop">
              {(podeTrocar || podeExcluir) && (
                <button type="button" className="acao acao--fraca" onClick={() => setDesligando(true)}>
                  <UserMinus size={16} aria-hidden="true" />
                  <span>Desligamento</span>
                </button>
              )}
              <button type="button" className="acao acao--padrao integ__abrir-pop" onClick={() => setVendoPop(true)}>
                <FileText size={16} aria-hidden="true" />
                <span>POP da integração</span>
              </button>
            </div>
          )}
        </header>

        <nav ref={barra} className="integ__abas" aria-label="Integração e Desligamento">
          {ABAS.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`integ__aba ${aba === a.id ? 'is-atual' : ''}`.trim()}
              aria-current={aba === a.id ? 'page' : undefined}
              onClick={() => setParametros(a.id === 'andamento' ? {} : { aba: a.id }, { replace: true })}
            >
              {a.rotulo}
              {dados && a.id in contagem && <span className="integ__aba-numero">{contagem[a.id]}</span>}
            </button>
          ))}
        </nav>

        {aba === 'desligamento' ? (
          <Desligamentos key={versao} />
        ) : erro ? (
          <p className="integ__erro" role="alert">
            {erro}
          </p>
        ) : !dados ? (
          <p className="integ__vazio">Carregando...</p>
        ) : (
          <Lista
            key={aba}
            concluidas={aba === 'concluidas'}
            pessoas={aba === 'concluidas' ? concluidas : emAndamento}
            hoje={dados.hoje}
            podeMudar={podeMudar}
            aoTrocar={trocarPessoa}
            aoTirar={tirarDaLista}
          />
        )}
      </section>

      {vendoPop && dados && (
        <ModalPop
          pop={dados.pop}
          podeEditar={pode('integracao_pop')}
          aoMudar={(pop) => setDados((d) => ({ ...d, pop }))}
          aoFechar={() => setVendoPop(false)}
        />
      )}
      {desligando && (
        <ModalDesligamento
          podeTrocar={podeTrocar}
          podeExcluir={podeExcluir}
          aoDesligar={() => {
            ler()
            setVersao((v) => v + 1)
            setParametros({ aba: 'desligamento' }, { replace: true })
          }}
          aoFechar={() => setDesligando(false)}
        />
      )}
    </AppShell>
  )
}

/* ---------------- a lista ---------------- */

function Lista({ concluidas, pessoas, hoje, podeMudar, aoTrocar, aoTirar }) {
  if (pessoas.length === 0) {
    return (
      <p className="integ__vazio">
        {concluidas
          ? 'Ninguém concluiu a integração ainda.'
          : 'Ninguém em integração agora. Quem for cadastrado no Atmosfera aparece aqui sozinho.'}
      </p>
    )
  }
  return (
    <ul className="integ__lista">
      {pessoas.map((p) => (
        <li key={p.id}>
          <CartaoPessoa pessoa={p} hoje={hoje} podeMudar={podeMudar} aoTrocar={aoTrocar} aoTirar={aoTirar} />
        </li>
      ))}
    </ul>
  )
}

/** O prazo da etapa que falta: a data, "hoje" ou atrasada. */
function Prazo({ etapa, hoje }) {
  if (!etapa?.prazo || etapa.feita) return null
  const situacao = situacaoDaEtapa(etapa, hoje)
  return (
    <span className="integ__prazo" data-situacao={situacao}>
      {situacao === 'atrasada' && <AlertTriangle size={13} aria-hidden="true" />}
      {situacao === 'hoje' ? 'Prazo: hoje' : `Prazo: ${dataBR(etapa.prazo)}`}
      {situacao === 'atrasada' && ' · atrasada'}
    </span>
  )
}

function CartaoPessoa({ pessoa: p, hoje, podeMudar, aoTrocar, aoTirar }) {
  const { pessoaPorId } = useDados()
  const foto = pessoaPorId(p.id)?.foto ?? null
  const [aberto, setAberto] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [voltar, setVoltar] = useState(null)
  const [mudandoInicio, setMudandoInicio] = useState(false)
  const [tirando, setTirando] = useState(false)

  const concluida = p.atual === CONCLUIDA
  const feitas = p.etapas.filter((e) => e.feita).length
  const atual = p.etapas.find((e) => e.id === p.atual) ?? null
  const atrasadas = p.etapas.filter((e) => situacaoDaEtapa(e, hoje) === 'atrasada').length
  const proxima = concluida ? null : (ETAPAS[posicaoDe(p.atual) + 1]?.id ?? CONCLUIDA)

  const irPara = (etapa) => {
    setSalvando(true)
    setErro('')
    return mudarEtapa(p.id, etapa)
      .then(aoTrocar)
      .catch((falha) => setErro(falha.message))
      .finally(() => setSalvando(false))
  }

  /* voltar desmarca: pede confirmacao quando alguma marcada vai sair */
  const escolher = (etapa) => {
    if (etapa === p.atual) return
    const sairiam = p.etapas.slice(posicaoDe(etapa)).filter((e) => e.feita).length
    if (sairiam > 0) setVoltar({ etapa, sairiam })
    else irPara(etapa)
  }

  return (
    <article className="integ__pessoa" data-situacao={concluida ? 'concluida' : atrasadas ? 'atrasada' : 'ok'}>
      <div className="integ__cabeca">
        <Avatar nome={p.nome} foto={foto} tamanho={34} />
        <div className="integ__quem">
          <strong>{p.nome}</strong>
          <span>{[p.setor, p.cargo].filter(Boolean).join(' · ') || 'Sem setor'}</span>
        </div>
        <div className="integ__datas">
          {podeMudar ? (
            <button type="button" className="integ__inicio" onClick={() => setMudandoInicio(true)} title="Mudar o primeiro dia">
              <CalendarDays size={14} aria-hidden="true" />
              Início {dataBR(p.inicio)}
            </button>
          ) : (
            <span className="integ__inicio">
              <CalendarDays size={14} aria-hidden="true" />
              Início {dataBR(p.inicio)}
            </span>
          )}
          {concluida && p.concluidaEm && <span className="integ__concluida">Concluída em {dataBR(diaDe(p.concluidaEm))}</span>}
        </div>
        {podeMudar && (
          <button
            type="button"
            className="integ__icone integ__icone--perigo"
            onClick={() => setTirando(true)}
            title="Tirar da integração"
            aria-label={`Tirar ${p.nome} da integração`}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="integ__progresso">
        <ol
          className="integ__trilha"
          aria-label={`${feitas} de ${p.etapas.length} etapas feitas`}
          style={{ '--feito': Math.min(posicaoDe(p.atual), p.etapas.length - 1) / Math.max(1, p.etapas.length - 1) }}
        >
          {p.etapas.map((e, i) => {
            const etapa = ETAPA_POR_ID.get(e.id)
            const situacao = situacaoDaEtapa(e, hoje)
            return (
              <li
                key={e.id}
                className="integ__ponto"
                data-situacao={situacao}
                data-atual={e.id === p.atual || undefined}
                title={`${i + 1}. ${etapa.rotulo}${e.feita ? ` · feita em ${dataBR(diaDe(e.feita.em))}` : ''}`}
              >
                {e.feita ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : i + 1}
              </li>
            )
          })}
        </ol>
        <span className="integ__contagem">
          {feitas} de {p.etapas.length}
        </span>
      </div>

      {!concluida && atual && (
        <p className="integ__agora">
          <span>Agora:</span> <strong>{ETAPA_POR_ID.get(atual.id).rotulo}</strong>
          <span className="integ__resp">{ETAPA_POR_ID.get(atual.id).responsavel}</span>
          <Prazo etapa={atual} hoje={hoje} />
          {atrasadas > 1 && <span className="integ__prazo" data-situacao="atrasada">{umaOuVarias(atrasadas, 'etapa atrasada', 'etapas atrasadas')}</span>}
        </p>
      )}

      {podeMudar && (
        <div className="integ__mudar">
          <CampoSelecao
            rotulo="Etapa atual"
            opcoes={OPCOES_ETAPA}
            value={p.atual}
            onChange={(e) => escolher(e.target.value)}
            disabled={salvando}
          />
          {!concluida && (
            <button type="button" className="acao acao--padrao" disabled={salvando} onClick={() => irPara(proxima)}>
              <Check size={15} aria-hidden="true" />
              <span>{proxima === CONCLUIDA ? 'Concluir a integração' : 'Concluir esta etapa'}</span>
            </button>
          )}
        </div>
      )}
      {erro && (
        <p className="integ__erro" role="alert">
          {erro}
        </p>
      )}

      <button type="button" className="integ__ver" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        {aberto ? 'Esconder as etapas' : 'Ver as etapas'}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {aberto && <Etapas pessoa={p} hoje={hoje} />}

      <Confirma
        aberto={Boolean(voltar)}
        tom="acao"
        titulo="Voltar a etapa"
        mensagem={
          voltar
            ? `${p.nome} volta para "${voltar.etapa === CONCLUIDA ? 'Integração concluída' : ETAPA_POR_ID.get(voltar.etapa)?.rotulo}" e ${umaOuVarias(voltar.sairiam, 'etapa marcada fica', 'etapas marcadas ficam')} desmarcada${voltar.sairiam === 1 ? '' : 's'}, sem a data e quem marcou.`
            : ''
        }
        rotuloConfirmar="Voltar"
        aoConfirmar={() => irPara(voltar.etapa)}
        aoFechar={() => setVoltar(null)}
      />
      <Confirma
        aberto={tirando}
        titulo="Tirar da integração"
        mensagem={`${p.nome} sai desta lista, com as etapas marcadas. O cadastro no Atmosfera não muda.`}
        rotuloConfirmar="Tirar"
        aoConfirmar={() =>
          tirarPessoa(p.id)
            .then(() => aoTirar(p.id))
            .catch((falha) => setErro(falha.message))
        }
        aoFechar={() => setTirando(false)}
      />
      {mudandoInicio && <ModalInicio pessoa={p} aoTrocar={aoTrocar} aoFechar={() => setMudandoInicio(false)} />}
    </article>
  )
}

/** As etapas em sequencia: o que e, de quem, o prazo e quem marcou. */
function Etapas({ pessoa: p, hoje }) {
  return (
    <ol className="integ__etapas">
      {p.etapas.map((e, i) => {
        const etapa = ETAPA_POR_ID.get(e.id)
        return (
          <li key={e.id} className="integ__etapa" data-situacao={situacaoDaEtapa(e, hoje)} data-atual={e.id === p.atual || undefined}>
            <span className="integ__marca" aria-hidden="true">
              {e.feita ? <Check size={14} strokeWidth={3} /> : i + 1}
            </span>
            <div className="integ__etapa-texto">
              <strong>{etapa.rotulo}</strong>
              <span className="integ__resp">{etapa.responsavel}</span>
              <span className="integ__resumo">{etapa.resumo}</span>
              {e.feita ? (
                <span className="integ__feita">
                  Marcada em {dataHora(e.feita.em)}
                  {e.feita.por ? ` por ${e.feita.por}` : ''}
                </span>
              ) : (
                <Prazo etapa={e} hoje={hoje} />
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/* ---------------- os pop-ups ---------------- */

function ModalInicio({ pessoa: p, aoTrocar, aoFechar }) {
  const [inicio, setInicio] = useState(p.inicio)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const salvar = (e) => {
    e.preventDefault()
    setSalvando(true)
    setErro('')
    mudarInicio(p.id, inicio)
      .then((pessoa) => {
        aoTrocar(pessoa)
        aoFechar()
      })
      .catch((falha) => {
        setErro(falha.message)
        setSalvando(false)
      })
  }
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Primeiro dia" subtitulo={p.nome} largura={420}>
      <form className="integ__form" onSubmit={salvar} noValidate>
        <CampoData rotulo="Primeiro dia na empresa" valor={inicio} aoMudar={setInicio} dica="Os prazos das etapas contam deste dia." />
        {erro && (
          <p className="integ__erro" role="alert">
            {erro}
          </p>
        )}
        <footer className="integ__rodape">
          <Button type="submit" loading={salvando} disabled={!inicio || inicio === p.inicio}>
            Salvar
          </Button>
        </footer>
      </form>
    </Modal>
  )
}

/**
 * O desligamento: o motivo decide se a pessoa continua (troca de cargo) ou
 * sai. Sair exclui a conta na hora e nao tem volta, entao pede confirmacao.
 */
function ModalDesligamento({ podeTrocar, podeExcluir, aoDesligar, aoFechar }) {
  const { equipe, titulos, cargos, recarregar } = useDados()
  const { user } = useAuth()
  const [form, setForm] = useState({ usuarioId: '', motivo: '', data: hojeISO(), cargoTituloId: '', setor: '', regime: '', observacao: '' })
  const [confirmando, setConfirmando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const mudar = (campo) => (e) => {
    setErro('')
    setForm((f) => ({ ...f, [campo]: e?.target ? e.target.value : (e ?? '') }))
  }

  const opcoes = useMemo(
    () =>
      equipe
        .filter((u) => u.ativo !== false && String(u.id) !== String(user?.id))
        .map((u) => ({ valor: String(u.id), rotulo: u.nome }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
    [equipe, user?.id],
  )
  const pessoa = equipe.find((u) => String(u.id) === form.usuarioId) ?? null
  const estagio = Boolean(pessoa) && ehEstagio({ cargo: pessoa.cargoTitulo, regime: pessoa.regime })
  const motivo = MOTIVO_POR_ID.get(form.motivo) ?? null
  const motivos = MOTIVOS_DESLIGAMENTO.filter((m) => (m.saiu ? podeExcluir : podeTrocar) && (!m.soEstagio || estagio))

  const escolherPessoa = (e) => {
    const nova = equipe.find((u) => String(u.id) === e.target.value)
    setErro('')
    setForm((f) => ({ ...f, usuarioId: e.target.value, motivo: '', cargoTituloId: '', regime: '', setor: nova?.cargo ?? '' }))
  }
  const salvar = async () => {
    setSalvando(true)
    setErro('')
    try {
      await desligar(form)
      await recarregar()
      aoDesligar()
      aoFechar()
    } catch (falha) {
      setErro(falha.message)
      setSalvando(false)
    }
  }
  const pronto = pessoa && motivo && form.data && (motivo.saiu || form.cargoTituloId)

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Desligamento" largura={560}>
      <form
        className="integ__form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (motivo.saiu) setConfirmando(true)
          else salvar()
        }}
      >
        <CampoSelecao rotulo="Pessoa" vazio="Escolha a pessoa" opcoes={opcoes} busca="Procurar colaborador" value={form.usuarioId} onChange={escolherPessoa} />
        {pessoa && (
          <>
            <p className="integ__cargo-atual">
              Cargo atual: <strong>{pessoa.cargoTitulo || 'sem cargo'}</strong>
              {pessoa.regime ? ` · ${pessoa.regime}` : ''}
            </p>
            <CampoPastilhas
              rotulo="Motivo"
              opcoes={motivos.map((m) => ({ valor: m.id, rotulo: m.rotulo }))}
              valor={form.motivo}
              aoMudar={(id) => setForm((f) => ({ ...f, motivo: id, regime: id === 'efetivacao' && podeExcluir ? 'CLT' : '' }))}
            />
          </>
        )}
        {motivo && !motivo.saiu && (
          <>
            <CampoSelecao
              rotulo="Cargo novo"
              vazio="Escolha o cargo"
              busca="Procurar cargo"
              opcoes={titulos
                .filter((t) => String(t.id) !== String(pessoa.cargoTituloId) && !(motivo.soEstagio && ehEstagio({ cargo: t.nome })))
                .map((t) => ({ valor: String(t.id), rotulo: t.nome }))}
              value={form.cargoTituloId}
              onChange={mudar('cargoTituloId')}
            />
            {podeExcluir && (
              <div className="integ__dupla">
                <CampoSelecao rotulo="Setor" opcoes={cargos.map((c) => ({ valor: c.chave, rotulo: c.nome }))} value={form.setor} onChange={mudar('setor')} />
                <CampoSelecao
                  rotulo="Contrato"
                  vazio="Não mudar"
                  opcoes={[{ valor: '', rotulo: 'Não mudar' }, ...REGIMES.map((r) => ({ valor: r, rotulo: r }))]}
                  value={form.regime}
                  onChange={mudar('regime')}
                />
              </div>
            )}
          </>
        )}
        {motivo && (
          <>
            <CampoData rotulo={motivo.saiu ? 'Data da saída' : 'Data da mudança'} valor={form.data} aoMudar={mudar('data')} max={motivo.saiu ? hojeISO() : undefined} />
            <CampoArea rotulo="Observações" value={form.observacao} onChange={mudar('observacao')} maxLength={2000} linhas={2} />
          </>
        )}
        {erro && (
          <p className="integ__erro" role="alert">
            {erro}
          </p>
        )}
        <footer className="integ__rodape">
          <Button type="submit" loading={salvando} disabled={!pronto}>
            {!motivo ? 'Continuar' : motivo.saiu ? 'Desligar' : motivo.soEstagio ? 'Efetivar' : 'Trocar o cargo'}
          </Button>
        </footer>
      </form>
      <Confirma
        aberto={confirmando}
        nivel={1}
        titulo={`Desligar ${pessoa?.nome ?? ''}`}
        mensagem="A conta é excluída agora: a pessoa perde o acesso, e os dados pessoais dela saem do sistema. O nome continua no histórico."
        ciencia="Entendi que não dá para desfazer"
        rotuloConfirmar="Desligar"
        aoConfirmar={salvar}
        aoFechar={() => setConfirmando(false)}
      />
    </Modal>
  )
}

/**
 * O POP de agora, aberto na propria tela (o PDF dentro da janela). Quem
 * tem `integracao_pop` troca ou exclui o arquivo ali mesmo.
 */
function ModalPop({ pop, podeEditar, aoMudar, aoFechar }) {
  const campo = useRef(null)
  const [enviando, setEnviando] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const [erro, setErro] = useState('')
  /* o PDF vira um endereco blob: a API nao deixa ser aberta dentro de outra pagina */
  const [previa, setPrevia] = useState({ url: '', lendo: false, falhou: false })
  const versao = pop ? `${pop.nome}|${pop.enviadoEm ?? ''}` : ''

  useEffect(() => {
    if (!versao) {
      setPrevia({ url: '', lendo: false, falhou: false })
      return undefined
    }
    let vivo = true
    let endereco = ''
    setPrevia({ url: '', lendo: true, falhou: false })
    fetch(ENDERECO_DO_POP, { credentials: 'same-origin' })
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.blob()
      })
      .then((dado) => {
        if (!vivo) return
        endereco = URL.createObjectURL(new Blob([dado], { type: 'application/pdf' }))
        setPrevia({ url: endereco, lendo: false, falhou: false })
      })
      .catch(() => vivo && setPrevia({ url: '', lendo: false, falhou: true }))
    return () => {
      vivo = false
      if (endereco) URL.revokeObjectURL(endereco)
    }
  }, [versao])

  const escolher = (e) => {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return
    if (arquivo.type !== 'application/pdf' && !/\.pdf$/i.test(arquivo.name)) {
      setErro('O POP precisa ser um arquivo PDF.')
      return
    }
    if (arquivo.size > LIMITE_POP) {
      setErro(`O PDF passa de ${tamanhoLegivel(LIMITE_POP)}.`)
      return
    }
    setEnviando(true)
    setErro('')
    enviarPop(arquivo)
      .then(aoMudar)
      .catch((falha) => setErro(falha.message))
      .finally(() => setEnviando(false))
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo="POP da integração" largura={pop ? 980 : 480}>
      <div className="integ__form">
        {pop ? (
          <>
            <div className="integ__arquivo">
              <FileText size={24} aria-hidden="true" />
              <div className="integ__arquivo-nome">
                <strong>{pop.nome}</strong>
                <small>
                  {[tamanhoLegivel(pop.tamanho), pop.enviadoEm && `enviado em ${dataHora(pop.enviadoEm)}`, pop.enviadoPor && `por ${pop.enviadoPor}`]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
              <a className="integ__icone" href={ENDERECO_DO_POP} target="_blank" rel="noopener noreferrer" title="Abrir em outra aba" aria-label="Abrir o POP em outra aba">
                <ExternalLink size={16} aria-hidden="true" />
              </a>
              {podeEditar && (
                <>
                  <button
                    type="button"
                    className="acao acao--fraca integ__trocar"
                    onClick={() => campo.current?.click()}
                    disabled={enviando}
                  >
                    <Upload size={15} aria-hidden="true" />
                    {enviando ? 'Enviando...' : 'Trocar PDF'}
                  </button>
                  <button
                    type="button"
                    className="integ__icone integ__icone--perigo"
                    onClick={() => setExcluindo(true)}
                    title="Excluir o POP"
                    aria-label="Excluir o POP"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
            {previa.url ? (
              <iframe className="integ__previa" src={previa.url} title={`POP: ${pop.nome}`} />
            ) : (
              <p className="integ__vazio">
                {previa.falhou ? 'Não deu para mostrar o PDF aqui. Use o botão de abrir em outra aba.' : 'Abrindo o PDF...'}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="integ__vazio">Nenhum POP enviado ainda.</p>
            {podeEditar && (
              <footer className="integ__rodape">
                <Button type="button" loading={enviando} onClick={() => campo.current?.click()}>
                  <Upload size={16} aria-hidden="true" />
                  Enviar o PDF
                </Button>
              </footer>
            )}
          </>
        )}

        <input ref={campo} type="file" accept="application/pdf,.pdf" hidden onChange={escolher} />
        {erro && (
          <p className="integ__erro" role="alert">
            {erro}
          </p>
        )}
      </div>

      <Confirma
        aberto={excluindo}
        nivel={1}
        titulo="Excluir o POP"
        mensagem={`"${pop?.nome}" sai da tela${pop?.noSharePoint ? ' e vai para a lixeira do SharePoint' : ''}. Até um novo ser enviado, o botão do POP abre sem arquivo.`}
        rotuloConfirmar="Excluir"
        aoConfirmar={() =>
          excluirPop()
            .then(() => aoMudar(null))
            .catch((falha) => setErro(falha.message))
        }
        aoFechar={() => setExcluindo(false)}
      />
    </Modal>
  )
}

/* ---------------- quem saiu ---------------- */

function Desligamentos() {
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => {
    carregarDesligamentos()
      .then(setLista)
      .catch((falha) => setErro(falha.message))
  }, [])

  if (erro) {
    return (
      <p className="integ__erro" role="alert">
        {erro}
      </p>
    )
  }
  if (!lista) return <p className="integ__vazio">Carregando...</p>
  if (!lista.length) return <p className="integ__vazio">Nenhum desligamento registrado.</p>
  return (
    <ul className="integ__saidas">
      {lista.map((d) => (
        <li key={d.id} className="integ__saida">
          <Avatar nome={d.pessoa} tamanho={36} />
          <div className="integ__quem">
            <strong>{d.pessoa}</strong>
            <span>{[d.setor || 'Sem setor', d.saiu && d.cargo].filter(Boolean).join(' · ')}</span>
            {d.motivo && (
              <span>
                <b>{MOTIVO_POR_ID.get(d.motivo)?.rotulo}</b>
                {!d.saiu && `: de ${d.cargo || 'sem cargo'} para ${d.cargoDepois}`}
                {d.setorDepois && d.setorDepois !== d.setor && `, no setor ${d.setorDepois}`}
                {d.regimeDepois && d.regimeDepois !== d.regime && `, contrato ${d.regimeDepois}`}
              </span>
            )}
            {d.observacao && <span>{d.observacao}</span>}
          </div>
          <div className="integ__saida-quando">
            <span>{d.saiu ? 'Saiu' : 'Mudou'} em {dataBR(d.data ?? diaDe(d.em))}</span>
            <small>{d.proprio ? 'Excluiu o próprio cadastro' : d.quem ? `${d.motivo ? 'Feito' : 'Excluído'} por ${d.quem}` : ''}</small>
          </div>
        </li>
      ))}
    </ul>
  )
}
