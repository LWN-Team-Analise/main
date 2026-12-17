import { useEffect, useRef, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import Avatar from '@/components/Avatar/Avatar'
import Seletor from '@/components/Seletor/Seletor'
import EditorImagem, { PreviaHeader } from '@/components/EditorImagem/EditorImagem'
import { CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { useAuth } from '@/context/AuthContext'
import { useDados } from '@/context/DadosContext'
import {
  UNIDADE_MAXIMA,
  chaveDaUnidade,
  codigoPostal,
  enderecoNasUnidades,
  localDoEndereco,
  nomeDaUnidade,
  ordemDasUnidades,
  primeiraUnidade,
} from '@/domain/clientes'
import { valorCurto } from '@/domain/comercial'
import { PAIS_PADRAO, ehBrasil, opcoesDePaises } from '@/domain/paises'
import { MEIOS_DE_CONTATO, MEIO_DE_CONTATO, lerContato } from '@/domain/formularios'
import { carregarImagemDoCliente } from '@/services/dadosService'
import { buscarCEP, estadosCarregados, listarCidades, listarEstados } from '@/services/enderecoService'
import { sortearExemplo } from '@/utils/exemplos'
import { formatarCEP } from '@/utils/formato'
import { prepararImagem } from '@/utils/imagem'
import './ModalCliente.css'

/* a imagem inteira e guardada maior que a logo recortada: e dela que o
   editor parte para reenquadrar, e o header precisa de largura */
const LADO_ORIGINAL = 1280

const VAZIO = {
  nome: '',
  logo: null,
  /* a MESMA imagem em dois enquadramentos independentes: o quadrado da
     logo e a faixa do header da obra */
  logoOriginal: null,
  recorteLogo: null,
  capa: null,
  recorteCapa: null,
  setorId: '',
  pais: PAIS_PADRAO,
  cep: '',
  endereco: '',
  bairro: '',
  estado: '',
  cidade: '',
  /* quem cadastrou (ou responde pela) empresa, o proximo contato e as
     pessoas de contato (atualizacao 27) */
  proprietarioId: '',
  proximoContato: '',
  pessoas: [],
  /* o contato com o cliente (atualizacao 67): WhatsApp, e-mail ou ligacao,
     com o nome de quem atende e se as mensagens das obras saem sozinhas */
  contatos: [],
  /* "Fixar no topo das listas": o cliente vem antes dos outros em todo
     select de cliente e na aba Clientes (a ordem_prioridade da atualizacao
     23, a mesma das unidades da LWN) */
  fixado: false,
  /* "Oferece alimentação?" (atualizacao 39): true, false ou null (sem
     resposta). Quem oferece nao recebe "Enviar refeição" no Reembolso */
  ofereceAlimentacao: null,
  /* "O colaborador tem direito a bônus apartamento?" (atualizacao 53):
     true, false ou null. Com o nao, o Reembolso nao aceita bonus para ele */
  bonusApartamento: null,
  /* "Onde o colaborador fica?" ('hotel', 'airbnb' ou null) e "Fatura so
     depois do documento digital liberado?" (true, false ou null) —
     atualizacao 59 */
  hospedagem: null,
  faturaAposDocumento: null,
  /* as unidades (atualizacao 33): Einstein Anapolis, Einstein Alphaville... */
  unidades: [],
  /* a UNIDADE cadastrada ou editada sozinha: o cliente dela (o "Unidade
     de") e o lugar ("Anapolis"). O servico (atualizacao 34) saiu da tela:
     a unidade e so "Unidade 1", "Unidade 2"... e o nome dela */
  matrizId: '',
  unidade: '',
}

/* `unidade`: a chave (na tela) da unidade em que a pessoa esta (atualizacao 80) */
const PESSOA_VAZIA = { id: null, nome: '', cargo: '', email: '', telefone: '', unidade: '' }
const CONTATO_VAZIO = { id: null, meio: 'whatsapp', nome: '', valor: '', automatico: true }
const OPCOES_DE_MEIO = MEIOS_DE_CONTATO.map((m) => ({ valor: m.id, rotulo: m.rotulo }))
/* a linha toda em branco nao vai (nem o meio conta: ele vem escolhido) */
const contatoEmBranco = (k) => !k.nome.trim() && !k.valor.trim()
const UNIDADE_VAZIA = { id: null, unidade: '', pais: PAIS_PADRAO, cep: '', endereco: '', bairro: '', estado: '', cidade: '' }
/* a chave da unidade na tela: a nova ainda nao tem id */
let proximaChave = 0
const novaChave = () => `u${(proximaChave += 1)}`
const emailCerto = (email) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)

/* as respostas das perguntas do atendimento (Pergunta, la embaixo) */
const SIM_NAO = [
  { valor: true, rotulo: 'sim' },
  { valor: false, rotulo: 'não' },
]
const HOSPEDAGEM = [
  { valor: 'hotel', rotulo: 'hotel' },
  { valor: 'airbnb', rotulo: 'Airbnb' },
]

/* o endereco de um cadastro (do cliente ou de uma unidade), sem o resto */
const enderecoDe = (origem) => ({
  pais: origem.pais || PAIS_PADRAO,
  cep: origem.cep ?? '',
  endereco: origem.endereco ?? '',
  bairro: origem.bairro ?? '',
  estado: origem.estado ?? '',
  cidade: origem.cidade ?? '',
})

/* o endereco que veio do banco, com o CEP ja na mascara */
const enderecoDoBanco = (c) => ({ ...enderecoDe(c), cep: c.cep ? codigoPostal(c.cep, c.pais) : '' })

/* o estado so e obrigatorio onde ha estados para escolher: no Brasil
   sempre, fora dele quando a lista trouxe algum (Monaco nao tem) */
const pedeEstado = (pais) => ehBrasil(pais) || (estadosCarregados(pais)?.length ?? 0) > 0

/**
 * O nome da unidade (o lugar) se completa com a cidade do endereco:
 * enquanto ele estiver vazio, ou igual a cidade de antes, acompanha a
 * cidade nova. Quem escreveu outro nome a mao continua com o dele.
 */
function lugarSegueCidade(atual, mudanca) {
  if (!('cidade' in mudanca)) return mudanca
  const lugar = String(atual.unidade ?? '').trim()
  const automatico = !lugar || lugar === String(atual.cidade ?? '').trim()
  return automatico ? { ...mudanca, unidade: mudanca.cidade ?? '' } : mudanca
}

/**
 * Cadastro de cliente. O endereco comeca pelo pais (o Brasil, de padrao):
 * no Brasil o CEP puxa o resto no ViaCEP e as listas de estados e cidades
 * vem do IBGE; fora dele, da CountriesNow. Se alguma API falhar, os
 * campos seguem editaveis na mao — o cadastro nunca fica preso
 * (CamposEndereco).
 *
 * No Novo cliente, o "Unidade de" troca o cadastro por uma UNIDADE de um
 * cliente que ja existe: o formulario vem com os dados dele (endereco,
 * pessoas, proprietario) e so se mexe no que e da unidade — o nome (o
 * lugar, "Anapolis", que segue a cidade) e o endereco.
 * A logo, a capa e o setor sao os do cliente. A unidade aberta pelo card
 * do cliente cai no mesmo formulario, para editar.
 *
 * Com UNIDADE, o cliente vira a vitrine delas: o endereco dele some do
 * formulario (e do banco) e passa a ser o de cada unidade. A primeira
 * unidade adicionada leva junto o endereco que ele tinha — ele vira a
 * Unidade 1, e a nova e a Unidade 2. Tirando a nova antes de salvar, a
 * Unidade 1 volta a ser o endereco do cliente.
 *
 * As unidades vem fechadas, so com o nome, como no card do cliente: o
 * clique abre os campos de uma (uma por vez). A nova ja abre, e quem
 * tem erro abre no "Salvar".
 */
export default function ModalCliente({ aberto, cliente = null, resumo = null, nota = null, aoFechar, aoSalvar }) {
  const { setores, equipe, clientes, obras } = useDados()
  const { user } = useAuth()
  const [form, setForm] = useState(VAZIO)
  const [erros, setErros] = useState({})
  /* a unidade aberta no formulario (a chave dela); as outras ficam so com o nome */
  const [unidadeAberta, setUnidadeAberta] = useState(null)
  /* a imagem que o editor de enquadramento esta ajustando; null = fechado */
  const [ajustando, setAjustando] = useState(null)
  const [erroImagem, setErroImagem] = useState('')
  /* a imagem so vai junto na gravacao quando alguem mexeu nela: mandar
     o que a tela tem em maos sempre apagaria a logo de quem so veio
     corrigir o endereco (o original nao vem na carga) */
  const [imagemMexida, setImagemMexida] = useState(false)
  const entradaLogo = useRef(null)

  /* abre limpo (ou com o cliente que veio para edicao) */
  useEffect(() => {
    if (aberto) {
      setForm(
        cliente
          ? {
              ...VAZIO,
              ...cliente,
              ...enderecoDoBanco(cliente),
              setorId: cliente.setorId ?? '',
              fixado: cliente.ordemPrioridade !== null && cliente.ordemPrioridade !== undefined,
              proprietarioId: cliente.proprietarioId ?? '',
              proximoContato: cliente.proximoContato ?? '',
              ofereceAlimentacao: typeof cliente.ofereceAlimentacao === 'boolean' ? cliente.ofereceAlimentacao : null,
              bonusApartamento: typeof cliente.bonusApartamento === 'boolean' ? cliente.bonusApartamento : null,
              hospedagem: cliente.hospedagem ?? null,
              faturaAposDocumento: typeof cliente.faturaAposDocumento === 'boolean' ? cliente.faturaAposDocumento : null,
              pessoas: (cliente.pessoas ?? []).map((p) => ({
                ...PESSOA_VAZIA,
                ...p,
                unidade: p.unidadeId ? `id${p.unidadeId}` : '',
              })),
              contatos: (cliente.contatos ?? []).map((k) => ({ ...CONTATO_VAZIO, ...k, nome: k.nome ?? '' })),
              matrizId: cliente.matrizId ?? '',
              unidade: cliente.unidade ?? '',
              unidades: clientes
                .filter((c) => String(c.matrizId) === String(cliente.id))
                .sort(ordemDasUnidades)
                .map((c) => ({
                  ...UNIDADE_VAZIA,
                  chave: `id${c.id}`,
                  id: c.id,
                  unidade: c.unidade ?? '',
                  ...enderecoDoBanco(c),
                })),
            }
          : /* cliente novo e de quem esta cadastrando, ate alguem trocar */
            { ...VAZIO, proprietarioId: user?.id ? String(user.id) : '' },
      )
      setErros({})
      setUnidadeAberta(null)
      setErroImagem('')
      setImagemMexida(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, cliente, user?.id])

  const mudar = (campo) => (evento) => {
    const valor = evento?.target ? evento.target.value : evento
    setForm((atual) => ({ ...atual, ...daUnidade(atual, { [campo]: valor }) }))
    setErros((atual) => ({ ...atual, [campo]: undefined }))
  }

  /* ---------------- A unidade sozinha ---------------- */

  const modoUnidade = Boolean(form.matrizId)
  /* o cliente com unidade nao tem endereco proprio (enderecoNasUnidades) */
  const vitrine = !modoUnidade && enderecoNasUnidades(form.unidades.length)
  const matriz = modoUnidade ? clientes.find((c) => String(c.id) === String(form.matrizId)) ?? null : null
  /* so o cliente "de cima" pode ter unidade */
  const principais = clientes
    .filter((c) => !c.matrizId)
    .map((c) => ({ valor: String(c.id), rotulo: c.nome }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'))

  /* na unidade, o lugar acompanha a cidade (ver lugarSegueCidade) */
  const daUnidade = (atual, mudanca) => (atual.matrizId ? lugarSegueCidade(atual, mudanca) : mudanca)

  /* o "Unidade de": o formulario vem com os dados do cliente escolhido,
     e o que for da unidade se troca por cima. Voltar para "nenhum"
     limpa tudo — e um cliente novo de novo. */
  const escolherMatriz = (evento) => {
    const id = evento.target.value
    const escolhido = clientes.find((c) => String(c.id) === String(id))
    setErros({})
    if (!escolhido) {
      setForm({ ...VAZIO, proprietarioId: user?.id ? String(user.id) : '' })
      return
    }
    setForm({
      ...VAZIO,
      matrizId: String(escolhido.id),
      unidade: escolhido.cidade ?? '',
      ...enderecoDoBanco(escolhido),
      proprietarioId: escolhido.proprietarioId ?? (user?.id ? String(user.id) : ''),
      proximoContato: escolhido.proximoContato ?? '',
      ofereceAlimentacao: typeof escolhido.ofereceAlimentacao === 'boolean' ? escolhido.ofereceAlimentacao : null,
      bonusApartamento: typeof escolhido.bonusApartamento === 'boolean' ? escolhido.bonusApartamento : null,
      hospedagem: escolhido.hospedagem ?? null,
      faturaAposDocumento: typeof escolhido.faturaAposDocumento === 'boolean' ? escolhido.faturaAposDocumento : null,
      /* copias: as pessoas da unidade sao dela, sem mexer nas do cliente */
      pessoas: (escolhido.pessoas ?? []).map((p) => ({ ...PESSOA_VAZIA, ...p, id: null })),
    })
  }

  /* ---------------- Logo, com enquadramento ----------------

     Escolher o arquivo NAO grava nada: ele abre o editor. Sair de la
     e que grava os dois recortes de uma vez.

     "Ajustar" reabre o editor a partir da imagem INTEIRA — e nao da
     logo ja recortada —, senao cada ajuste iria recortando o recorte
     anterior e a imagem encolhia a cada visita. Cliente cadastrado
     antes disto nao tem original guardado; ai o ajuste parte da logo
     mesmo, que e o melhor que existe. */

  const escolherLogo = async (evento) => {
    const arquivo = evento.target.files?.[0]
    evento.target.value = ''
    if (!arquivo) return
    try {
      setErroImagem('')
      setAjustando({ imagem: await prepararImagem(arquivo, { lado: LADO_ORIGINAL }), nova: true })
    } catch (e) {
      setErroImagem(e.message)
    }
  }

  /* a imagem inteira nao vem na carga do quadro (pesada demais para
     viajar por cliente em toda leitura): ela e buscada aqui, no clique */
  const reenquadrar = async () => {
    setErroImagem('')
    try {
      const origem = form.logoOriginal ?? (cliente ? await carregarImagemDoCliente(cliente.id) : form.logo)
      if (origem) setAjustando({ imagem: origem, nova: false })
    } catch (e) {
      setErroImagem(e.message)
    }
  }

  const aplicarRecorte = ({ original, imagem, recorte, capa, recorteCapa }) => {
    setForm((atual) => ({
      ...atual,
      logo: imagem,
      logoOriginal: original,
      recorteLogo: recorte,
      capa,
      recorteCapa,
    }))
    setImagemMexida(true)
  }

  const tirarLogo = () => {
    setForm((atual) => ({
      ...atual,
      logo: null,
      logoOriginal: null,
      recorteLogo: null,
      capa: null,
      recorteCapa: null,
    }))
    setImagemMexida(true)
  }

  /* ---------------- Pessoas de contato ---------------- */

  const mudarPessoa = (i, campo) => (evento) => {
    const valor = evento?.target ? evento.target.value : evento
    setForm((atual) => ({
      ...atual,
      pessoas: atual.pessoas.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)),
    }))
    setErros((atual) => ({ ...atual, [`pessoa${i}`]: undefined }))
  }

  const tirarPessoa = (i) =>
    setForm((atual) => ({ ...atual, pessoas: atual.pessoas.filter((_, j) => j !== i) }))

  /* em qual unidade cada pessoa esta: so o cliente com unidades pergunta */
  const opcoesDeUnidade = [
    { valor: '', rotulo: 'Sem unidade' },
    ...form.unidades.map((u, i) => ({ valor: u.chave, rotulo: u.unidade.trim() || `Unidade ${i + 1}` })),
  ]

  const novaPessoa = () => setForm((atual) => ({ ...atual, pessoas: [...atual.pessoas, { ...PESSOA_VAZIA }] }))

  /* ---------------- Contato com o cliente (atualizacao 67) ----------------

     O primeiro contato automatico e quem recebe as mensagens das obras: a
     apresentacao da 2a etapa e a pesquisa de satisfacao da 5a (server/
     envioCliente.js). Ligacao nunca sai sozinha — avisa o setor do check. */

  const mudarContato = (i, mudanca) => {
    setForm((atual) => ({
      ...atual,
      contatos: atual.contatos.map((k, j) => {
        if (j !== i) return k
        const novo = { ...k, ...mudanca }
        /* ligacao nao e automatica; voltar para WhatsApp ou e-mail volta a ser */
        if (mudanca.meio) novo.automatico = mudanca.meio !== 'ligacao'
        return novo
      }),
    }))
    setErros((atual) => ({ ...atual, [`contato${i}`]: undefined }))
  }

  const tirarContato = (i) => {
    setForm((atual) => ({ ...atual, contatos: atual.contatos.filter((_, j) => j !== i) }))
    setErros((atual) => Object.fromEntries(Object.entries(atual).filter(([chave]) => !chave.startsWith('contato'))))
  }

  /* sobe para o topo: o primeiro automatico e o que as obras usam */
  const contatoPrincipal = (i) => {
    setForm((atual) => {
      const lista = [...atual.contatos]
      const [escolhido] = lista.splice(i, 1)
      return { ...atual, contatos: [escolhido, ...lista] }
    })
    setErros((atual) => Object.fromEntries(Object.entries(atual).filter(([chave]) => !chave.startsWith('contato'))))
  }

  const novoContato = () => setForm((atual) => ({ ...atual, contatos: [...atual.contatos, { ...CONTATO_VAZIO }] }))

  /* quem as obras usam hoje: o primeiro automatico preenchido */
  const usadoNasObras = form.contatos.findIndex((k) => k.automatico && k.meio !== 'ligacao' && !contatoEmBranco(k))

  const pessoasDaEquipe = equipe
    .filter((p) => p.ativo !== false || String(p.id) === String(form.proprietarioId))
    .map((p) => ({ valor: String(p.id), rotulo: p.nome }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'))

  /* ---------------- Unidades ---------------- */

  const mudarUnidade = (chave, mudanca) => {
    setForm((atual) => ({
      ...atual,
      unidades: atual.unidades.map((u) => (u.chave === chave ? { ...u, ...lugarSegueCidade(u, mudanca) } : u)),
    }))
    setErros((atual) => ({ ...atual, [`unidade-${chave}`]: undefined }))
  }

  /* as chaves saem fora do setForm: a funcao dele pode rodar duas vezes */
  const novaUnidade = () => {
    const chaveNova = novaChave()
    const chavePrimeira = novaChave()
    setForm((atual) => {
      /* a unidade nova comeca no pais do cliente */
      const nova = { ...UNIDADE_VAZIA, chave: chaveNova, pais: atual.pais }
      if (atual.unidades.length > 0) return { ...atual, unidades: [...atual.unidades, nova] }
      /* a primeira: o endereco que o cliente tinha vira a Unidade 1, e a nova e a 2 */
      const primeira = primeiraUnidade({ nome: atual.nome, ...enderecoDe(atual) })
      if (!primeira) return { ...atual, unidades: [nova] }
      return {
        ...atual,
        unidades: [{ ...UNIDADE_VAZIA, ...primeira, cep: atual.cep, chave: chavePrimeira, doCliente: true }, nova],
      }
    })
    /* a nova ja abre, para preencher */
    setUnidadeAberta(chaveNova)
  }

  const tirarUnidade = (chave) =>
    setForm((atual) => {
      const saiu = atual.unidades.find((u) => u.chave === chave)
      const ficam = atual.unidades.filter((u) => u.chave !== chave)
      /* quem estava na unidade que saiu continua no cliente */
      atual = { ...atual, pessoas: atual.pessoas.map((p) => (p.unidade === chave ? { ...p, unidade: '' } : p)) }
      /* sobrou so a Unidade 1 que acabou de nascer do endereco do cliente:
         ela volta a ser o endereco dele */
      if (ficam.length === 1 && ficam[0].doCliente && !ficam[0].id) {
        return { ...atual, ...enderecoDe(ficam[0]), unidades: [] }
      }
      /* sem unidade nenhuma, o cliente volta a ter endereco — o da ultima
         que saiu, se ele estava sem */
      if (ficam.length === 0 && saiu && !atual.cidade.trim()) return { ...atual, ...enderecoDe(saiu), unidades: [] }
      return { ...atual, unidades: ficam }
    })

  /* quantas obras cada unidade ja tem: a que tem obra nao sai daqui */
  const obrasDaUnidade = (id) => (id ? obras.filter((o) => String(o.clienteId) === String(id)).length : 0)

  /* o endereco do cliente (ou da unidade sozinha), pelo CamposEndereco */
  const mudarEndereco = (mudanca) => {
    setForm((atual) => ({ ...atual, ...daUnidade(atual, mudanca) }))
    setErros((atual) => ({ ...atual, ...Object.fromEntries(Object.keys(mudanca).map((campo) => [campo, undefined])) }))
  }

  const enviar = (evento) => {
    evento.preventDefault()

    const novosErros = {}
    if (modoUnidade) {
      if (!form.unidade.trim()) {
        novosErros.unidade = `Dê um nome à unidade (ex.: ${sortearExemplo('Ex.: Anápolis')}).`
      } else {
        /* a irma com o mesmo nome nao se distinguiria na lista */
        const chave = chaveDaUnidade(matriz?.nome, form.unidade)
        const repetida = clientes.some(
          (c) =>
            String(c.matrizId) === String(form.matrizId) &&
            String(c.id) !== String(cliente?.id) &&
            chaveDaUnidade(matriz?.nome, c.unidade) === chave,
        )
        if (repetida) novosErros.unidade = 'Este cliente já tem uma unidade com esse nome.'
      }
    } else if (!form.nome.trim()) novosErros.nome = 'Informe o nome da empresa.'
    if (!vitrine) {
      if (!form.cidade.trim()) novosErros.cidade = 'Informe a cidade.'
      if (!form.estado.trim() && pedeEstado(form.pais)) novosErros.estado = 'Escolha o estado.'
    }
    form.pessoas.forEach((p, i) => {
      const algum = p.nome.trim() || p.email.trim() || p.telefone.trim() || p.cargo.trim()
      if (!algum) return
      if (!p.nome.trim()) novosErros[`pessoa${i}`] = 'Escreva o nome da pessoa.'
      else if (p.email.trim() && !emailCerto(p.email.trim())) novosErros[`pessoa${i}`] = 'O e-mail não parece certo.'
    })
    form.contatos.forEach((k, i) => {
      if (contatoEmBranco(k)) return
      const lido = lerContato(k)
      if (lido.erro) novosErros[`contato${i}`] = lido.erro
    })
    const nomesDasUnidades = new Set()
    form.unidades.forEach((u) => {
      const qual = chaveDaUnidade(form.nome, u.unidade)
      const chave = `unidade-${u.chave}`
      if (qual === '|') novosErros[chave] = `Dê um nome à unidade (ex.: ${sortearExemplo('Ex.: Anápolis')}).`
      else if (nomesDasUnidades.has(qual)) novosErros[chave] = 'Já há uma unidade com esse nome.'
      else if (!u.estado.trim() && pedeEstado(u.pais)) novosErros[chave] = 'Escolha o estado da unidade.'
      else if (!u.cidade.trim()) novosErros[chave] = 'Informe a cidade da unidade.'
      nomesDasUnidades.add(qual)
    })

    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros)
      /* a unidade com erro abre, para o erro estar a vista */
      const comErro = form.unidades.find((u) => novosErros[`unidade-${u.chave}`])
      if (comErro) setUnidadeAberta(comErro.chave)
      return
    }

    /* linha de pessoa toda em branco nao vai. A unidade nova ainda nao tem
       id: vai pelo nome, que nao se repete no cliente */
    const pessoas = form.pessoas
      .map((p) => {
        const unidade = modoUnidade ? null : form.unidades.find((u) => u.chave === p.unidade)
        return {
          id: p.id,
          nome: p.nome.trim(),
          cargo: p.cargo.trim(),
          email: p.email.trim(),
          telefone: p.telefone.trim(),
          ...(modoUnidade ? {} : { unidadeId: unidade?.id ?? null, unidadeNome: unidade?.unidade.trim() ?? '' }),
        }
      })
      .filter((p) => p.nome || p.email || p.telefone || p.cargo)
    const contatos = form.contatos.filter((k) => !contatoEmBranco(k)).map((k) => lerContato(k).contato)

    /* a unidade leva so o que e dela; a logo, o setor e o nome do
       cliente ficam com ele */
    if (modoUnidade) {
      aoSalvar({
        matrizId: form.matrizId,
        unidade: form.unidade.trim(),
        pais: form.pais,
        cep: form.cep,
        endereco: form.endereco.trim(),
        bairro: form.bairro.trim(),
        estado: form.estado,
        cidade: form.cidade.trim(),
        pessoas,
        contatos,
        proprietarioId: form.proprietarioId || null,
        proximoContato: form.proximoContato || null,
        ofereceAlimentacao: form.ofereceAlimentacao,
        bonusApartamento: form.bonusApartamento,
        hospedagem: form.hospedagem,
        faturaAposDocumento: form.faturaAposDocumento,
      })
      aoFechar()
      return
    }

    const { logo, logoOriginal, recorteLogo, capa, recorteCapa, matrizId, unidade, servico, ...campos } = form
    /* a vitrine vai sem endereco: o dele ja esta na Unidade 1, e sai do banco */
    if (vitrine) Object.assign(campos, { cep: '', endereco: '', bairro: '', estado: '', cidade: '' })
    campos.pessoas = pessoas
    campos.contatos = contatos
    campos.unidades = form.unidades.map((u) => ({
      id: u.id,
      unidade: u.unidade.trim(),
      /* a Unidade 1 nova leva a data de cadastro do cliente, para vir antes */
      doCliente: Boolean(u.doCliente && !u.id),
      pais: u.pais,
      cep: u.cep,
      endereco: u.endereco.trim(),
      bairro: u.bairro.trim(),
      estado: u.estado,
      cidade: u.cidade.trim(),
    }))
    campos.fixado = Boolean(form.fixado)
    campos.ofereceAlimentacao = form.ofereceAlimentacao
    campos.bonusApartamento = form.bonusApartamento
    campos.hospedagem = form.hospedagem
    campos.faturaAposDocumento = form.faturaAposDocumento
    campos.proprietarioId = form.proprietarioId || null
    campos.proximoContato = form.proximoContato || null
    /* a imagem viaja em bloco, e SO quando alguem mexeu nela: os dois
       recortes e as duas imagens saem do mesmo gesto no editor, e
       gravar um sem os outros deixaria o cliente com um recorte que
       nao corresponde a imagem */
    if (imagemMexida) campos.imagem = { logo, logoOriginal, recorteLogo, capa, recorteCapa }

    aoSalvar(campos)
    aoFechar()
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={
        modoUnidade ? (cliente ? 'Editar unidade' : 'Nova unidade') : cliente ? 'Editar cliente' : 'Novo cliente'
      }
      largura={720}
    >
      <form className="formcli" onSubmit={enviar} noValidate>
        {/* ---------------- Unidade de ----------------
            Só no cadastro novo: escolher um cliente que já existe faz
            deste cadastro uma unidade dele. */}
        {!cliente && (
          <CampoSelecao
            rotulo="Unidade de"
            largo
            value={form.matrizId}
            onChange={escolherMatriz}
            vazio="Nenhum — é um cliente novo"
            opcoes={principais}
          />
        )}

        {modoUnidade ? (
          <>
            {/* o cliente da unidade: a logo, o nome e o setor são dele */}
            <div className="formcli__matriz">
              <Avatar nome={matriz?.nome || '?'} foto={matriz?.logo} tamanho={44} quadrado titulo={matriz?.nome} />
              <span className="formcli__matriztexto">
                <small>{cliente ? 'Unidade de' : 'Os dados vieram de'}</small>
                <strong>{matriz?.nome ?? 'Cliente'}</strong>
              </span>
            </div>

            <CampoTexto
              rotulo="Nome da unidade"
              largo
              placeholder="Ex.: Anápolis"
              value={form.unidade}
              onChange={mudar('unidade')}
              maxLength={UNIDADE_MAXIMA}
              erro={erros.unidade}
            />
            <p className="formcli__nalista">
              Nas listas: <b>{form.unidade.trim() ? nomeDaUnidade(matriz?.nome ?? 'Cliente', form.unidade) : '—'}</b>
            </p>
          </>
        ) : (
          <>
            {/* ---------------- Logo + prévia do header ----------------

                A mesma imagem aparece em DOIS lugares com recortes
                independentes: o quadrado do card (o avatar) e a faixa larga
                que abre a tela da obra. Os dois ficam LADO A LADO — o
                quadrado à esquerda, a faixa à direita —, porque são duas
                leituras da mesma decisão e compará-las é o ponto.

                A faixa só existia dentro do editor, e para vê-la era preciso
                clicar em "Ajustar enquadramento" — justamente a decisão que
                a prévia deveria ajudar a tomar. Aqui ela é só leitura;
                mexer nos recortes continua sendo no editor. */}
            <div className="cliimg">
              <div className={`campo ${erroImagem ? 'has-erro' : ''}`.trim()}>
                <span className="campo__rotulo">Logo da empresa</span>
                <div className="foto">
                  <Avatar
                    nome={form.nome || '?'}
                    foto={form.logo}
                    tamanho={62}
                    quadrado
                    titulo={form.nome}
                  />
                  <div className="foto__acoes">
                    <button
                      type="button"
                      className="foto__btn"
                      onClick={() => entradaLogo.current?.click()}
                    >
                      {form.logo ? 'Trocar imagem' : 'Enviar imagem'}
                    </button>
                    {form.logo && (
                      <button type="button" className="foto__btn" onClick={reenquadrar}>
                        Ajustar enquadramento
                      </button>
                    )}
                    {form.logo && (
                      <button
                        type="button"
                        className="foto__btn foto__btn--fraco"
                        onClick={tirarLogo}
                      >
                        Remover
                      </button>
                    )}
                  </div>
                  <input
                    ref={entradaLogo}
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={escolherLogo}
                    tabIndex={-1}
                  />
                </div>
                {erroImagem && (
                  <span className="campo__nota campo__nota--erro" role="alert">
                    {erroImagem}
                  </span>
                )}
              </div>

              {form.logo && (
                <div className="campo cliimg__header">
                  <span className="campo__rotulo">Header da obra</span>
                  <PreviaHeader capa={form.capa || form.logo} nome={form.nome} />
                </div>
              )}
            </div>

            <CampoTexto
              rotulo="Nome da empresa"
              largo
              placeholder="Razão social ou nome fantasia"
              value={form.nome}
              onChange={mudar('nome')}
              erro={erros.nome}
            />

            {/* O ramo da empresa. A lista sai do botao "Setores" na tela de
                Clientes — aqui so se escolhe entre o que ja existe, para nao
                nascer "Farmaceutico" e "farmaceutica" como dois setores. */}
            <CampoSelecao
              rotulo="Setor"
              value={form.setorId ?? ''}
              onChange={mudar('setorId')}
              vazio={
                setores.length === 0
                  ? 'Nenhum setor cadastrado ainda'
                  : 'Sem setor'
              }
              opcoes={setores.map((s) => ({ valor: String(s.id), rotulo: s.nome, cor: s.cor }))}
            />

            {/* o cliente em primeiro em todo select de cliente e na aba
                Clientes; as unidades dele vem junto */}
            <label className="formcli__fixar">
              <input
                type="checkbox"
                checked={Boolean(form.fixado)}
                onChange={(e) => setForm((atual) => ({ ...atual, fixado: e.target.checked }))}
              />
              <span>Fixar no topo das listas</span>
            </label>
          </>
        )}

        {/* As perguntas do atendimento. Marcar de novo o que ja estava
            marcado volta a "sem resposta".
              - "Oferece alimentação?" (atualizacao 39): o sim tira o
                "Enviar refeição" do Reembolso para as obras deste cliente;
              - "bônus apartamento" (atualizacao 53): o nao tira este
                cliente do "Enviar bônus" do Reembolso;
              - "Onde o colaborador fica?" e "Fatura só depois do documento
                digital liberado?" (atualizacao 59): informacao para o
                Administrativo e o faturamento */}
        <Pergunta
          rotulo="Oferece alimentação?"
          opcoes={SIM_NAO}
          valor={form.ofereceAlimentacao}
          aoMudar={(valor) => setForm((atual) => ({ ...atual, ofereceAlimentacao: valor }))}
        />
        <Pergunta
          rotulo="O colaborador tem direito a bônus apartamento?"
          opcoes={SIM_NAO}
          valor={form.bonusApartamento}
          aoMudar={(valor) => setForm((atual) => ({ ...atual, bonusApartamento: valor }))}
        />
        <Pergunta
          rotulo="Onde o colaborador fica?"
          opcoes={HOSPEDAGEM}
          valor={form.hospedagem}
          aoMudar={(valor) => setForm((atual) => ({ ...atual, hospedagem: valor }))}
        />
        <Pergunta
          rotulo="Fatura só depois do documento digital liberado?"
          opcoes={SIM_NAO}
          valor={form.faturaAposDocumento}
          aoMudar={(valor) => setForm((atual) => ({ ...atual, faturaAposDocumento: valor }))}
        />

        {/* o endereco do cliente; com unidade ele some, e cada unidade
            tem o seu (la embaixo) */}
        {!vitrine && (
          <CamposEndereco valor={form} aoMudar={mudarEndereco} erros={{ estado: erros.estado, cidade: erros.cidade }} />
        )}

        {/* ---------------- Unidades ----------------
            O mesmo cliente em outros enderecos: na aba Clientes ele
            continua UM so; nas listas de escolher cliente (obra,
            comercial, reembolso) cada unidade aparece com o nome
            inteiro — "Einstein Anápolis". */}
        {!modoUnidade && (
          <fieldset className="formcli__pessoas formcli__unidades">
            <legend>Unidades</legend>
            {form.unidades.map((u, i) => (
              <CampoUnidade
                key={u.chave}
                ordem={i + 1}
                unidade={u}
                nomeDoCliente={form.nome}
                erro={erros[`unidade-${u.chave}`]}
                obras={obrasDaUnidade(u.id)}
                aberta={unidadeAberta === u.chave}
                aoAlternar={() => setUnidadeAberta((atual) => (atual === u.chave ? null : u.chave))}
                aoMudar={(mudanca) => mudarUnidade(u.chave, mudanca)}
                aoTirar={() => tirarUnidade(u.chave)}
              />
            ))}
            <button type="button" className="formcli__mais" onClick={novaUnidade}>
              + Adicionar unidade
            </button>
          </fieldset>
        )}

        {/* quem responde pela empresa — vem com quem esta cadastrando */}
        <CampoSelecao
          rotulo="Proprietário"
          value={form.proprietarioId}
          onChange={mudar('proprietarioId')}
          vazio="Sem proprietário"
          opcoes={pessoasDaEquipe}
          dica="Quem cadastrou a empresa no sistema."
        />

        <div className="formcli__data">
          <CampoData
            rotulo="Próximo contato"
            valor={form.proximoContato}
            aoMudar={(v) => setForm((atual) => ({ ...atual, proximoContato: v ?? '' }))}
            vazio="Sem data"
          />
          {form.proximoContato && (
            <button
              type="button"
              className="formcli__limpar"
              onClick={() => setForm((atual) => ({ ...atual, proximoContato: '' }))}
            >
              Tirar data
            </button>
          )}
        </div>

        {/* ---------------- Contato com o cliente (atualizacao 67) ---------------- */}
        <fieldset className="formcli__pessoas formcli__contatos">
          <legend>Contato com o cliente</legend>
          <p className="formcli__contatos-nota">
            O primeiro contato automático recebe as mensagens das obras (a apresentação da 2ª etapa e a pesquisa de
            satisfação). Ligação não sai sozinha: avisa o setor responsável pelo check.
            {modoUnidade && form.contatos.length === 0 && matriz
              ? ` Sem contato aqui, valem os de ${matriz.nome}.`
              : ''}
          </p>
          {form.contatos.map((k, i) => {
            const meio = MEIO_DE_CONTATO[k.meio] ?? MEIO_DE_CONTATO.whatsapp
            const ligacao = k.meio === 'ligacao'
            return (
              <div key={k.id ?? `novo-${i}`} className="formcli__contato">
                <Seletor
                  valor={k.meio}
                  aoMudar={(valor) => mudarContato(i, { meio: valor })}
                  opcoes={OPCOES_DE_MEIO}
                  aria-label={`Meio do contato ${i + 1}`}
                />
                <input
                  aria-label={`Nome do contato ${i + 1}`}
                  placeholder="Nome do contato"
                  value={k.nome}
                  onChange={(e) => mudarContato(i, { nome: e.target.value })}
                  maxLength={120}
                />
                <input
                  aria-label={`${meio.campo} do contato ${i + 1}`}
                  type={k.meio === 'email' ? 'email' : 'text'}
                  inputMode={k.meio === 'email' ? 'email' : 'tel'}
                  placeholder={meio.exemplo}
                  value={k.valor}
                  onChange={(e) => mudarContato(i, { valor: e.target.value })}
                  maxLength={200}
                />
                <label
                  className={`formcli__auto ${ligacao ? 'is-travado' : ''}`.trim()}
                  title={ligacao ? 'Ligação não é automática: a equipe liga.' : 'Desmarcado, a equipe entra em contato.'}
                >
                  <input
                    type="checkbox"
                    checked={!ligacao && k.automatico}
                    disabled={ligacao}
                    onChange={(e) => mudarContato(i, { automatico: e.target.checked })}
                  />
                  Automático
                </label>
                <div className="formcli__contato-acoes">
                  {i > 0 && (
                    <button
                      type="button"
                      className="formcli__tirar"
                      onClick={() => contatoPrincipal(i)}
                      aria-label={`Pôr ${k.nome || 'este contato'} em primeiro`}
                      title="Pôr em primeiro"
                    >
                      ↑
                    </button>
                  )}
                  <button
                    type="button"
                    className="formcli__tirar"
                    onClick={() => tirarContato(i)}
                    aria-label={`Tirar ${k.nome || 'este contato'}`}
                    title="Tirar"
                  >
                    ×
                  </button>
                </div>
                {i === usadoNasObras && (
                  <span className="formcli__contato-uso">
                    Usado nas obras{k.nome.trim() ? '' : ' — falta o nome: sem ele, nada é enviado'}
                  </span>
                )}
                {erros[`contato${i}`] && (
                  <span className="campo__nota campo__nota--erro formcli__pessoa-erro" role="alert">
                    {erros[`contato${i}`]}
                  </span>
                )}
              </div>
            )
          })}
          {form.contatos.length < 10 && (
            <button type="button" className="formcli__mais" onClick={novoContato}>
              + Adicionar contato
            </button>
          )}
        </fieldset>

        {/* ---------------- Pessoas de contato ---------------- */}
        <fieldset className="formcli__pessoas">
          <legend>Pessoas de contato</legend>
          {!modoUnidade && form.unidades.length === 0 && form.pessoas.length > 0 && (
            <p className="formcli__contatos-nota">Para dizer em qual unidade cada pessoa está, adicione as unidades do cliente acima.</p>
          )}
          {form.pessoas.map((p, i) => (
            <div key={p.id ?? `nova-${i}`} className="formcli__pessoa">
              <input
                aria-label={`Nome da pessoa ${i + 1}`}
                placeholder="Nome"
                value={p.nome}
                onChange={mudarPessoa(i, 'nome')}
                maxLength={200}
              />
              <input
                aria-label={`Cargo da pessoa ${i + 1}`}
                placeholder="Cargo"
                value={p.cargo}
                onChange={mudarPessoa(i, 'cargo')}
                maxLength={120}
              />
              <input
                aria-label={`E-mail da pessoa ${i + 1}`}
                type="email"
                placeholder="E-mail"
                value={p.email}
                onChange={mudarPessoa(i, 'email')}
              />
              <input
                aria-label={`Telefone da pessoa ${i + 1}`}
                inputMode="tel"
                placeholder="Telefone"
                value={p.telefone}
                onChange={mudarPessoa(i, 'telefone')}
                maxLength={40}
              />
              <button
                type="button"
                className="formcli__tirar"
                onClick={() => tirarPessoa(i)}
                aria-label={`Tirar ${p.nome || 'esta pessoa'}`}
                title="Tirar"
              >
                ×
              </button>
              {form.unidades.length > 0 && (
                <div className="formcli__pessoa-unidade">
                  <span>Unidade</span>
                  <Seletor
                    largo
                    valor={p.unidade}
                    aoMudar={mudarPessoa(i, 'unidade')}
                    opcoes={opcoesDeUnidade}
                    aria-label={`Unidade de ${p.nome || `pessoa ${i + 1}`}`}
                  />
                </div>
              )}
              {erros[`pessoa${i}`] && (
                <span className="campo__nota campo__nota--erro formcli__pessoa-erro" role="alert">
                  {erros[`pessoa${i}`]}
                </span>
              )}
            </div>
          ))}
          <button type="button" className="formcli__mais" onClick={novaPessoa}>
            + Adicionar pessoa
          </button>
        </fieldset>

        {/* Os numeros que saem sozinhos: os negocios do Comercial e as notas
            das obras avaliadas. Nao se digita — mudam quando um negocio e
            ganho ou uma obra e avaliada. */}
        {!modoUnidade && (
          <div className="formcli__resumo">
            <p className="formcli__resumo-titulo">Calculado pelo sistema</p>
            <dl>
              <div>
                <dt>Negócios fechados</dt>
                <dd>{resumo?.ganhos ?? 0}</dd>
              </div>
              <div>
                <dt>Negócios em aberto</dt>
                <dd>{resumo?.abertos ?? 0}</dd>
              </div>
              <div>
                <dt>Ticket médio</dt>
                <dd>{resumo?.ticketMedio ? valorCurto(resumo.ticketMedio) : '—'}</dd>
              </div>
              <div>
                <dt>Nota de satisfação média</dt>
                <dd>{nota?.media !== undefined && nota?.media !== null ? String(nota.media).replace('.', ',') : '—'}</dd>
              </div>
            </dl>
          </div>
        )}

        <footer className="formobra__acoes">
          <Button type="submit">
            {cliente ? 'Salvar alterações' : modoUnidade ? 'Cadastrar unidade' : 'Cadastrar cliente'}
          </Button>
        </footer>
      </form>

      {/* O header so existe para CLIENTE: e a faixa que abre a tela da
          obra. Colaborador nao tem — a foto dele nunca abre tela
          nenhuma —, e por isso o editor dele vem sem este painel. */}
      <EditorImagem
        aberto={Boolean(ajustando)}
        imagem={ajustando?.imagem}
        nome={form.nome}
        comHeader
        /* imagem nova comeca centralizada; reenquadrar volta de onde parou */
        recorteInicial={ajustando?.nova ? null : form.recorteLogo}
        recorteCapaInicial={ajustando?.nova ? null : form.recorteCapa}
        aoConfirmar={aplicarRecorte}
        aoFechar={() => setAjustando(null)}
      />
    </Modal>
  )
}

/**
 * Uma pergunta de uma resposta so, em caixinhas: marcar uma desmarca a
 * outra, e marcar de novo a que ja estava volta a "sem resposta" (null).
 */
function Pergunta({ rotulo, opcoes, valor, aoMudar }) {
  return (
    <div className="formcli__alimentacao" role="group" aria-label={rotulo}>
      <span className="campo__rotulo">{rotulo}</span>
      {opcoes.map((opcao) => (
        <label key={opcao.rotulo} className="formcli__fixar">
          <input
            type="checkbox"
            checked={valor === opcao.valor}
            onChange={(e) => aoMudar(e.target.checked ? opcao.valor : null)}
          />
          <span>{opcao.rotulo}</span>
        </label>
      ))}
    </div>
  )
}

/**
 * O endereco — do cliente ou de uma unidade: o pais, o CEP, a rua, o
 * bairro, o estado e a cidade.
 *
 * No Brasil o CEP preenche o resto (ViaCEP) e as listas vem do IBGE;
 * fora dele o codigo postal e livre e as listas vem da CountriesNow. A
 * lista que nao vem (API fora, pais sem estados) vira campo livre — o
 * cadastro nunca fica preso. O que estava gravado e nao esta na lista
 * entra nela, para nao sumir da tela.
 *
 * `aoMudar` recebe so o que mudou: { cidade: 'Miami' }.
 */
function CamposEndereco({ valor, aoMudar, erros = {} }) {
  const brasil = ehBrasil(valor.pais)
  /* null = carregando; [] = sem lista */
  const [estados, setEstados] = useState(null)
  const [cidades, setCidades] = useState(null)
  const [buscandoCEP, setBuscandoCEP] = useState(false)
  const [avisoCEP, setAvisoCEP] = useState('')

  useEffect(() => {
    let valido = true
    setEstados(estadosCarregados(valor.pais) ?? null)
    listarEstados(valor.pais)
      .then((lista) => valido && setEstados(lista))
      .catch(() => valido && setEstados([]))
    return () => {
      valido = false
    }
  }, [valor.pais])

  /* as cidades acompanham o estado escolhido */
  useEffect(() => {
    if (!valor.estado) {
      setCidades([])
      return undefined
    }
    let valido = true
    setCidades(null)
    listarCidades(valor.pais, valor.estado)
      .then((lista) => valido && setCidades(lista))
      .catch(() => valido && setCidades([]))
    return () => {
      valido = false
    }
  }, [valor.pais, valor.estado])

  const mudar = (campo) => (evento) => aoMudar({ [campo]: evento?.target ? evento.target.value : evento })

  /* trocar o pais leva o estado, a cidade e o CEP: nenhum deles vale no outro */
  const mudarPais = (evento) => {
    if (evento.target.value === valor.pais) return
    setAvisoCEP('')
    aoMudar({ pais: evento.target.value, estado: '', cidade: '', cep: '' })
  }

  /* trocar o estado na mao invalida a cidade que estava escolhida */
  const mudarEstado = (evento) => aoMudar({ estado: evento.target.value, cidade: '' })

  const mudarCEP = async (evento) => {
    if (!brasil) {
      aoMudar({ cep: evento.target.value })
      return
    }
    const formatado = formatarCEP(evento.target.value)
    aoMudar({ cep: formatado })
    setAvisoCEP('')
    const digitos = formatado.replace(/\D/g, '')
    if (digitos.length !== 8) return
    setBuscandoCEP(true)
    try {
      const achado = await buscarCEP(digitos)
      if (!achado) {
        setAvisoCEP('CEP não encontrado — preencha o endereço manualmente.')
        return
      }
      /* o CEP manda no endereco inteiro: assim cidade e estado nunca
         ficam contradizendo o CEP digitado */
      aoMudar(achado)
      setAvisoCEP('Endereço preenchido pelo CEP.')
    } catch {
      setAvisoCEP('Não foi possível consultar o CEP agora.')
    } finally {
      setBuscandoCEP(false)
    }
  }

  /* a lista com o que estava gravado, mesmo que ela nao o tenha */
  const comOAtual = (opcoes, atual) =>
    !atual || opcoes.some((o) => o.valor === atual) ? opcoes : [{ valor: atual, rotulo: atual }, ...opcoes]

  const temEstados = estados === null || estados.length > 0
  return (
    <>
      <CampoSelecao rotulo="País" value={valor.pais} onChange={mudarPais} opcoes={opcoesDePaises()} />

      <CampoTexto
        rotulo={brasil ? 'CEP' : 'Código postal'}
        inputMode={brasil ? 'numeric' : undefined}
        placeholder={brasil ? '00000-000' : 'Código postal'}
        maxLength={brasil ? undefined : 12}
        value={valor.cep}
        onChange={mudarCEP}
        dica={buscandoCEP ? 'Consultando...' : avisoCEP || undefined}
      />

      <CampoTexto rotulo="Endereço" placeholder="Rua e número" value={valor.endereco} onChange={mudar('endereco')} />

      <CampoTexto rotulo="Bairro" placeholder="Bairro" value={valor.bairro} onChange={mudar('bairro')} />

      {temEstados ? (
        <CampoSelecao
          rotulo="Estado"
          value={valor.estado}
          onChange={mudarEstado}
          erro={erros.estado}
          vazio={estados === null ? 'Carregando...' : 'Escolha o estado...'}
          opcoes={comOAtual(estados ?? [], valor.estado)}
        />
      ) : (
        <CampoTexto
          rotulo="Estado"
          placeholder={brasil ? 'UF (ex.: SP)' : 'Estado ou província'}
          maxLength={brasil ? 2 : 80}
          value={valor.estado}
          onChange={mudar('estado')}
          erro={erros.estado}
        />
      )}

      {/* sem lista (API fora, ou ela nao conhece o estado), vira campo livre */}
      {cidades?.length > 0 ? (
        <CampoSelecao
          rotulo="Cidade"
          value={valor.cidade}
          onChange={mudar('cidade')}
          erro={erros.cidade}
          vazio="Escolha a cidade..."
          opcoes={comOAtual(
            cidades.map((c) => ({ valor: c, rotulo: c })),
            valor.cidade,
          )}
        />
      ) : (
        <CampoTexto
          rotulo="Cidade"
          placeholder={cidades === null ? 'Carregando cidades...' : !valor.estado && temEstados ? 'Escolha o estado antes' : 'Cidade'}
          value={valor.cidade}
          onChange={mudar('cidade')}
          erro={erros.cidade}
        />
      )}
    </>
  )
}

/**
 * Uma unidade no cadastro. Fechada, "Unidade 1", o nome dela
 * ("Anápolis") e onde fica; aberta, o nome (o lugar, que acompanha a
 * cidade) e o endereço (CamposEndereco). O erro fica a vista mesmo com
 * ela fechada.
 */
function CampoUnidade({ ordem, unidade, nomeDoCliente, erro, obras, aberta, aoAlternar, aoMudar, aoTirar }) {
  const mudar = (campo) => (evento) => aoMudar({ [campo]: evento?.target ? evento.target.value : evento })

  const curto = unidade.unidade.trim()
  const onde = localDoEndereco(unidade)
  const id = `formcli-unidade-${unidade.chave}`
  return (
    <div className={`formcli__unidade ${erro ? 'has-erro' : ''}`.trim()} data-aberta={aberta}>
      <div className="formcli__unidtopo">
        <button type="button" className="formcli__unidabrir" onClick={aoAlternar} aria-expanded={aberta} aria-controls={id}>
          <strong>Unidade {ordem}</strong>
          <span className="formcli__unidnome">
            {curto ? <b>{curto}</b> : 'Dê um nome à unidade'}
            {onde && onde !== curto && <span className="formcli__unidonde">{onde}</span>}
          </span>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <button
          type="button"
          className="formcli__tirar"
          onClick={aoTirar}
          disabled={obras > 0}
          aria-label={`Tirar a unidade ${curto || ordem}`}
          title={
            obras > 0
              ? `Tem ${obras} obra${obras === 1 ? '' : 's'}: troque o cliente delas antes de tirar a unidade`
              : 'Tirar a unidade'
          }
        >
          ×
        </button>
      </div>
      <div className="formcli__unidcorpo" id={id}>
        <div className="formcli__unidcorpo-int">
          <p className="formcli__unidlista">
            Nas listas: <b>{curto ? nomeDaUnidade(nomeDoCliente || 'Cliente', curto) : '—'}</b>
          </p>
          <div className="formcli__unidcampos">
            <CampoTexto
              rotulo="Nome da unidade"
              placeholder="Ex.: Anápolis"
              value={unidade.unidade}
              onChange={mudar('unidade')}
              maxLength={UNIDADE_MAXIMA}
            />
            <CamposEndereco valor={unidade} aoMudar={aoMudar} />
          </div>
        </div>
      </div>
      {erro && (
        <span className="campo__nota campo__nota--erro formcli__unidaerro" role="alert">
          {erro}
        </span>
      )}
    </div>
  )
}
