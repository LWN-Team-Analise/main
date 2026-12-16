import { ArrowLeft, Check, KeyRound, Trash2 } from 'lucide-react'
import { Fragment, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import AppShell from '@/components/AppShell/AppShell'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import EscolhaCor from '@/components/EscolhaCor/EscolhaCor'
import { useAuth } from '@/context/AuthContext'
import { useDados } from '@/context/DadosContext'
import { CANAIS_AVISO, CHAVES_AVISO, CHAVES_PRINCIPAIS, canalValendo, normalizar } from '@/domain/permissoes'
import { CORES_SETOR } from './ModalCargos'
import './ModalCargos.css'
import './SetorPagina.css'

/**
 * Um SETOR, numa tela propria (/app/usuarios/setores/:id): nome, sigla,
 * cor, acesso total e a tela da TV.
 *
 * As PERMISSOES e as NOTIFICACOES sairam daqui (14/12): moram na tela
 * unica "Gerenciar permissões" (GerenciarPermissoes.jsx), com todos os
 * setores lado a lado — la se da uma permissao a varios de uma vez, ou a
 * um cargo, ou a uma pessoa. O botao do alto leva para la com a coluna
 * deste setor marcada.
 *
 * Setor e o grupo da equipe (Comercial, Excelencia, GQ) — e nao o cargo
 * de cada pessoa. No banco ele continua sendo a tabela `cargo`.
 *
 * As duas travas que a API aplica, espelhadas aqui: o acesso total e a
 * tela da TV so sao ligados (ou desligados) por quem tem acesso total.
 */
export default function SetorPagina() {
  const { id } = useParams()
  const navegar = useNavigate()
  const { cargos, equipe, carregando, atualizarCargo, removerCargo } = useDados()
  const { user } = useAuth()

  const cargo = cargos.find((c) => String(c.id) === String(id)) ?? null

  const [form, setForm] = useState(null)
  const [erro, setErro] = useState('')
  const [recado, setRecado] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [conferindo, setConferindo] = useState(false)

  /* o recado (salvo, nada mudou) sai sozinho do balao flutuante; o erro fica */
  useEffect(() => {
    if (!recado) return undefined
    const t = setTimeout(() => setRecado(''), 5000)
    return () => clearTimeout(t)
  }, [recado])

  /* comeca com o que o setor tem; so na primeira vez, para a recarga
     depois de salvar nao desfazer nada */
  useEffect(() => {
    if (!cargo || form) return
    setForm({
      nome: cargo.nome,
      cor: cargo.cor,
      curto: cargo.curto ?? '',
      acessoTotal: Boolean(cargo.acessoTotal),
      painelTv: Boolean(cargo.painelTv),
    })
  }, [cargo, form])

  const voltar = () => navegar('/app/usuarios', { state: { abrir: 'setores' } })

  if (!cargo || !form) {
    return (
      <AppShell>
        <section className="setorpag">
          <header className="setorpag__topo">
            <BotaoVoltar aoClicar={voltar} />
            <h1 className="setorpag__titulo">Setor</h1>
          </header>
          <p className="setorpag__vazio">
            {carregando || cargos.length === 0 ? 'Carregando o setor...' : 'Este setor não existe mais.'}
          </p>
        </section>
      </AppShell>
    )
  }

  const emUso = equipe.filter((p) => p.cargo === cargo.chave).length
  const souTotal = Boolean(user?.acessoTotal)
  const valem = normalizar(cargo.permissoes ?? [])
  const nPermissoes = valem.filter((c) => CHAVES_PRINCIPAIS.includes(c)).length
  const nAvisos = new Set([
    ...valem.filter((c) => CHAVES_AVISO.includes(c)),
    ...CANAIS_AVISO.flatMap((c) => (c.campo ? canalValendo(cargo[c.campo], valem) : [])),
  ]).size

  const mudar = (campo) => (valor) => {
    setForm((atual) => ({ ...atual, [campo]: valor }))
    setErro('')
    setRecado('')
  }

  /* O QUE MUDOU em relacao ao setor como esta gravado: e so isso que a
     confirmacao mostra, e sem mudanca nenhuma nao ha o que salvar */
  const dadosMudados = []
  if (form.nome.trim() !== cargo.nome) dadosMudados.push(['Nome', `${cargo.nome} → ${form.nome.trim()}`])
  if (String(form.curto ?? '').trim() !== String(cargo.curto ?? '').trim()) {
    dadosMudados.push(['Sigla', `${cargo.curto || '—'} → ${String(form.curto ?? '').trim() || '—'}`])
  }
  if (String(form.cor ?? '').toLowerCase() !== String(cargo.cor ?? '').toLowerCase()) {
    dadosMudados.push([
      'Cor',
      <span key="cor" className="setorconf__cores">
        <i style={{ background: cargo.cor }} /> → <i style={{ background: form.cor }} />
      </span>,
    ])
  }
  if (form.acessoTotal !== Boolean(cargo.acessoTotal)) {
    dadosMudados.push(['Acesso total', form.acessoTotal ? 'Ligado: passa por qualquer permissão' : 'Desligado'])
  }
  if (form.painelTv !== Boolean(cargo.painelTv)) {
    dadosMudados.push(['Tela da TV', form.painelTv ? 'Ligada: página inicial automática, sem Outlook' : 'Desligada'])
  }
  const mudou = dadosMudados.length > 0

  const gerenciar = () =>
    mudou
      ? setErro('Salve ou desfaça as mudanças deste setor antes de ir para as permissões.')
      : navegar(`/app/usuarios/permissoes?por=setor&id=${cargo.id}`)

  /* o "Salvar" so confere e abre a confirmacao — e so se algo mudou */
  const enviar = (evento) => {
    evento.preventDefault()
    if (!mudou) {
      setRecado('Nada mudou: não há o que salvar.')
      return
    }
    const nome = form.nome.trim()
    if (!nome) {
      setErro('Informe o nome do setor.')
      return
    }
    if (cargos.some((c) => c.id !== cargo.id && c.nome.toLowerCase() === nome.toLowerCase())) {
      setErro('Já existe um setor com esse nome.')
      return
    }
    setConferindo(true)
  }

  const gravar = async () => {
    setSalvando(true)
    try {
      await atualizarCargo(cargo.id, {
        nome: form.nome.trim(),
        curto: String(form.curto ?? '').trim(),
        cor: form.cor,
        acessoTotal: form.acessoTotal,
        painelTv: form.painelTv,
      })
      setRecado('Setor salvo.')
    } catch (e) {
      setErro(e.message)
    } finally {
      setConferindo(false)
      setSalvando(false)
    }
  }

  const apagar = async () => {
    setSalvando(true)
    try {
      await removerCargo(cargo.id)
      voltar()
    } catch (e) {
      setErro(e.message)
      setConfirmando(false)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <AppShell semChat>
      <form className="setorpag" onSubmit={enviar}>
        <header className="setorpag__topo">
          <BotaoVoltar aoClicar={voltar} />
          <div className="setorpag__titulos">
            <h1 className="setorpag__titulo">
              <span className="cargos__etiqueta is-previa" style={{ '--cargo-cor': form.cor }}>
                {form.nome.trim() || 'Nome do setor'}
              </span>
            </h1>
            <p className="setorpag__sub">
              {emUso} pessoa{emUso === 1 ? '' : 's'} neste setor ·{' '}
              {cargo.acessoTotal
                ? 'acesso total'
                : `${nPermissoes} de ${CHAVES_PRINCIPAIS.length} permissões · ${nAvisos} ${nAvisos === 1 ? 'notificação' : 'notificações'}`}
            </p>
          </div>
          {/* as permissoes moram na tela unica, com todos os setores lado a lado */}
          <button type="button" className="setorpag__varios" onClick={gerenciar}>
            <KeyRound size={15} aria-hidden="true" />
            Gerenciar permissões
          </button>
        </header>

        <div className="setorpag__cartao vidro">
          {/* ---------------- quem e o setor ---------------- */}
          <section className="setorpag__ident" aria-labelledby="setor-dados">
            <h2 id="setor-dados" className="setorpag__subtitulo">
              Identificação
            </h2>
            <div className="setorpag__identlinha">
              <div className="cargos__linhacampos setorpag__nomes">
                <label className="cargos__campo cargos__campo--nome">
                  <span>Nome</span>
                  <input value={form.nome} onChange={(e) => mudar('nome')(e.target.value)} placeholder="Ex.: Jurídico" />
                </label>
                <label className="cargos__campo cargos__campo--sigla">
                  <span>Sigla</span>
                  <input value={form.curto} onChange={(e) => mudar('curto')(e.target.value)} placeholder="jur" maxLength={6} />
                </label>
              </div>

              <div className="setorpag__cor">
                <EscolhaCor valor={form.cor} aoMudar={mudar('cor')} rotulo="Cor e opacidade" />
                <div className="cargos__paleta">
                  {CORES_SETOR.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`cargos__cor ${form.cor.toLowerCase() === c ? 'is-atual' : ''}`.trim()}
                      style={{ background: c }}
                      onClick={() => mudar('cor')(c)}
                      aria-label={`Usar a cor ${c}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <label
              className={`cargos__total ${souTotal ? '' : 'is-travada'}`.trim()}
              title={souTotal ? undefined : 'Só quem tem acesso total pode mudar esta opção.'}
            >
              <input
                type="checkbox"
                checked={form.acessoTotal}
                onChange={(e) => mudar('acessoTotal')(e.target.checked)}
                disabled={!souTotal}
              />
              <span>
                Edita as tarefas de <strong>todos</strong> os setores e passa por qualquer permissão
              </span>
            </label>

            {/* a televisao da empresa: so a pagina inicial, trocando de Grade
                para Quadro sozinha, e sem o login do Outlook — por isso so
                quem tem acesso total liga ou desliga */}
            <label
              className={`cargos__total ${souTotal ? '' : 'is-travada'}`.trim()}
              title={souTotal ? undefined : 'Só quem tem acesso total pode mudar esta opção.'}
            >
              <input
                type="checkbox"
                checked={form.painelTv}
                onChange={(e) => mudar('painelTv')(e.target.checked)}
                disabled={!souTotal}
              />
              <span>
                <strong>Tela da TV</strong>: uma tela só (avisos, aniversariantes, agenda, destaques e as tarefas), sem menu, e entra
                sem o Outlook
              </span>
            </label>
          </section>

          <p className="setorpag__permissoes">
            As permissões e as notificações deste setor ficam em <strong>Gerenciar permissões</strong>, com todos os setores
            lado a lado: lá dá para dar uma permissão a vários setores de uma vez, a um cargo ou a uma pessoa.
          </p>
        </div>

        {/* ---------------- os botoes flutuantes: excluir, voltar e salvar ---------------- */}
        <div className="setorpag__flutuante">
          {(erro || recado || confirmando) && (
            <div className="setorpag__balao vidro" role={erro || confirmando ? 'alert' : 'status'}>
              {erro && <p className="cargos__erro">{erro}</p>}
              {recado && <p className="setorpag__recado">{recado}</p>}
              {confirmando && <p className="formrot__aviso">O setor sai da lista. Não dá para desfazer.</p>}
            </div>
          )}
          <div className="setorpag__botoes vidro" role="toolbar" aria-label="Ações do setor">
            {confirmando ? (
              <>
                <button type="button" className="formrot__apagar is-confirmando" onClick={apagar} disabled={salvando}>
                  <Trash2 size={15} aria-hidden="true" />
                  Confirmar exclusão
                </button>
                <button type="button" className="formobra__cancelar" onClick={() => setConfirmando(false)}>
                  Não excluir
                </button>
              </>
            ) : (
              <button
                type="button"
                className="formrot__apagar"
                onClick={() => setConfirmando(true)}
                disabled={salvando || cargo.fixo || emUso > 0}
                title={
                  cargo.fixo
                    ? 'Setor usado pelas etapas da obra'
                    : emUso > 0
                      ? `${emUso} pessoa${emUso === 1 ? '' : 's'} neste setor: mude o setor delas antes`
                      : undefined
                }
              >
                <Trash2 size={15} aria-hidden="true" />
                Excluir setor
              </button>
            )}
            <button type="button" className="formobra__cancelar" onClick={voltar}>
              <ArrowLeft size={15} aria-hidden="true" />
              Voltar
            </button>
            <Button type="submit" loading={salvando} disabled={!mudou} title={mudou ? undefined : 'Nada mudou: não há o que salvar'}>
              {!salvando && <Check size={16} strokeWidth={2.4} aria-hidden="true" />}
              Salvar
            </Button>
          </div>
        </div>
      </form>

      <Confirma
        aberto={conferindo}
        tom="acao"
        largura={560}
        titulo={`Salvar ${cargo.nome}?`}
        mensagem={`As mudanças abaixo passam a valer para ${emUso === 1 ? 'a 1 pessoa' : `as ${emUso} pessoas`} deste setor.`}
        detalhes={
          <div className="setorconf">
            <dl className="setorconf__dados">
              {dadosMudados.map(([rotulo, valor]) => (
                <Fragment key={rotulo}>
                  <dt>{rotulo}</dt>
                  <dd>{valor}</dd>
                </Fragment>
              ))}
            </dl>
          </div>
        }
        rotuloConfirmar="Salvar"
        aoConfirmar={gravar}
        aoFechar={() => setConferindo(false)}
      />
    </AppShell>
  )
}

function BotaoVoltar({ aoClicar }) {
  return (
    <button type="button" className="setorpag__voltar" onClick={aoClicar}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 12H5M11 18l-6-6 6-6" />
      </svg>
      Voltar
    </button>
  )
}
