import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, Eye, EyeOff, FileText, Hourglass, Infinity as SemFim, Pencil, Plus } from 'lucide-react'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { CampoArea, CampoArquivo, CampoDinheiro, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { Busca, Cartoes, Erro, Selo, Tela, emOpcoes, useCarregar, useEnvio, usePessoas } from '@/components/Quadro/Quadro'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import { simples } from '@/domain/demandas'
import {
  ACEITA_LICENCA,
  LIMITE_ARQUIVO_LICENCA,
  PERIODICIDADES,
  TIPOS_LICENCA,
  TIPO_LICENCA_POR_ID,
  VALIDADES,
  VALIDADE_POR_ID,
  diasParaVencer,
  validadeDe,
} from '@/domain/licencas'
import { dataBR, reais } from '@/utils/formato'
import {
  carregarLicencas,
  enderecoDoArquivo,
  enviarArquivoDaLicenca,
  excluirArquivoDaLicenca,
  excluirLicenca,
  salvarLicenca,
  verSenhaDaLicenca,
} from '@/services/tecnologiaService'

/* ============================================================
   LICENCAS (/app/excelencia/licencas), em Tecnologia e Segurança.
   Atualizacao 93.

   Um cadastro para tudo que a empresa assina, compra ou acessa: programa,
   site com login e senha, documento, PDF ou link. `licencas_editar`
   cadastra; a senha so aparece para `licencas_senhas`, pedida na hora, e
   cada vez que alguem ve fica no historico.
   ============================================================ */

const ICONES = { valida: CheckCircle2, vencendo: Hourglass, vencida: AlertTriangle, sem_prazo: SemFim }

const quandoVence = (licenca, hoje) => {
  const dias = diasParaVencer(licenca.vencimento, hoje)
  if (dias === 0) return 'Vence hoje'
  if (dias < 0) return `Venceu em ${dataBR(licenca.vencimento)}`
  return `Vence em ${dataBR(licenca.vencimento)}${dias <= 30 ? ` (${dias} dia${dias === 1 ? '' : 's'})` : ''}`
}

export default function Licencas() {
  const { dados, erro, ler } = useCarregar(carregarLicencas)
  const [validade, setValidade] = useState('')
  const [tipo, setTipo] = useState('')
  const [busca, setBusca] = useState('')
  const [editando, setEditando] = useState(null) // {} = nova
  const pode = dados?.pode ?? {}
  useAcoesDoMais([pode.editar && { id: 'licenca', rotulo: 'Nova licença', aoClicar: () => setEditando({}) }])

  const filtradas = useMemo(() => {
    const termos = simples(busca).split(/\s+/).filter(Boolean)
    return (dados?.licencas ?? []).filter((l) => {
      const texto = simples([l.nome, l.fornecedor, l.numero, l.url, l.login, l.responsavel, l.observacao].join(' '))
      return (!tipo || l.tipo === tipo) && termos.every((t) => texto.includes(t))
    })
  }, [dados, busca, tipo])
  const visiveis = filtradas.filter((l) => !validade || validadeDe(l.vencimento, dados.hoje) === validade)

  return (
    <Tela
      titulo="Licenças"
      lead="Tecnologia e Segurança"
      dados={dados}
      erro={erro}
      acoes={
        pode.editar && (
          <button type="button" className="acao acao--padrao" onClick={() => setEditando({})}>
            <Plus size={16} aria-hidden="true" />
            <span>Nova licença</span>
          </button>
        )
      }
    >
      {dados && (
        <>
          <Cartoes
            itens={VALIDADES.map((v) => ({
              ...v,
              Icone: ICONES[v.id],
              total: filtradas.filter((l) => validadeDe(l.vencimento, dados.hoje) === v.id).length,
            }))}
            atual={validade}
            aoEscolher={setValidade}
          />
          <div className="quadro__filtros">
            <Busca valor={busca} aoMudar={setBusca} rotulo="Pesquisar licença..." />
            <CampoSelecao
              aria-label="Tipo"
              vazio="Todos os tipos"
              opcoes={[{ valor: '', rotulo: 'Todos os tipos' }, ...emOpcoes(TIPOS_LICENCA)]}
              value={tipo}
              onChange={(e) => setTipo(e.target.value)}
            />
          </div>
          {visiveis.length === 0 ? (
            <p className="dvazio">
              {dados.licencas.length ? 'Nenhuma licença com esses filtros.' : 'Nenhuma licença cadastrada ainda.'}
            </p>
          ) : (
            <ul className="quadro__grade">
              {visiveis.map((l) => (
                <li key={l.id}>
                  <Cartao licenca={l} hoje={dados.hoje} pode={pode} aoEditar={() => setEditando(l)} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {editando && <ModalLicenca licenca={editando.id ? editando : null} aoMudar={ler} aoFechar={() => setEditando(null)} />}
    </Tela>
  )
}

function Cartao({ licenca: l, hoje, pode, aoEditar }) {
  const validade = VALIDADE_POR_ID[validadeDe(l.vencimento, hoje)]
  return (
    <article className="qcartao">
      <div className="qcartao__topo">
        <strong className="qcartao__titulo">{l.nome}</strong>
        <Selo tom={validade.tom}>{validade.id === 'vencendo' ? 'Vencendo' : validade.id === 'vencida' ? 'Vencida' : validade.rotulo}</Selo>
      </div>
      <div className="qcartao__meta">
        <span>{TIPO_LICENCA_POR_ID[l.tipo]?.rotulo}</span>
        {l.fornecedor && <span>{l.fornecedor}</span>}
        {l.vencimento && <span>{quandoVence(l, hoje)}</span>}
        {l.quantidade !== null && <span>{l.quantidade} {l.quantidade === 1 ? 'uso' : 'usos'}</span>}
        {l.valorCentavos !== null && (
          <span>
            {reais(l.valorCentavos / 100)}
            {l.periodicidade === 'mensal' ? ' por mês' : l.periodicidade === 'anual' ? ' por ano' : ''}
          </span>
        )}
        {l.responsavel && <span>Responsável: {l.responsavel}</span>}
        {l.numero && <span>Nº ou chave: {l.numero}</span>}
        {l.login && <span>Login: {l.login}</span>}
      </div>
      {l.temSenha && <Senha licenca={l} pode={pode.senhas} />}
      {l.observacao && <p className="qcartao__texto">{l.observacao}</p>}
      <div className="qcartao__rodape">
        {l.url && (
          <a className="acao acao--fraca" href={l.url} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={15} aria-hidden="true" />
            Abrir site
          </a>
        )}
        {l.arquivo && (
          <a className="acao acao--fraca" href={enderecoDoArquivo(l.id)} target="_blank" rel="noopener noreferrer" title={l.arquivo.nome}>
            <FileText size={15} aria-hidden="true" />
            Ver arquivo
          </a>
        )}
        {pode.editar && (
          <button type="button" className="acao acao--fraca" onClick={aoEditar}>
            <Pencil size={15} aria-hidden="true" />
            Editar
          </button>
        )}
      </div>
    </article>
  )
}

/** A senha: escondida ate pedir, e some sozinha depois de 30 segundos. */
function Senha({ licenca, pode }) {
  const [senha, setSenha] = useState(null)
  const [copiada, setCopiada] = useState(false)
  const { enviando, erro, enviar } = useEnvio()
  if (!pode) return <div className="qcartao__meta">Senha guardada (seu acesso não permite ver)</div>
  const ver = () =>
    enviar(async () => {
      setSenha(await verSenhaDaLicenca(licenca.id))
      setCopiada(false)
      setTimeout(() => setSenha(null), 30_000)
    })
  return (
    <div className="qcartao__meta">
      <span>Senha: {senha ?? '••••••••'}</span>
      <button type="button" className="dlink" disabled={enviando} onClick={() => (senha === null ? ver() : setSenha(null))}>
        {senha === null ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}
        {senha === null ? 'Ver senha' : 'Esconder'}
      </button>
      {senha !== null && (
        <button type="button" className="dlink" onClick={() => navigator.clipboard?.writeText(senha).then(() => setCopiada(true)).catch(() => {})}>
          <Copy size={14} aria-hidden="true" />
          {copiada ? 'Copiada' : 'Copiar'}
        </button>
      )}
      <Erro>{erro}</Erro>
    </div>
  )
}

const NOVA = {
  nome: '', tipo: 'software', fornecedor: '', numero: '', url: '', login: '', responsavelId: '', inicio: '', vencimento: '',
  valorCentavos: null, periodicidade: '', quantidade: '', observacao: '',
}

function ModalLicenca({ licenca, aoMudar, aoFechar }) {
  const pessoas = usePessoas()
  const [form, setForm] = useState(() => ({ ...NOVA, ...licenca, quantidade: licenca?.quantidade ?? '' }))
  /* undefined = a senha guardada fica como esta */
  const [senha, setSenha] = useState(licenca?.temSenha ? undefined : '')
  const [novo, setNovo] = useState(null)
  const [tirouArquivo, setTirouArquivo] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  /* criada, mas o arquivo falhou: salvar de novo continua nela */
  const [idSalvo, setIdSalvo] = useState(licenca?.id ?? null)
  const [recado, setRecado] = useState('')
  const { enviando, erro, enviar } = useEnvio()
  const mudar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e?.target ? e.target.value : (e ?? '') }))

  const escolher = (arquivo) => {
    if (arquivo && arquivo.size > LIMITE_ARQUIVO_LICENCA) return setRecado('O arquivo passa de 10 MB.')
    setRecado('')
    setNovo(arquivo ?? null)
    return undefined
  }
  const salvar = (e) => {
    e.preventDefault()
    enviar(async () => {
      const campos = Object.fromEntries(Object.keys(NOVA).map((c) => [c, form[c]]))
      const salva = await salvarLicenca(idSalvo, { ...campos, ...(senha === undefined ? {} : { senha }) })
      setIdSalvo(salva.id)
      if (novo) await enviarArquivoDaLicenca(salva.id, novo)
      else if (tirouArquivo && salva.arquivo) await excluirArquivoDaLicenca(salva.id)
      await aoMudar()
      aoFechar()
    })
  }
  const guardado = licenca?.arquivo && !tirouArquivo ? licenca.arquivo : null

  return (
    <Modal aberto aoFechar={aoFechar} titulo={licenca ? 'Editar licença' : 'Nova licença'} largura={680}>
      <form className="quadro-form" onSubmit={salvar} noValidate autoComplete="off">
        <div className="quadro-form__dupla">
          <CampoTexto rotulo="Nome" value={form.nome} onChange={mudar('nome')} maxLength={150} placeholder="Microsoft 365, AutoCAD, alvará..." />
          <CampoSelecao rotulo="Tipo" opcoes={emOpcoes(TIPOS_LICENCA)} value={form.tipo} onChange={mudar('tipo')} />
          <CampoTexto rotulo="Fornecedor ou órgão" value={form.fornecedor} onChange={mudar('fornecedor')} maxLength={150} />
          <CampoTexto rotulo="Número ou chave da licença" value={form.numero} onChange={mudar('numero')} maxLength={300} />
          <CampoData rotulo="Início" valor={form.inicio} aoMudar={mudar('inicio')} vazio="Sem data" />
          <CampoData rotulo="Vencimento" valor={form.vencimento} aoMudar={mudar('vencimento')} vazio="Sem vencimento" />
        </div>
        {(form.inicio || form.vencimento) && (
          <button type="button" className="dlink" onClick={() => setForm((f) => ({ ...f, inicio: '', vencimento: '' }))}>
            Limpar as datas
          </button>
        )}
        <CampoTexto rotulo="Endereço do site ou link" type="url" value={form.url} onChange={mudar('url')} maxLength={1000} placeholder="https://" />
        <div className="quadro-form__dupla">
          <CampoTexto rotulo="Login" value={form.login} onChange={mudar('login')} maxLength={200} autoComplete="off" />
          {senha === undefined ? (
            <CampoTexto rotulo="Senha" value="••••••••" readOnly onFocus={() => setSenha('')} dica="Clique para trocar. Sem mexer, fica a que está guardada." />
          ) : (
            <CampoTexto
              rotulo="Senha"
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              maxLength={500}
              autoComplete="new-password"
              dica={licenca?.temSenha ? 'Salvar vazio apaga a senha guardada.' : 'Fica criptografada no banco.'}
            />
          )}
          <CampoDinheiro rotulo="Valor" centavos={form.valorCentavos} aoMudar={(v) => setForm((f) => ({ ...f, valorCentavos: v }))} />
          <CampoSelecao
            rotulo="Pagamento"
            vazio="Não informado"
            opcoes={[{ valor: '', rotulo: 'Não informado' }, ...emOpcoes(PERIODICIDADES)]}
            value={form.periodicidade}
            onChange={mudar('periodicidade')}
          />
          <CampoTexto
            rotulo="Quantidade de usos"
            inputMode="numeric"
            value={form.quantidade}
            onChange={(e) => setForm((f) => ({ ...f, quantidade: e.target.value.replace(/\D/g, '').slice(0, 7) }))}
          />
          <CampoSelecao
            rotulo="Responsável"
            vazio="Ninguém"
            opcoes={[{ valor: '', rotulo: 'Ninguém' }, ...pessoas]}
            busca="Procurar colaborador"
            value={form.responsavelId}
            onChange={mudar('responsavelId')}
          />
        </div>
        <CampoArquivo
          rotulo="Arquivo (PDF, imagem, Word, Excel ou TXT, até 10 MB)"
          arquivo={novo ? { nome: novo.name, tamanho: novo.size } : guardado}
          aoEscolher={escolher}
          aoRemover={() => (novo ? setNovo(null) : setTirouArquivo(true))}
          aceita={ACEITA_LICENCA}
          ocupado={enviando}
        />
        <CampoArea rotulo="Observações" value={form.observacao} onChange={mudar('observacao')} maxLength={2000} linhas={2} />
        <Erro>{recado || erro}</Erro>
        <footer className="quadro-form__rodape">
          {licenca && (
            <button type="button" className="acao acao--fraca quadro-form__esquerda" onClick={() => setExcluindo(true)}>
              Excluir
            </button>
          )}
          <Button type="submit" loading={enviando} disabled={!form.nome.trim()}>
            Salvar
          </Button>
        </footer>
      </form>
      <Confirma
        aberto={excluindo}
        nivel={1}
        titulo="Excluir a licença"
        mensagem={`"${licenca?.nome}" sai da lista, com a senha e o arquivo. Não dá para desfazer.`}
        rotuloConfirmar="Excluir"
        aoConfirmar={() =>
          enviar(async () => {
            await excluirLicenca(licenca.id)
            await aoMudar()
            aoFechar()
          })
        }
        aoFechar={() => setExcluindo(false)}
      />
    </Modal>
  )
}
