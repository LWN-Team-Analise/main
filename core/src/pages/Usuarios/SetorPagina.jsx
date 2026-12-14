import { ArrowLeft, Check, Trash2 } from 'lucide-react'
import { Fragment, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import AppShell from '@/components/AppShell/AppShell'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import EscolhaCor from '@/components/EscolhaCor/EscolhaCor'
import Seletor from '@/components/Seletor/Seletor'
import { useAuth } from '@/context/AuthContext'
import { useDados } from '@/context/DadosContext'
import {
  ALTERACAO,
  CANAIS_AVISO,
  CHAVES,
  CHAVES_AVISO,
  CHAVES_PRINCIPAIS,
  VISUALIZACAO,
  canalValendo,
  dependentes,
  limparGuardadas,
  normalizar,
  normalizarCanal,
  ondeNoQuadro,
  painelPorChave,
  rotuloCurto,
  separar,
  travada,
} from '@/domain/permissoes'
import * as equipeApi from '@/services/equipeService'
import QuadroPermissoes from './QuadroPermissoes'
import { CORES_SETOR } from './ModalCargos'
import './ModalCargos.css'
import './SetorPagina.css'

/**
 * Um SETOR, numa tela propria (/app/usuarios/setores/:id): nome, sigla,
 * cor e, principalmente, as PERMISSOES.
 *
 * Antes era um pop-up por cima da lista de setores, e a arvore de
 * permissoes (visualizacao x alteracao) nao cabia: rolava dentro do
 * pop-up, que rolava dentro da tela. Aqui ela tem a largura toda, com as
 * caixas lado a lado, quebrando a linha no fim. Criar,
 * renomear e excluir continuam rapidos na lista (botao Setor, em
 * Usuarios); o clique num setor da lista abre esta tela.
 *
 * Setor e o grupo da equipe (Comercial, Excelencia, GQ) — e nao o cargo
 * de cada pessoa, que e texto livre no cadastro dela. No banco ele
 * continua sendo a tabela `cargo`.
 *
 * O que o setor PODE fazer mora em duas listas amarradas:
 *
 *   Visualizacao — que abas ele enxerga no menu;
 *   Alteracao    — o que ele mexe dentro delas.
 *
 * Desmarcar "Obras" tira so a aba: o que estava marcado dentro dela
 * fica GUARDADO — travado, sem valer — e volta a valer do jeito que
 * estava quando "Obras" for marcada de novo (atualizacao 45). Antes
 * caia tudo junto, e reabrir a aba era marcar uma por uma outra vez.
 * "Acesso total" (diretoria) passa por cima de tudo.
 *
 * Por isso o formulario guarda as `marcadas` (as que valem MAIS as
 * guardadas) numa lista so; `separar` divide na hora de gravar.
 *
 * Duas abas (04/12): PERMISSOES (abrir a tela e mexer nela) e
 * NOTIFICACOES (os avisos no Teams, `aviso: true`). As duas mostram as
 * areas do menu em cartoes, um ao lado do outro. Os "Checks por cargo" e
 * a "Exceção por pessoa" sairam da tela: o que ja estava gravado no
 * setor continua como esta (a tela so nao manda mais esse campo).
 *
 * VARIOS SETORES DE UMA VEZ (14/12): o botao "Permissões em vários
 * setores", no alto, abre a tabela de todos (PermissoesSetores.jsx). E,
 * na conferencia do Salvar, "Fazer o
 * mesmo em outros setores" leva as mesmas caixas marcadas e desmarcadas
 * aos setores escolhidos, sem abrir um por um. Cada setor so recebe o
 * que mexeu aqui (o resto da lista dele fica como esta); a permissao de
 * dentro de uma aba leva a aba junto, senao nao valeria la. O seu
 * proprio setor so entra para quem tem acesso total (a API confere igual,
 * setor por setor).
 *
 * OS CANAIS (atualizacao 73): na aba Notificações, a escolha "Teams ·
 * E-mail · WhatsApp" troca a lista que as caixas mostram. Cada canal tem a
 * sua: o setor pode receber a obra nova no Teams e por e-mail e o reembolso
 * so pelo WhatsApp. O Teams continua sendo a chave em `permissoes`; o
 * e-mail e o WhatsApp vao em `avisosEmail` e `avisosWhatsapp`. Sem as
 * colunas no banco (null), so o Teams aparece.
 */

/* as abas da parte de baixo: o que o setor pode e o que ele recebe */
const ABAS = [
  { id: 'principais', rotulo: 'Permissões', chaves: CHAVES_PRINCIPAIS },
  { id: 'avisos', rotulo: 'Notificações', chaves: CHAVES_AVISO },
]

/* os canais fora do Teams: cada um com a sua lista no setor */
const CANAIS_EXTRAS = CANAIS_AVISO.filter((c) => c.campo)

/* o que a aba diz do e-mail e do WhatsApp (o Teams fica sem frase) */
const LEGENDA_DO_CANAL = {
  email:
    'Quem estiver neste setor recebe por e-mail, no endereço do cadastro (ou o do Outlook). Esta lista é só do e-mail: o que está marcado no Teams ou no WhatsApp não muda. Cada notificação precisa da tela dela marcada na aba Permissões.',
  whatsapp:
    'Quem estiver neste setor recebe no WhatsApp, no telefone do cadastro. Esta lista é só do WhatsApp. Só sai depois que o WhatsApp da LWN estiver ligado no sistema; quem não tem celular no cadastro não recebe.',
}

/** As marcadas de um setor: as que valem e as guardadas, juntas. */
function marcadasDo(cargo) {
  const permissoes = normalizar(cargo?.permissoes ?? [])
  return [...permissoes, ...limparGuardadas(cargo?.permissoesGuardadas ?? [], permissoes)]
}
export default function SetorPagina() {
  const { id } = useParams()
  const navegar = useNavigate()
  const { cargos, equipe, carregando, atualizarCargo, removerCargo, recarregar } = useDados()
  const { user } = useAuth()

  const cargo = cargos.find((c) => String(c.id) === String(id)) ?? null

  const [form, setForm] = useState(null)
  const [erro, setErro] = useState('')
  const [recado, setRecado] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  /* setor define o que um grupo inteiro pode fazer: confere antes de gravar */
  const [conferindo, setConferindo] = useState(false)
  /* de qual setor a lista foi copiada — so para o seletor mostrar */
  const [copiado, setCopiado] = useState('')
  /* a aba de baixo: 'principais' (permissoes) ou 'avisos' (notificacoes) */
  const [abaId, setAbaId] = useState('principais')
  /* os outros setores (ids) que recebem as mesmas mudancas ao salvar */
  const [outros, setOutros] = useState([])
  /* o canal aberto na aba Notificações: 'teams', 'email' ou 'whatsapp' */
  const [canalId, setCanalId] = useState('teams')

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
      curto: cargo.curto,
      acessoTotal: Boolean(cargo.acessoTotal),
      painelTv: Boolean(cargo.painelTv),
      marcadas: marcadasDo(cargo),
      /* "Meu painel" (atualizacao 53): o painel do setor e se ele e so dele */
      painel: cargo.painel ?? null,
      painelExclusivo: Boolean(cargo.painelExclusivo),
      /* as notificacoes por e-mail e pelo WhatsApp (atualizacao 73) */
      ...Object.fromEntries(CANAIS_EXTRAS.map((c) => [c.campo, normalizarCanal(cargo[c.campo] ?? [])])),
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

  /* As duas travas que a API aplica, espelhadas aqui para a tela nao
     oferecer o que vai ser recusado:
       - acesso total so e dado (ou tirado) por quem tem acesso total;
       - as permissoes do PROPRIO setor so mudam por quem tem acesso
         total — senao "editar setor" viraria "me dar qualquer permissao". */
  const souTotal = Boolean(user?.acessoTotal)
  const ehOMeu = user?.cargoId && String(user.cargoId) === String(cargo.id)
  const listaTravada = ehOMeu && !souTotal

  const mudar = (campo) => (valor) => {
    setForm((atual) => ({ ...atual, [campo]: valor }))
    setErro('')
    setRecado('')
  }

  /* o banco ja guarda as alteracoes da aba desmarcada (atualizacao 45)?
     Sem a coluna (null), desmarcar a aba volta a derrubar tudo junto —
     senao a tela mostraria guardadas que o banco jogaria fora */
  const guarda = cargo.permissoesGuardadas !== null && cargo.permissoesGuardadas !== undefined

  /* o que vale e o que fica guardado, como vai para o banco */
  const { permissoes: valem, guardadas: guardadasAgora } = separar(form.marcadas)

  /* o painel como vai para o banco: o que pede uma aba cai sem ela */
  const defPainel = painelPorChave(form.painel)
  const painelFinal =
    defPainel && (!defPainel.exige || form.acessoTotal || valem.includes(defPainel.exige)) ? form.painel : null

  /* desmarcar uma visualizacao tira SO ela: as alteracoes de dentro
     ficam marcadas (guardadas) e voltam a valer junto com a aba */
  const alternar = (chave) => {
    setForm((atual) => {
      const tem = atual.marcadas.includes(chave)
      let lista = tem ? atual.marcadas.filter((c) => c !== chave) : [...atual.marcadas, chave]
      if (tem && !guarda) {
        const caem = dependentes(chave)
        lista = lista.filter((c) => !caem.includes(c))
      }
      return { ...atual, marcadas: CHAVES.filter((c) => lista.includes(c)) }
    })
    setErro('')
    setRecado('')
  }

  /* OS CANAIS das notificacoes que o banco ja tem (atualizacao 73): o
     Teams sempre; o e-mail e o WhatsApp so com a coluna */
  const canais = CANAIS_AVISO.filter((c) => !c.campo || Array.isArray(cargo[c.campo]))
  const extras = canais.filter((c) => c.campo)
  const canal = canais.find((c) => c.id === canalId) ?? canais[0]
  /* a lista de um canal como esta na tela (a do Teams sao as marcadas) */
  const listaDo = (c) => (c.campo ? form[c.campo] ?? [] : form.marcadas.filter((k) => CHAVES_AVISO.includes(k)))
  /* as notificacoes que valem em pelo menos um canal (a tela delas marcada) */
  const avisosValendo = new Set([
    ...valem.filter((c) => CHAVES_AVISO.includes(c)),
    ...extras.flatMap((c) => canalValendo(form[c.campo], valem)),
  ])

  /* a caixa de uma notificacao no canal aberto: no Teams e a de sempre */
  const alternarNoCanal = (chave) => {
    if (!canal.campo) return alternar(chave)
    setForm((atual) => {
      const lista = atual[canal.campo] ?? []
      return {
        ...atual,
        [canal.campo]: normalizarCanal(lista.includes(chave) ? lista.filter((c) => c !== chave) : [...lista, chave]),
      }
    })
    setErro('')
    setRecado('')
  }

  /* "Marcar todas" e "Desmarcar todas" valem so para a aba aberta (e, nas
     notificacoes, so para o canal aberto) */
  const aba = ABAS.find((a) => a.id === abaId) ?? ABAS[0]
  const noCanal = aba.id === 'avisos' && canal.campo
  const marcarTodas = () =>
    noCanal
      ? mudar(canal.campo)(normalizarCanal(CHAVES_AVISO))
      : mudar('marcadas')(CHAVES.filter((c) => form.marcadas.includes(c) || aba.chaves.includes(c)))
  const desmarcarTodas = () =>
    noCanal ? mudar(canal.campo)([]) : mudar('marcadas')(form.marcadas.filter((c) => !aba.chaves.includes(c)))

  /* copiar SUBSTITUI a lista (e o acesso total, para quem pode dar) */
  const copiarDe = (idFonte) => {
    setCopiado(idFonte)
    const fonte = cargos.find((c) => String(c.id) === String(idFonte))
    if (!fonte) return
    setForm((atual) => ({
      ...atual,
      acessoTotal: souTotal ? Boolean(fonte.acessoTotal) : atual.acessoTotal,
      /* as guardadas da fonte vem junto: a copia e o setor como ele esta */
      marcadas: guarda ? marcadasDo(fonte) : normalizar(fonte.permissoes ?? []),
      /* e as notificacoes do e-mail e do WhatsApp dela */
      ...Object.fromEntries(extras.map((c) => [c.campo, normalizarCanal(fonte[c.campo] ?? [])])),
    }))
    setErro('')
    setRecado('')
  }

  const fontes = cargos.filter((c) => c.id !== cargo.id)

  /* O QUE MUDOU em relacao ao setor como esta gravado: e so isso que a
     confirmacao mostra, e sem mudanca nenhuma nao ha o que salvar */
  const antesValem = normalizar(cargo.permissoes ?? [])
  const antesGuardadas = guarda ? limparGuardadas(cargo.permissoesGuardadas ?? [], antesValem) : []
  const incluidas = valem.filter((c) => !antesValem.includes(c))
  const retiradas = antesValem.filter((c) => !valem.includes(c))
  /* guardadas que saem de vez (desmarcadas com a aba ainda desmarcada) */
  const naoGuardadas = antesGuardadas.filter((c) => !guardadasAgora.includes(c) && !valem.includes(c))
  const novasGuardadas = guardadasAgora.filter((c) => !antesGuardadas.includes(c) && !retiradas.includes(c))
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
  if (
    cargo.painelDisponivel &&
    (painelFinal !== (cargo.painel ?? null) ||
      (Boolean(painelFinal) && Boolean(form.painelExclusivo) !== Boolean(cargo.painelExclusivo)))
  ) {
    dadosMudados.push([
      'Meu painel',
      painelFinal
        ? `${painelPorChave(painelFinal).rotulo}: ${form.painelExclusivo ? 'só deste setor' : 'pode ser de outros setores'}`
        : 'Nenhum',
    ])
  }
  /* as notificacoes do e-mail e do WhatsApp: o que entra e o que sai em
     cada canal (a lista dele, guardadas inclusive) */
  const mexidoNoCanal = Object.fromEntries(
    extras.map((c) => {
      const antes = normalizarCanal(cargo[c.campo] ?? [])
      const agora = normalizarCanal(form[c.campo] ?? [])
      return [c.id, { ligadas: agora.filter((k) => !antes.includes(k)), desligadas: antes.filter((k) => !agora.includes(k)) }]
    }),
  )
  extras.forEach((c) => {
    const { ligadas: entram, desligadas: saem } = mexidoNoCanal[c.id]
    if (entram.length + saem.length === 0) return
    dadosMudados.push([
      `Notificações por ${c.rotulo}`,
      [entram.length ? `entram ${entram.map(rotuloCurto).join(', ')}` : '', saem.length ? `saem ${saem.map(rotuloCurto).join(', ')}` : '']
        .filter(Boolean)
        .join('; '),
    ])
  })

  const mudou =
    dadosMudados.length + incluidas.length + retiradas.length + naoGuardadas.length + novasGuardadas.length > 0

  /* O QUE FOI MEXIDO nas caixas (as marcadas: as que valem e as
     guardadas; e as listas do e-mail e do WhatsApp): e isso, e so isso,
     que vai igual para os outros setores */
  const antesMarcadas = marcadasDo(cargo)
  const ligadas = form.marcadas.filter((c) => !antesMarcadas.includes(c))
  const desligadas = antesMarcadas.filter((c) => !form.marcadas.includes(c))
  const mexeuNaLista =
    ligadas.length + desligadas.length > 0 ||
    Object.values(mexidoNoCanal).some((m) => m.ligadas.length + m.desligadas.length > 0)

  /* cada outro setor: o que muda nele e se ele pode receber */
  const linhasOutros = mexeuNaLista
    ? fontes.map((setor) => {
        const mud = mudancasNoSetor(setor, ligadas, desligadas, guarda, mexidoNoCanal)
        const meu = user?.cargoId && String(user.cargoId) === String(setor.id)
        const motivo =
          meu && !souTotal
            ? 'Seu setor: só quem tem acesso total muda'
            : !mud.mudou
              ? 'Já está assim'
              : null
        return { setor, mud, livre: !motivo, motivo, escolhido: !motivo && outros.includes(String(setor.id)) }
      })
    : []
  const livres = linhasOutros.filter((l) => l.livre)
  const escolhidos = linhasOutros.filter((l) => l.escolhido)
  const todosEscolhidos = livres.length > 0 && livres.every((l) => l.escolhido)
  const alternarOutro = (idSetor) =>
    setOutros((atual) => (atual.includes(idSetor) ? atual.filter((i) => i !== idSetor) : [...atual, idSetor]))
  const alternarTodos = () => setOutros(todosEscolhidos ? [] : livres.map((l) => String(l.setor.id)))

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
      const { marcadas: _marcadas, painel: _painel, painelExclusivo: _exclusivo, ...resto } = form
      /* as listas dos canais vao so quando o banco ja as tem (atualizacao 73) */
      CANAIS_EXTRAS.forEach((c) => delete resto[c.campo])
      await atualizarCargo(cargo.id, {
        ...resto,
        nome: form.nome.trim(),
        permissoes: valem,
        ...(cargo.painelDisponivel
          ? { painel: painelFinal, painelExclusivo: Boolean(painelFinal) && form.painelExclusivo }
          : {}),
        ...(guarda ? { permissoesGuardadas: guardadasAgora } : {}),
        ...Object.fromEntries(extras.map((c) => [c.campo, normalizarCanal(form[c.campo] ?? [])])),
      })
    } catch (e) {
      setErro(e.message)
      setConferindo(false)
      setSalvando(false)
      return
    }

    /* os outros setores escolhidos, um por um (a API confere cada um);
       a releitura vem uma vez so, no fim */
    const feitos = []
    const falhas = []
    for (const { setor, mud } of escolhidos) {
      try {
        await equipeApi.editarCargo(setor.id, {
          permissoes: mud.permissoes,
          ...(guarda ? { permissoesGuardadas: mud.guardadas } : {}),
          ...Object.fromEntries(Object.values(mud.canais).map((c) => [c.campo, c.lista])),
        })
        feitos.push(setor.nome)
      } catch (e) {
        falhas.push(`${setor.nome} (${e.message})`)
      }
    }
    if (escolhidos.length > 0) await recarregar()

    setConferindo(false)
    setSalvando(false)
    setOutros([])
    if (falhas.length > 0) {
      setErro(
        `${cargo.nome}${feitos.length ? ` e ${juntarNomes(feitos)}` : ''} salvo${feitos.length ? 's' : ''}, mas não deu em ${juntarNomes(falhas)}.`,
      )
    } else if (feitos.length > 0) {
      setRecado(`Salvo em ${cargo.nome} e em ${juntarNomes(feitos)}. As permissões já valem para quem está neles.`)
    } else {
      setRecado('Setor salvo. As permissões já valem para quem está nele.')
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

  const marcadas = valem.filter((c) => CHAVES_PRINCIPAIS.includes(c)).length
  const avisos = avisosValendo.size
  /* no canal aberto: as marcadas cuja tela esta desmarcada (guardadas, nao saem) */
  const guardadasDoCanal = canal.campo
    ? normalizarCanal(form[canal.campo]).filter((c) => !canalValendo([c], valem).length)
    : guardadasAgora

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
              {emUso} pessoa{emUso === 1 ? '' : 's'} neste setor · {marcadas} de {CHAVES_PRINCIPAIS.length} permissões ·{' '}
              {avisos} {avisos === 1 ? 'notificação' : 'notificações'}
              {extras.length === 0 && ' no Teams'}
              {guardadasAgora.length > 0 && ` · ${guardadasAgora.length} guardada${guardadasAgora.length === 1 ? '' : 's'}`}
            </p>
          </div>
          {/* a tabela de todos os setores: dar uma permissao a varios de uma vez */}
          <button
            type="button"
            className="setorpag__varios"
            onClick={() =>
              mudou
                ? setErro('Salve ou desfaça as mudanças deste setor antes de abrir a tabela de todos os setores.')
                : navegar('/app/usuarios/permissoes-setores')
            }
          >
            <IconeTabela />
            Permissões em vários setores
          </button>
        </header>

        {/* Um cartao so: a identificacao numa faixa em cima e as permissoes
            embaixo, na largura toda — sem coluna estreita sobrando vazia. */}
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
                Edita as tarefas de <strong>todos</strong> os setores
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

          {/* ---------------- o que o setor pode e o que ele recebe ---------------- */}
          <section
            className={`perm perm--solta ${listaTravada ? 'is-travada' : ''}`.trim()}
            aria-labelledby="setor-perm"
          >
            <h2 id="setor-perm" className="sr-only">
              Permissões e notificações
            </h2>

            {listaTravada && (
              <p className="perm__nota">
                Este é o seu setor: as permissões dele só podem ser mudadas por quem tem acesso total.
              </p>
            )}

            <div inert={listaTravada ? '' : undefined} className="setorpag__permcorpo">
              {fontes.length > 0 && (
                <div className="perm__copiar">
                  <span className="perm__copiar-rotulo">Copiar permissões e notificações de:</span>
                  <Seletor
                    valor={copiado}
                    aoMudar={copiarDe}
                    vazio="Escolha um setor"
                    largo
                    opcoes={fontes.map((c) => ({
                      valor: String(c.id),
                      rotulo: c.acessoTotal ? `${c.nome} (acesso total)` : c.nome,
                    }))}
                  />
                </div>
              )}

              {/* as duas abas: a principal (as permissoes) e as notificacoes */}
              <div className="setorpag__abasbarra">
                <div className="setorpag__abas" role="tablist" aria-label="Permissões ou notificações">
                  {ABAS.map((a) => {
                    const n = a.id === 'avisos' ? avisosValendo.size : valem.filter((c) => a.chaves.includes(c)).length
                    return (
                      <button
                        key={a.id}
                        type="button"
                        role="tab"
                        id={`setor-aba-${a.id}`}
                        aria-selected={a.id === aba.id}
                        aria-controls="setor-aba-painel"
                        className={`setorpag__aba ${a.id === aba.id ? 'is-atual' : ''}`.trim()}
                        onClick={() => setAbaId(a.id)}
                      >
                        {a.id === 'avisos' ? <IconeSino /> : <IconeChave />}
                        {a.rotulo}
                        <span className={`permq__conta ${n > 0 ? 'tem' : ''}`.trim()}>
                          {n}/{a.chaves.length}
                        </span>
                      </button>
                    )
                  })}
                </div>
                {!listaTravada && (
                  <span className="perm__atalhos">
                    <button type="button" onClick={marcarTodas}>
                      Marcar todas
                    </button>
                    <button type="button" onClick={desmarcarTodas}>
                      Desmarcar todas
                    </button>
                  </span>
                )}
              </div>

              <div
                className="setorpag__abapainel"
                role="tabpanel"
                id="setor-aba-painel"
                aria-labelledby={`setor-aba-${aba.id}`}
              >
                {aba.id === 'principais' ? (
                  <>
                    {form.acessoTotal && (
                      <p className="perm__nota perm__nota--total">
                        Este setor tem <strong>acesso total</strong>: ele passa por qualquer permissão, marcada ou não.
                        A lista abaixo continua valendo se o acesso total for desligado.
                      </p>
                    )}

                    {/* o "Meu painel" (atualizacao 53) nao aparece aqui: e de um setor
                        so (o Almoxarife) e continua gravado como estava */}
                  </>
                ) : (
                  <>
                    {/* o canal: cada um com a sua lista (atualizacao 73) */}
                    {extras.length > 0 && (
                      <div className="setorpag__canais" role="radiogroup" aria-label="Canal da notificação">
                        <span className="setorpag__canaisrotulo">Receber por</span>
                        {canais.map((c) => {
                          const n = c.campo ? canalValendo(form[c.campo], valem).length : valem.filter((k) => CHAVES_AVISO.includes(k)).length
                          return (
                            <button
                              key={c.id}
                              type="button"
                              role="radio"
                              aria-checked={c.id === canal.id}
                              className={`setorpag__canal ${c.id === canal.id ? 'is-atual' : ''}`.trim()}
                              onClick={() => setCanalId(c.id)}
                            >
                              <IconeDoCanal canal={c.id} />
                              {c.rotulo}
                              <span className={`permq__conta ${n > 0 ? 'tem' : ''}`.trim()}>{n}</span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                    {LEGENDA_DO_CANAL[canal.id] && <p className="perm__legenda">{LEGENDA_DO_CANAL[canal.id]}</p>}
                  </>
                )}

                <QuadroPermissoes
                  key={aba.id === 'avisos' ? `avisos-${canal.id}` : aba.id}
                  modo="grade"
                  grupo={aba.id}
                  chip={(chave, rotulo, tipo) => (
                    <ChipPermissao
                      chave={chave}
                      rotulo={rotulo}
                      tipo={tipo === 'area' ? 'aba' : tipo}
                      marcadas={form.marcadas}
                      lista={aba.id === 'avisos' && canal.campo ? form[canal.campo] : undefined}
                      aoAlternar={aba.id === 'avisos' ? alternarNoCanal : alternar}
                    />
                  )}
                  contar={(chaves) =>
                    aba.id === 'avisos' && canal.campo
                      ? canalValendo(form[canal.campo], valem).filter((c) => chaves.includes(c)).length
                      : chaves.filter((c) => valem.includes(c)).length
                  }
                  aviso={(chaves, { tela, area } = {}) => {
                    const presas = chaves.filter((c) => travada(c, form.marcadas))
                    if (presas.length === 0) return null
                    /* as marcadas desta tela que estao guardadas (aba desmarcada) */
                    const guardadasAqui = presas.filter((c) =>
                      (aba.id === 'avisos' ? guardadasDoCanal : guardadasAgora).includes(c),
                    ).length
                    /* a caixa que destrava esta logo ali (a da tela, ou a da area no
                       alto do cartao): a caixa apagada ja diz tudo. A frase so vem
                       quando ela mora em outro lugar — ou quando ha guardadas */
                    const perto = aba.id === 'principais' ? [tela?.chave, area?.chave].filter(Boolean) : []
                    const longe = presas.filter((c) => !perto.includes(PERMISSAO[c]?.dependeDe))
                    if (guardadasAqui === 0 && longe.length === 0) return null
                    const abas = [...new Set((guardadasAqui > 0 ? presas : longe).map((c) => PERMISSAO[c]?.dependeDe).filter(Boolean))]
                    const nomes =
                      aba.id === 'avisos'
                        ? abas.map((a) => `“${PERMISSAO[a]?.rotulo ?? a}”`).join(' e ')
                        : abas.map((a) => ondeMarcar(a, chaves)).join(' e ')
                    const onde = aba.id === 'avisos' ? ' na aba Permissões' : ''
                    return (
                      <p className="perm__trava">
                        {guardadasAqui > 0
                          ? `${nomes} está desmarcada${onde}: ${guardadasAqui === 1 ? 'a marcada fica guardada e volta' : `as ${guardadasAqui} marcadas ficam guardadas e voltam`} a valer quando ela for marcada de novo.`
                          : `Marque ${nomes}${onde} para liberar ${longe.length === 1 ? 'esta' : 'estas'}.`}
                      </p>
                    )
                  }}
                />
              </div>
            </div>
          </section>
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
                disabled={salvando || cargo.fixo}
                title={cargo.fixo ? 'Setor usado pelas etapas da obra' : undefined}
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

      {/* a conferencia mostra SO o que mudou: o que entra, o que sai e os
          dados do setor que foram trocados */}
      <Confirma
        aberto={conferindo}
        tom="acao"
        largura={880}
        titulo={`Salvar ${cargo.nome}?`}
        mensagem={`As mudanças abaixo passam a valer para ${emUso === 1 ? 'a 1 pessoa' : `as ${emUso} pessoas`} deste setor.`}
        detalhes={
          <div className="setorconf">
            {dadosMudados.length > 0 && (
              <dl className="setorconf__dados">
                {dadosMudados.map(([rotulo, valor]) => (
                  <Fragment key={rotulo}>
                    <dt>{rotulo}</dt>
                    <dd>{valor}</dd>
                  </Fragment>
                ))}
              </dl>
            )}

            {(incluidas.length > 0 || retiradas.length > 0) && (
              <div className="setorconf__colunas">
                <section className="setorconf__coluna is-mais">
                  <h4>
                    Incluídas <b>{incluidas.length}</b>
                  </h4>
                  {incluidas.length === 0 ? (
                    <p className="setorconf__nada">Nenhuma</p>
                  ) : (
                    <ul>
                      {incluidas.map((chave) => (
                        <li key={chave}>{rotuloComAba(chave)}</li>
                      ))}
                    </ul>
                  )}
                </section>
                <section className="setorconf__coluna is-menos">
                  <h4>
                    Retiradas <b>{retiradas.length}</b>
                  </h4>
                  {retiradas.length === 0 ? (
                    <p className="setorconf__nada">Nenhuma</p>
                  ) : (
                    <ul>
                      {retiradas.map((chave) => (
                        <li key={chave}>
                          {rotuloComAba(chave)}
                          {guardadasAgora.includes(chave) && <em> (fica guardada: volta com {rotuloDaAba(chave)})</em>}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}

            {novasGuardadas.length > 0 && (
              <p className="setorconf__nota">
                Passam a ficar guardadas, sem valer até a aba voltar: {novasGuardadas.map(rotuloComAba).join(', ')}.
              </p>
            )}
            {naoGuardadas.length > 0 && (
              <p className="setorconf__nota">
                Deixam de ficar guardadas: {naoGuardadas.map(rotuloComAba).join(', ')}.
              </p>
            )}

            {/* as mesmas caixas nos outros setores, sem abrir um por um */}
            {linhasOutros.length > 0 && (
              <section className="setorconf__outros" aria-labelledby="setorconf-outros">
                <header className="setorconf__outroscab">
                  <h4 id="setorconf-outros">
                    Fazer o mesmo em outros setores
                    {escolhidos.length > 0 && <b>{escolhidos.length}</b>}
                  </h4>
                  {livres.length > 1 && (
                    <button type="button" className="setorconf__todos" onClick={alternarTodos}>
                      {todosEscolhidos ? 'Desmarcar todos' : 'Marcar todos'}
                    </button>
                  )}
                </header>
                <div className="setorconf__setores">
                  {linhasOutros.map(({ setor, mud, livre, motivo, escolhido }) => (
                    <label
                      key={setor.id}
                      className={`setorconf__setor ${livre ? '' : 'is-travado'}`.trim()}
                      style={{ '--cargo-cor': setor.cor }}
                      title={
                        motivo ??
                        (setor.acessoTotal
                          ? 'Este setor tem acesso total: a lista vale se o acesso total for desligado.'
                          : undefined)
                      }
                    >
                      <input
                        type="checkbox"
                        checked={escolhido}
                        disabled={!livre}
                        onChange={() => alternarOutro(String(setor.id))}
                      />
                      <span className="setorconf__setorcor" aria-hidden="true" />
                      <span className="setorconf__setornome">{setor.nome}</span>
                      <span className="setorconf__setorinfo">
                        {motivo ? (
                          motivo === 'Já está assim' ? motivo : 'Seu setor'
                        ) : (
                          <>
                            {mud.somam > 0 && <b className="is-mais">+{mud.somam}</b>}
                            {mud.tiram > 0 && <b className="is-menos">−{mud.tiram}</b>}
                          </>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
                {escolhidos.length > 0 && (
                  <ul className="setorconf__resumo">
                    {escolhidos.map(({ setor, mud }) => (
                      <li key={setor.id}>
                        <strong>{setor.nome}</strong>: {fraseDaMudanca(mud)}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        }
        aviso={
          form.acessoTotal && !cargo.acessoTotal
            ? 'Acesso total é permissão de diretoria: quem estiver neste setor passa por todas as travas do sistema.'
            : undefined
        }
        rotuloConfirmar={escolhidos.length > 0 ? `Salvar ${escolhidos.length + 1} setores` : 'Salvar setor'}
        aoConfirmar={gravar}
        aoFechar={() => setConferindo(false)}
      />
    </AppShell>
  )
}

/* cada permissao pela chave, com o rotulo da tela */
const PERMISSAO = Object.fromEntries([...VISUALIZACAO, ...ALTERACAO].map((p) => [p.chave, p]))

/**
 * Uma caixa do quadro (a aba, a aba do Almoxarife ou uma permissao de
 * dentro). Travada quando a aba de que ela depende esta desmarcada; se
 * estava marcada, fica GUARDADA (tracejada) e volta a valer com a aba.
 */
function ChipPermissao({ chave, rotulo, tipo, marcadas, lista, aoAlternar }) {
  const p = PERMISSAO[chave]
  const bloqueada = travada(chave, marcadas)
  /* no e-mail e no WhatsApp a marca vem da lista do canal; a trava continua
     sendo a tela marcada nas Permissoes */
  const marcada = (lista ?? marcadas).includes(chave)
  const guardada = bloqueada && marcada
  const daAba = p?.dependeDe ? PERMISSAO[p.dependeDe]?.rotulo : ''
  return (
    <label
      className={`perm__chip ${tipo ? `perm__chip--${tipo}` : ''} ${bloqueada ? 'is-travada' : ''} ${guardada ? 'is-guardada' : ''}`
        .replace(/\s+/g, ' ')
        .trim()}
      title={
        guardada
          ? `Guardada: não vale enquanto "${daAba}" estiver desmarcada, e volta a valer junto com ela.`
          : bloqueada
            ? `Marque a aba "${daAba}" primeiro.`
            : undefined
      }
    >
      <input type="checkbox" checked={marcada} onChange={() => aoAlternar(chave)} disabled={bloqueada} />
      <span>{rotulo ?? p?.rotulo ?? chave}</span>
    </label>
  )
}

/**
 * Onde marcar a aba que destrava uma permissao, para a linha de baixo da
 * tela: a da propria tela vai so pelo nome ("Obras"); a que mora em outro
 * lugar do quadro diz onde ("Ponto" (Seu espaço › Meu ponto)).
 */
function ondeMarcar(chave, daTela) {
  const nome = PERMISSAO[chave]?.rotulo ?? chave
  if (daTela.includes(chave)) return `“${nome}”`
  const onde = ondeNoQuadro(chave)
  if (!onde) return `“${nome}”`
  if (!onde.tela) return `“Área ${onde.area.rotulo.toLowerCase()}” (no alto do cartão)`
  return `“${nome}” (${onde.area.rotulo} › ${onde.tela.rotulo})`
}

/** "Obras › Criar obra"; a aba sozinha vira "Aba Obras". */
function rotuloComAba(chave) {
  const p = PERMISSAO[chave]
  if (!p) return chave
  if (!p.dependeDe) return `Aba ${p.rotulo}`
  return `${PERMISSAO[p.dependeDe]?.rotulo ?? 'Aba'} › ${p.rotulo}`
}

/**
 * O outro setor depois de receber as mesmas caixas: o que foi desmarcado
 * aqui sai de la, o que foi marcado entra (a permissao de dentro leva a
 * aba junto, senao ficaria guardada sem valer). O resto da lista dele
 * fica como esta. Volta a lista que vale, as guardadas, o que entra, o
 * que sai e se mudou alguma coisa.
 *
 * `noCanal` (atualizacao 73): o que entrou e saiu nas listas do e-mail e
 * do WhatsApp, por canal. Vai igual: a notificacao marcada leva a tela
 * dela junto, como no Teams.
 */
function mudancasNoSetor(setor, ligadas, desligadas, guarda, noCanal = {}) {
  const lista = new Set(guarda ? marcadasDo(setor) : normalizar(setor.permissoes ?? []))
  desligadas.forEach((chave) => {
    lista.delete(chave)
    /* sem as guardadas no banco, desmarcar a aba derruba as de dentro */
    if (!guarda) dependentes(chave).forEach((c) => lista.delete(c))
  })
  ligadas.forEach((chave) => {
    lista.add(chave)
    const aba = PERMISSAO[chave]?.dependeDe
    if (aba && !desligadas.includes(aba)) lista.add(aba)
  })
  /* as listas do e-mail e do WhatsApp do outro setor */
  const canais = {}
  CANAIS_EXTRAS.forEach((c) => {
    const mexido = noCanal[c.id]
    if (!mexido || !Array.isArray(setor[c.campo])) return
    const antesCanal = normalizarCanal(setor[c.campo])
    const novo = new Set(antesCanal)
    mexido.desligadas.forEach((k) => novo.delete(k))
    mexido.ligadas.forEach((k) => {
      novo.add(k)
      const tela = PERMISSAO[k]?.dependeDe
      if (tela && !desligadas.includes(tela)) lista.add(tela)
    })
    const listaCanal = normalizarCanal([...novo])
    if (listaCanal.join('|') === antesCanal.join('|')) return
    canais[c.id] = {
      campo: c.campo,
      rotulo: c.rotulo,
      lista: listaCanal,
      entram: listaCanal.filter((k) => !antesCanal.includes(k)),
      saem: antesCanal.filter((k) => !listaCanal.includes(k)),
    }
  })

  const { permissoes, guardadas } = separar(CHAVES.filter((c) => lista.has(c)))
  const antes = normalizar(setor.permissoes ?? [])
  const guardadasAntes = guarda ? limparGuardadas(setor.permissoesGuardadas ?? [], antes) : []
  const entram = permissoes.filter((c) => !antes.includes(c))
  const saem = antes.filter((c) => !permissoes.includes(c))
  const doCanal = Object.values(canais)
  return {
    permissoes,
    guardadas,
    entram,
    saem,
    canais,
    /* o +N / -N do botao do setor: as caixas e as notificacoes dos canais */
    somam: entram.length + doCanal.reduce((n, c) => n + c.entram.length, 0),
    tiram: saem.length + doCanal.reduce((n, c) => n + c.saem.length, 0),
    mudou:
      permissoes.join('|') !== antes.join('|') ||
      (guarda && guardadas.join('|') !== guardadasAntes.join('|')) ||
      doCanal.length > 0,
  }
}

/** "entra Aba Treinamentos; saem Aba Obras, Obras › Criar obra (fica guardada)" */
function fraseDaMudanca({ entram, saem, guardadas, canais = {} }) {
  const partes = []
  const sai = (c) => `${rotuloComAba(c)}${guardadas.includes(c) ? ' (fica guardada)' : ''}`
  if (entram.length) partes.push(`${entram.length === 1 ? 'entra' : 'entram'} ${entram.map(rotuloComAba).join(', ')}`)
  if (saem.length) partes.push(`${saem.length === 1 ? 'sai' : 'saem'} ${saem.map(sai).join(', ')}`)
  /* "por E-mail: + Obra nova criada − Reembolso enviado" */
  Object.values(canais).forEach((c) => {
    const no = [
      c.entram.length ? `+ ${c.entram.map(rotuloCurto).join(', ')}` : '',
      c.saem.length ? `− ${c.saem.map(rotuloCurto).join(', ')}` : '',
    ].filter(Boolean)
    partes.push(`por ${c.rotulo}: ${no.join(' ')}`)
  })
  return partes.length ? partes.join('; ') : 'muda só o que fica guardado'
}

/** "A", "A e B", "A, B e C" */
function juntarNomes(nomes) {
  if (nomes.length <= 1) return nomes.join('')
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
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

const IconeTabela = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M3 9.5h18M9 9.5V20M15 9.5V20" />
  </svg>
)

const IconeChave = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="8" cy="15" r="4" />
    <path d="M10.8 12.2 20 3M16.5 6.5l2.5 2.5M14 9l2 2" />
  </svg>
)

const IconeSino = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
    <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
  </svg>
)

/** O icone de cada canal das notificacoes. */
function IconeDoCanal({ canal }) {
  const props = { viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
  if (canal === 'email') {
    return (
      <svg {...props}>
        <rect x="3" y="5" width="18" height="14" rx="2.5" />
        <path d="m4 7 8 6 8-6" />
      </svg>
    )
  }
  if (canal === 'whatsapp') {
    return (
      <svg {...props}>
        <path d="M4.5 19.5 5.7 16A8 8 0 1 1 8.4 18.6z" />
        <path d="M9.3 8.9c.2 2.4 2.6 4.8 5 5l1-1.2-1.7-.9-.8.8c-.9-.4-1.8-1.3-2.2-2.2l.8-.8-.9-1.7z" />
      </svg>
    )
  }
  return (
    <svg {...props}>
      <path d="M4 6.5h11v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" />
      <path d="M9.5 9.5v5M7.5 9.5h4" />
      <circle cx="18" cy="8" r="2.2" />
      <path d="M17 12h3.5v3.5a2.2 2.2 0 0 1-3.6 1.7" />
    </svg>
  )
}

/** O nome que a permissao tem na tela — a chave crua nao diz nada. */
function rotuloDaPermissao(chave) {
  const achada = [...VISUALIZACAO, ...ALTERACAO].find((p) => p.chave === chave)
  return achada?.rotulo ?? chave
}

/** O nome da aba de que uma alteracao depende ("Obras"). */
function rotuloDaAba(chave) {
  const exigida = ALTERACAO.find((p) => p.chave === chave)?.dependeDe
  return exigida ? rotuloDaPermissao(exigida) : 'a aba'
}
