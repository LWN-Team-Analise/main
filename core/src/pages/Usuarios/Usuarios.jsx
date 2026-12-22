import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import AppShell from '@/components/AppShell/AppShell'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import { useTheme } from '@/context/ThemeContext'
import { corAdaptada, textoSobre } from '@/utils/cor'
import Avatar from '@/components/Avatar/Avatar'
import Confirma from '@/components/Confirma/Confirma'
import { useDados } from '@/context/DadosContext'
import { useAuth } from '@/context/AuthContext'
import Estrelas from '@/components/Estrelas/Estrelas'
import { usePresencaDaEquipe } from '@/hooks/usePresenca'
import useSenhaPadrao from '@/hooks/useSenhaPadrao'
import { trazerFotosDoOutlook } from '@/services/equipeService'

import { formatarTelefone } from '@/utils/formato'
import ModalCargos from './ModalCargos'
import ModalTitulos from './ModalTitulos'
import ModalColaborador from './ModalColaborador'
import ModalInconformidade from './ModalInconformidade'
import ModalHistorico from './ModalHistorico'
import './Usuarios.css'

const Icone = {
  /* Setor: o organograma — um bloco em cima e os grupos pendurados
     nele. Diz "grupo da equipe", que e o que o setor e; a etiqueta que
     ficava aqui dizia "marcador", e marcador virou o cargo. */
  setor: () => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="5" rx="1.2" />
      <rect x="3" y="16" width="6" height="5" rx="1.2" />
      <rect x="15" y="16" width="6" height="5" rx="1.2" />
      <path d="M12 8v4M6 16v-2.5a1.5 1.5 0 0 1 1.5-1.5h9a1.5 1.5 0 0 1 1.5 1.5V16" />
    </svg>
  ),
  /* Cargo: o cracha — o titulo que a pessoa usa dentro do setor */
  cargo: () => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="6.5" width="18" height="13" rx="2" />
      <path d="M9 3.5h6v3H9z" />
      <circle cx="9.5" cy="12" r="1.9" />
      <path d="M6.4 16.6a3.4 3.4 0 0 1 6.2 0M15 11h3.5M15 14.5h2.5" />
    </svg>
  ),
  mais: () => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  lapis: () => (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z" />
    </svg>
  ),
  /* o relogio com a seta de voltar: o historico da pessoa */
  historico: () => (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4v4h4M12 7.5V12l3 2" />
    </svg>
  ),
  lixo: () => (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 7h15M9.5 7V5.4A1.4 1.4 0 0 1 10.9 4h2.2a1.4 1.4 0 0 1 1.4 1.4V7M6.5 7l.9 12.1A1.5 1.5 0 0 0 8.9 20.5h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7" />
    </svg>
  ),
  /* a setinha do card: gira quando ele abre */
  seta: () => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  ),
  /* a foto de perfil: o retrato no quadro */
  foto: () => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <circle cx="12" cy="10" r="3" />
      <path d="M6.8 18.5a5.6 5.6 0 0 1 10.4 0" />
    </svg>
  ),
  lupa: () => (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  ),
}

/* a bolinha no canto da foto (hooks/usePresenca.js) */
const PRESENCA = {
  ativo: 'Online agora',
  segundo_plano: 'Em segundo plano',
  offline: 'Offline',
}

/** Tira acento e caixa: "Écio" acha por "ecio". */
const semAcento = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/**
 * A equipe por SETOR, com a nota de cada um — que e a media das obras
 * avaliadas em que a pessoa participou (tela de Avaliacoes).
 *
 * Cada card mostra os dois: o SETOR (a etiqueta colorida, de onde saem
 * as permissoes) e, abaixo dele, o CARGO da pessoa dentro do setor
 * ("Analista de Qualidade") quando ela tem um cadastrado.
 *
 * FECHADO o card e so isso: foto, nome, setor e cargo — a equipe inteira
 * cabe numa olhada. O clique ABRE o proprio card, ali mesmo, com o
 * e-mail, o telefone, a avaliacao e as obras em andamento. Cada card abre
 * e fecha sozinho: abrir um nao fecha o outro, e a fila nao pula.
 */
export default function Usuarios() {
  const { isDark } = useTheme()
  const {
    equipe,
    cargos,
    cargoPorChave,
    mediaDoUsuario,
    obrasDaPessoa,
    adicionarPessoa,
    atualizarPessoa,
    removerPessoa,
    pode,
    recarregar,
  } = useDados()
  const { user } = useAuth()
  const presenca = usePresencaDaEquipe()

  /* a aba abre com `ver_usuarios`: quem so ve a equipe nao ganha os
     botoes de cadastrar, editar e excluir (nem os de setor e cargo) */
  const podeUsuarios = pode('editar_usuario')
  /* o botao Historico do card aberto (atualizacao 86) */
  const podeHistorico = pode('ver_historico_usuarios')
  const podeCargos = pode('editar_cargo')
  /* atribuir cargo tem permissao propria: sem ela ninguem escolhe o
     cargo de ninguem — nem o proprio, em Configuracoes */
  const podeTitulos = pode('editar_cargo_titulo')
  /* o "!" no card de quem ainda nao trocou a senha padrao */
  const podeSenhaPadrao = pode('ver_senha_padrao')
  const comSenhaPadrao = useSenhaPadrao(podeSenhaPadrao)
  const [inconforme, setInconforme] = useState(null)

  const [modalCargos, setModalCargos] = useState(false)
  const [modalTitulos, setModalTitulos] = useState(false)
  const [modalColab, setModalColab] = useState(false)
  const [editando, setEditando] = useState(null)
  const [apagando, setApagando] = useState(null)
  /* a pessoa cujo historico esta aberto ({ id, nome }) */
  const [historicoDe, setHistoricoDe] = useState(null)
  const [recado, setRecado] = useState('')
  /* o Fotos do Outlook: 'confirmar' (a pergunta aberta) ou 'buscando' */
  const [fotosOutlook, setFotosOutlook] = useState(null)
  /* os cards abertos (ids) */
  const [abertos, setAbertos] = useState(() => new Set())
  const alternarAberto = (id) =>
    setAbertos((atual) => {
      const novo = new Set(atual)
      if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })

  /* dois filtros que se somam: o nome digitado e os setores marcados.
     O nome pode chegar pronto da busca do topo — ver Clientes.jsx. */
  const { state } = useLocation()
  const [busca, setBusca] = useState(state?.busca ?? '')

  useEffect(() => {
    if (state?.busca) setBusca(state.busca)
    /* quem volta da tela de um setor cai de novo na lista de setores */
    if (state?.abrir === 'setores' && podeCargos) setModalCargos(true)
    if (state?.abrir === 'cargos' && podeTitulos) setModalTitulos(true)
  }, [state, podeCargos, podeTitulos])
  const [filtros, setFiltros] = useState([])

  const alternarCargo = (chave) =>
    setFiltros((atual) =>
      atual.includes(chave) ? atual.filter((c) => c !== chave) : [...atual, chave],
    )

  const lista = useMemo(() => {
    const alvo = semAcento(busca.trim())
    const filtrada = equipe.filter((p) => {
      // sem setor marcado, passam todos; com varios, basta bater um
      if (filtros.length > 0 && !filtros.includes(p.cargo)) return false
      if (!alvo) return true
      // procura tambem no e-mail: e por ele que se acha quem tem nome repetido
      return semAcento(`${p.nome} ${p.email ?? ''}`).includes(alvo)
    })
    return [...filtrada].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [equipe, filtros, busca])

  const abrirNovo = () => {
    setEditando(null)
    setModalColab(true)
  }

  const abrirEdicao = (pessoa) => {
    setEditando(pessoa)
    setModalColab(true)
  }

  const salvar = async (campos) => {
    if (editando) {
      await atualizarPessoa(editando.id, campos)
      setRecado(`Cadastro de ${campos.nome} atualizado.`)
      return
    }
    const resultado = await adicionarPessoa(campos)
    /* cadastro so pelo e-mail: o nome ainda e o provisorio, entao o
       recado fala do e-mail, que e por onde a pessoa vai entrar */
    const quem = campos.nome || campos.email
    const entra = campos.email ? `Ela entra com o e-mail ${campos.email}` : 'Ela entra com o CPF'
    setRecado(
      `${quem} foi cadastrado. ${entra} e a senha ${resultado.senhaPadrao} — o sistema pede a troca ao entrar${
        campos.nome && campos.cpf ? '' : ', e ela completa nome, nascimento e CPF na conta dela'
      }. ${
        resultado.senhaNoTeams?.enviada
          ? 'A senha já foi enviada para ela no Teams.'
          : `A senha não foi enviada no Teams (${resultado.senhaNoTeams?.motivo ?? 'não chegou no Teams'}): passe para ela.`
      }`,
    )
  }

  /* a foto de cada um passa a ser a do Outlook (server/fotosOutlook.js);
     depois a equipe recarrega, e as fotos novas aparecem pela versao delas */
  const trazerFotos = async () => {
    setFotosOutlook('buscando')
    try {
      const r = await trazerFotosDoOutlook()
      await recarregar()
      const partes = [
        r.atualizadas === 0
          ? 'Nenhuma foto mudou: o site já tinha as fotos do Outlook'
          : `${r.atualizadas === 1 ? '1 foto atualizada' : `${r.atualizadas} fotos atualizadas`} com a do Outlook`,
        r.semFoto > 0 && `${r.semFoto === 1 ? '1 pessoa não tem' : `${r.semFoto} pessoas não têm`} foto no Outlook e ficou com a de antes`,
        r.falharam > 0 && `${r.falharam === 1 ? '1 não respondeu' : `${r.falharam} não responderam`} (tente de novo)`,
        r.faltaram > 0 && `faltaram ${r.faltaram}: clique de novo para terminar`,
      ].filter(Boolean)
      setRecado(`${partes.join('; ')}.`)
    } catch (e) {
      setRecado(e.message)
    } finally {
      setFotosOutlook(null)
    }
  }

  useAcoesDoMais([podeUsuarios && { id: 'colaborador', rotulo: 'Adicionar colaborador', aoClicar: abrirNovo }])

  return (
    <AppShell>
      <section className="usuarios">
        <header className="usuarios__topo">
          <h1 className="tela__titulo">Usuários</h1>

          {/* quantos estao cadastrados — so os ativos: remover alguem
              desliga o cadastro, e quem foi desligado sai da equipe.
              Com filtro ligado, diz tambem quantos sobraram. */}
          <p className="usuarios__total" aria-live="polite">
            {lista.length !== equipe.length && (
              <>
                <strong>{lista.length}</strong> de{' '}
              </>
            )}
            <strong>{equipe.length}</strong>{' '}
            {equipe.length === 1 ? 'usuário cadastrado' : 'usuários cadastrados'}
          </p>

          <div className="usuarios__acoes">
            {/* o organograma (atualizacao 59): a equipe vista pelos setores */}
            <Link to="/app/organograma" className="acao acao--fraca">
              Organograma
            </Link>
            {podeCargos && (
              <button
                type="button"
                className="acao acao--fraca"
                onClick={() => setModalCargos(true)}
              >
                <Icone.setor />
                Setor
              </button>
            )}
            {/* Cargos anda ao lado de Setor porque as duas listas se
                leem juntas: o setor diz de que grupo a pessoa e, o
                cargo diz o que ela e dentro dele. Quem nao pode
                atribuir cargo tambem nao vê este botão. */}
            {podeTitulos && (
              <button
                type="button"
                className="acao acao--fraca"
                onClick={() => setModalTitulos(true)}
              >
                <Icone.cargo />
                Cargos
              </button>
            )}
            {/* a foto do Outlook de cada pessoa, para quem entra com CPF e senha e
                nunca trouxe a dela */}
            {podeUsuarios && (
              <button
                type="button"
                className="acao acao--fraca"
                onClick={() => setFotosOutlook('confirmar')}
                disabled={fotosOutlook === 'buscando'}
              >
                <Icone.foto />
                {fotosOutlook === 'buscando' ? 'Buscando fotos...' : 'Fotos do Outlook'}
              </button>
            )}
            {podeUsuarios && (
              <button type="button" className="acao acao--padrao" onClick={abrirNovo}>
                <Icone.mais />
                Adicionar colaborador
              </button>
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

        {/* ---- filtros: nome a esquerda, cargos a direita ---- */}
        <div className="usuarios__filtro">
          <label className="procura">
            <Icone.lupa />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome..."
              aria-label="Buscar colaborador pelo nome"
            />
          </label>

          <div className="usuarios__cargos">
            <button
              type="button"
              className={`chip ${filtros.length === 0 ? 'is-atual' : ''}`.trim()}
              onClick={() => setFiltros([])}
            >
              Todos
            </button>
            {/* da para marcar mais de um setor: os filtros se somam */}
            {cargos.map((c) => {
              const ativo = filtros.includes(c.chave)
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`chip ${ativo ? 'is-atual' : ''}`.trim()}
                  /* mesmo ajuste da tela de Clientes: cor adaptada ao
                     tema e texto escolhido por contraste */
                  style={
                    ativo
                      ? { '--tom': corAdaptada(c.cor, isDark), '--tom-fg': textoSobre(c.cor, isDark) }
                      : undefined
                  }
                  aria-pressed={ativo}
                  onClick={() => alternarCargo(c.chave)}
                >
                  {c.nome}
                </button>
              )
            })}
          </div>

          {(filtros.length > 0 || busca.trim()) && (
            <button
              type="button"
              className="ferramenta ferramenta--fraca"
              onClick={() => {
                setFiltros([])
                setBusca('')
              }}
            >
              Limpar
            </button>
          )}
        </div>

        {lista.length === 0 ? (
          <p className="usuarios__vazio">
            {busca.trim()
              ? 'Ninguém encontrado com esse nome.'
              : 'Nenhum usuário nesse setor.'}
          </p>
        ) : (
          <ul className="usuarios__grade">
            {lista.map((pessoa) => {
              const cargo = cargoPorChave(pessoa.cargo)
              const { media, obrasAvaliadas } = mediaDoUsuario(pessoa.id)
              const emAndamento = obrasDaPessoa(pessoa.id).length
              const aberto = abertos.has(pessoa.id)
              const detalhe = `pessoa-${pessoa.id}-detalhe`
              /* quem esta olhando esta tela esta, por definicao, com o
                 site aberto e na frente — sem esperar o proprio aviso */
              const estado = pessoa.souEu ? 'ativo' : presenca[pessoa.id] ?? 'offline'
              const senhaPendente = podeSenhaPadrao && comSenhaPadrao.has(pessoa.id)

              return (
                <li
                  key={pessoa.id}
                  className={`pessoa ${pessoa.souEu ? 'is-eu' : ''} ${aberto ? 'is-aberto' : ''} ${
                    senhaPendente ? 'is-inconforme' : ''
                  }`.trim()}
                  style={{ '--cargo-cor': cargo?.cor ?? '#6b7280' }}
                >
                  {/* O topo tem altura FIXA: todos os cards fechados ficam do
                      mesmo tamanho, com nome grande, cargo ou "cadastro
                      incompleto". O que nao cabe corta com reticencias (o
                      texto inteiro aparece ao parar o mouse). */}
                  <header className="pessoa__topo">
                    <span className="pessoa__foto">
                      <Avatar nome={pessoa.nome} foto={pessoa.foto} tamanho={46} titulo={pessoa.nome} />
                      <span
                        className={`pessoa__presenca pessoa__presenca--${estado}`}
                        title={PRESENCA[estado]}
                      >
                        <span className="sr-only">{PRESENCA[estado]}</span>
                      </span>
                    </span>
                    <span className="pessoa__quem">
                      <span className="pessoa__nome">
                        <span className="pessoa__nometexto" title={pessoa.nome}>
                          {pessoa.nome}
                        </span>
                        {pessoa.souEu && <span className="pessoa__eu">você</span>}
                      </span>
                      {/* O SETOR na etiqueta colorida — o acesso total dele
                          não aparece em lugar nenhum da tela, de propósito —
                          e, abaixo, o CARGO da pessoa dentro do setor. Sem
                          cargo cadastrado, a linha simplesmente não existe:
                          é campo opcional. */}
                      <span className="pessoa__cargo">
                        {cargo?.nome ?? pessoa.cargoNome ?? 'Sem setor'}
                      </span>
                      {/* cadastrado so pelo e-mail: o nome ainda e o
                          provisorio e faltam nascimento e CPF. Some
                          sozinho quando a pessoa completa em Configuracoes. */}
                      {(pessoa.cargoTitulo || (podeUsuarios && pessoa.cadastroPendente)) && (
                        <span className="pessoa__extra">
                          {pessoa.cargoTitulo && (
                            <span className="pessoa__titulo" title={pessoa.cargoTitulo}>
                              {pessoa.cargoTitulo}
                            </span>
                          )}
                          {podeUsuarios && pessoa.cadastroPendente && (
                            <span className="pessoa__pendente" title="A pessoa ainda não preencheu nome, nascimento e CPF">
                              Cadastro incompleto
                            </span>
                          )}
                        </span>
                      )}
                    </span>

                    {senhaPendente && (
                      <button
                        type="button"
                        className="pessoa__sinal"
                        aria-haspopup="dialog"
                        aria-label={`Ver a inconformidade de ${pessoa.nome}`}
                        title="Inconformidade: senha padrão não alterada"
                        onClick={() => setInconforme(pessoa)}
                      >
                        !
                      </button>
                    )}

                    {/* o "v" no canto de cima, a direita: e ele que abre o
                        card — contato, nota e, para quem pode, editar e
                        excluir */}
                    <button
                      type="button"
                      className="pessoa__abrir"
                      aria-expanded={aberto}
                      aria-controls={detalhe}
                      aria-label={`${aberto ? 'Fechar' : 'Abrir'} ${pessoa.nome}`}
                      title={aberto ? 'Fechar' : 'Abrir'}
                      onClick={() => alternarAberto(pessoa.id)}
                    >
                      <Icone.seta />
                    </button>
                  </header>

                  {/* o que o card guarda: abre e fecha deslizando. Fechado,
                      nada aqui dentro recebe foco nem clique (inert) */}
                  <div className="pessoa__detalhe" id={detalhe} aria-hidden={!aberto} inert={!aberto}>
                    <div className="pessoa__dentro">
                      {pessoa.email || pessoa.telefone ? (
                        <dl className="pessoa__contato">
                          {pessoa.email && (
                            <div>
                              <dt>E-mail</dt>
                              <dd>{pessoa.email}</dd>
                            </div>
                          )}
                          {pessoa.telefone && (
                            <div>
                              <dt>Telefone</dt>
                              <dd>{formatarTelefone(pessoa.telefone)}</dd>
                            </div>
                          )}
                        </dl>
                      ) : (
                        <p className="pessoa__semcontato">Sem e-mail ou telefone cadastrado.</p>
                      )}

                      <footer className="pessoa__base">
                        <span className="pessoa__nota">
                          {media === null ? (
                            <span className="pessoa__semnota">Sem avaliação</span>
                          ) : (
                            <>
                              <Estrelas nota={media} tamanho={13} />
                              <strong>{media.toFixed(1)}</strong>
                              <em>
                                {obrasAvaliadas} obra{obrasAvaliadas === 1 ? '' : 's'}
                              </em>
                            </>
                          )}
                        </span>
                        <span className="pessoa__andamento">{emAndamento} em andamento</span>
                      </footer>

                      {/* so aparecem com o card aberto pelo "v". Sem a
                          permissao, cada um so mexe no proprio cadastro —
                          e isso e em Configuracoes. */}
                      {(podeUsuarios || podeHistorico) && (
                        <div className="pessoa__botoes">
                          {podeHistorico && (
                            <button
                              type="button"
                              className="pessoa__botao"
                              onClick={() => setHistoricoDe({ id: pessoa.id, nome: pessoa.nome })}
                            >
                              <Icone.historico />
                              Histórico
                            </button>
                          )}
                          {podeUsuarios && (
                            <>
                              <button type="button" className="pessoa__botao" onClick={() => abrirEdicao(pessoa)}>
                                <Icone.lapis />
                                Editar
                              </button>
                              <button
                                type="button"
                                className="pessoa__botao pessoa__botao--perigo"
                                onClick={() => setApagando(pessoa)}
                              >
                                <Icone.lixo />
                                Excluir
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <ModalCargos aberto={modalCargos} aoFechar={() => setModalCargos(false)} />
      <ModalHistorico pessoa={historicoDe} aoFechar={() => setHistoricoDe(null)} />

      <ModalTitulos aberto={modalTitulos} aoFechar={() => setModalTitulos(false)} />

      <ModalInconformidade pessoa={inconforme} aoFechar={() => setInconforme(null)} />

      <ModalColaborador
        aberto={modalColab}
        colaborador={editando}
        usuarioLogado={user}
        aoFechar={() => setModalColab(false)}
        aoSalvar={salvar}
      />

      <Confirma
        aberto={Boolean(apagando)}
        titulo={`Excluir ${apagando?.nome ?? 'colaborador'}?`}
        mensagem="A pessoa é excluída de vez: o acesso, os dados pessoais (e-mail, CPF, telefone, foto), os cronogramas e os turnos de amanhã em diante somem, e não dá para desfazer. Fica só o histórico com o nome dela: os checks, as mensagens, as despesas e os turnos que já passaram."
        aviso={
          apagando?.souEu
            ? 'Este é o seu próprio usuário — você perde o acesso ao sistema.'
            : undefined
        }
        rotuloConfirmar="Excluir colaborador"
        aoConfirmar={() => removerPessoa(apagando.id)}
        aoFechar={() => setApagando(null)}
      />

      <Confirma
        aberto={fotosOutlook === 'confirmar'}
        tom="acao"
        titulo="Trazer as fotos do Outlook?"
        mensagem="A foto de perfil de cada pessoa passa a ser a da conta Microsoft (Outlook) dela, no lugar da que está no site. Quem não tem foto no Outlook continua com a de agora."
        rotuloConfirmar="Trazer as fotos"
        aoConfirmar={trazerFotos}
        aoFechar={() => setFotosOutlook((atual) => (atual === 'confirmar' ? null : atual))}
      />
    </AppShell>
  )
}
