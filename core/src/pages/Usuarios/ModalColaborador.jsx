import { useEffect, useRef, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Avatar from '@/components/Avatar/Avatar'
import EditorImagem from '@/components/EditorImagem/EditorImagem'
import { CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { podeEditarCpf } from '@/domain/obras'
import { PESSOAIS, TODAS } from '@/domain/permissoes'
import { REGIMES, formatarRG, limparRG, rgValido } from '@/domain/colaborador'
import { carregarFotoOriginal, gerarSenhaProvisoria, levarParaPlanilha } from '@/services/equipeService'
import { validateCPF, validateEmail } from '@/services/authService'
import { formatarCPF, formatarTelefone, soDigitos } from '@/utils/formato'
import { prepararImagem } from '@/utils/imagem'
import ModalEmpresas from './ModalEmpresas'
import './ModalColaborador.css'

/* a imagem inteira e guardada maior que o avatar recortado: e dela que
   o editor parte quando alguem reenquadra a foto depois */
const LADO_ORIGINAL = 1024

const VAZIO = {
  nome: '',
  nascimento: '',
  cpf: '',
  rg: '',
  empresaId: '',
  regime: '',
  email: '',
  cargo: '',
  cargoTituloId: '',
  telefone: '',
  foto: null,
  fotoOriginal: null,
  recorteFoto: null,
}

/**
 * Cadastro do colaborador.
 *
 * SETOR e CARGO sao coisas diferentes aqui, e a confusao entre os dois
 * custa caro:
 *
 *   SETOR — Comercial, Excelência, GQ. E o que decide TUDO o que a
 *           pessoa pode fazer no sistema, quais checks ela marca e que
 *           avisos chegam para ela. Obrigatorio, e escolhido de uma
 *           lista (`form.cargo`, que e a chave do setor no banco).
 *   CARGO — "Analista de Qualidade", "Coordenador de Obras". E o titulo
 *           dela dentro do setor. Sai do cadastro de Cargos, e opcional
 *           e nao muda nenhuma permissao — dois analistas e um
 *           coordenador do mesmo setor podem exatamente as mesmas
 *           coisas. ATRIBUIR um cargo, porem, pede permissao propria
 *           (`editar_cargo_titulo`): sem ela o campo fica travado.
 *
 * CADASTRO NOVO: basta o e-mail e o setor. O formulario abre curto, so
 * com esses dois, o cargo, a empresa e o regime (que a pessoa nao tem como
 * dizer); nome, nascimento, CPF e RG a propria pessoa completa em
 * Configuracoes. Quem quiser preencher na hora abre o resto em "Preencher
 * os dados da pessoa agora".
 *
 * Quem e cadastrado entra sozinho na planilha de colaboradores do Excel, no
 * lugar dele da ordem alfabetica (server/planilhaColaboradores.js). Na
 * edicao, a linha de baixo do formulario diz se a pessoa ja esta la.
 *
 * Quem nao tem e-mail corporativo entra pelo CPF: sem e-mail, nome e CPF
 * voltam a ser obrigatorios.
 *
 * Na EDICAO, o CPF dos outros so muda com a permissao "Incluir / editar /
 * excluir CPF" (e para a diretoria, que ja podia). Quem tem pode tirar o
 * CPF de quem tem e-mail; sem e-mail, e por ele que a pessoa entra. A
 * API confere o mesmo. (O proprio CPF cada um preenche em Configuracoes.)
 *
 * `usuarioLogado` e quem esta mexendo — e dele que sai a permissao.
 */
export default function ModalColaborador({
  aberto,
  colaborador = null,
  usuarioLogado = null,
  aoFechar,
  aoSalvar,
}) {
  const { cargos, titulos, empresas, pode } = useDados()
  const entradaFoto = useRef(null)
  /* a imagem que o editor de enquadramento esta ajustando; null = fechado */
  const [ajustando, setAjustando] = useState(null)
  /* a foto so vai junto na gravacao quando alguem mexeu nela: a imagem
     inteira nao vem na carga, e manda-la vazia apagaria o original de
     quem so veio corrigir o telefone */
  const [fotoMexida, setFotoMexida] = useState(false)

  const [form, setForm] = useState(VAZIO)
  const [erros, setErros] = useState({})
  const [salvando, setSalvando] = useState(false)

  /* a senha provisoria nova: aparece uma vez, aqui, para ser passada */
  const [pedindoSenha, setPedindoSenha] = useState(false)
  const [senhaNova, setSenhaNova] = useState('')

  const editando = Boolean(colaborador)
  const outraPessoa = editando && String(colaborador.id) !== String(usuarioLogado?.id)
  const cpfLiberado = podeEditarCpf(usuarioLogado, pode)
  const podeCargo = pode('editar_cargo_titulo')
  /* o RG, a empresa e o regime (atualizacao 75): em banco sem as colunas a
     pessoa vem sem eles, e os campos nao aparecem */
  const temContrato = !editando || colaborador.rg !== undefined
  const [vendoEmpresas, setVendoEmpresas] = useState(false)
  /* a pessoa na planilha do Excel: 'gravada', 'pendente' ou null */
  const [planilha, setPlanilha] = useState(null)
  const [levando, setLevando] = useState(false)
  /* as permissoes da PESSOA (atualizacao 53): quadro de avisos e agenda da
     pagina inicial. So quem tem acesso total marca, e so na edicao (com o
     banco ja com a coluna: a lista vem como array) */
  const marcaPessoais =
    editando && Boolean(usuarioLogado?.acessoTotal) && Array.isArray(colaborador?.permissoesPessoais)
  /* cadastro novo abre so com e-mail, setor e cargo; o resto e opcional */
  const [maisDados, setMaisDados] = useState(false)
  const curto = !editando && !maisDados

  useEffect(() => {
    if (!aberto) return
    setForm(
      colaborador
        ? {
            ...VAZIO,
            ...colaborador,
            cpf: formatarCPF(colaborador.cpf ?? ''),
            telefone: formatarTelefone(colaborador.telefone ?? ''),
            nascimento: colaborador.nascimento ?? '',
            cargoTituloId: colaborador.cargoTituloId ?? '',
            rg: formatarRG(colaborador.rg ?? ''),
            empresaId: colaborador.empresaId ?? '',
            regime: colaborador.regime ?? '',
          }
        : VAZIO,
    )
    setErros({})
    setAjustando(null)
    setFotoMexida(false)
    setMaisDados(false)
    setSenhaNova('')
    setVendoEmpresas(false)
    setPlanilha(colaborador?.planilha ?? null)
  }, [aberto, colaborador])

  const mudar = (campo) => (evento) => {
    const bruto = evento?.target ? evento.target.value : evento
    const valor =
      campo === 'cpf'
        ? formatarCPF(bruto)
        : campo === 'telefone'
          ? formatarTelefone(bruto)
          : campo === 'rg'
            ? formatarRG(bruto)
            : bruto
    setForm((atual) => ({ ...atual, [campo]: valor }))
    setErros((atual) => ({ ...atual, [campo]: undefined }))
  }

  /* escolher o arquivo NAO grava a foto: abre o editor de
     enquadramento. Sair de la e que grava o recorte. */
  const escolherFoto = async (evento) => {
    const arquivo = evento.target.files?.[0]
    evento.target.value = ''
    if (!arquivo) return
    try {
      setErros((atual) => ({ ...atual, geral: undefined }))
      setAjustando({ imagem: await prepararImagem(arquivo, { lado: LADO_ORIGINAL }), nova: true })
    } catch (e) {
      setErros((atual) => ({ ...atual, geral: e.message }))
    }
  }

  /* Reenquadrar parte da imagem INTEIRA, e nao do avatar ja recortado:
     senao cada ajuste recortaria o recorte anterior.

     Ela nao vem na carga da equipe (pesada demais para viajar por
     pessoa em toda leitura), entao e buscada aqui, no clique. Cadastro
     antigo nao tem original guardado — a API devolve a propria foto,
     que e o melhor que existe ali. */
  const reenquadrar = async () => {
    try {
      const origem = form.fotoOriginal ?? (colaborador ? await carregarFotoOriginal(colaborador.id) : form.foto)
      if (origem) setAjustando({ imagem: origem, nova: false })
    } catch (e) {
      setErros((atual) => ({ ...atual, geral: e.message }))
    }
  }

  /* o que se confirma aqui e o CARGO: e ele que decide o que a pessoa
     nova vai poder fazer no sistema desde o primeiro acesso */
  const [conferindo, setConferindo] = useState(null)

  const enviar = (evento) => {
    evento.preventDefault()

    const novos = {}
    const temEmail = Boolean(form.email.trim())
    const cpf = soDigitos(form.cpf)
    /* o CPF so conta aqui quando pode mudar: no cadastro, sempre; na
       edicao, so com a permissao do CPF (sem ela o campo fica travado) */
    const mexeCpf = !editando || cpfLiberado

    if (!form.cargo) novos.cargo = 'Escolha o setor.'

    if (!editando) {
      /* cadastro novo: o e-mail basta. Sem ele a pessoa so entra pelo
         CPF — ai nome e CPF passam a ser obrigatorios. */
      if (!temEmail && curto) novos.email = 'Informe o e-mail.'
      if (!temEmail && !curto) {
        if (!form.nome.trim()) novos.nome = 'Sem e-mail, informe o nome completo.'
        if (!cpf) novos.cpf = 'Sem e-mail, informe o CPF — é por ele que a pessoa entra.'
      }
    } else {
      if (!form.nome.trim()) novos.nome = 'Informe o nome completo.'
      // tirar o CPF so de quem tem e-mail: sem os dois, a pessoa nao entra
      if (mexeCpf && !cpf && colaborador?.cpf && !temEmail) {
        novos.cpf = 'Sem e-mail, o CPF não pode ficar vazio — é por ele que a pessoa entra.'
      }
    }
    if (mexeCpf && cpf && !validateCPF(form.cpf)) novos.cpf = 'CPF inválido.'
    if (!rgValido(form.rg)) novos.rg = 'RG inválido.'

    /* E-mail e telefone, quando preenchidos, precisam ser validos: o
       que a validacao deve pegar e o dedo trocado, nao a ausencia. */
    if (temEmail && !validateEmail(form.email)) novos.email = 'E-mail inválido.'
    if (form.telefone.trim() && soDigitos(form.telefone).length < 10) {
      novos.telefone = 'Informe o DDD e o número.'
    }

    if (Object.keys(novos).length > 0) {
      setErros(novos)
      return
    }

    const campos = {
      nome: form.nome.trim(),
      email: form.email.trim(),
      telefone: soDigitos(form.telefone),
      nascimento: form.nascimento || null,
      cargo: form.cargo,
    }
    /* a foto so viaja quando alguem mexeu nela: a imagem inteira nao
       vem na carga, e manda-la vazia apagaria o original guardado */
    if (!editando || fotoMexida) {
      campos.foto = form.foto
      campos.fotoOriginal = form.fotoOriginal
      campos.recorteFoto = form.recorteFoto
    }
    /* o cargo so viaja para quem pode defini-lo: mandar o campo sem a
       permissao faria a API recusar a gravacao inteira */
    if (podeCargo) campos.cargoTituloId = form.cargoTituloId || ''
    /* o CPF so viaja quando mudou e pode mudar: sem a permissao, mandar
       o campo faria a API recusar a gravacao inteira. Vazio no cadastro =
       a pessoa preenche depois; vazio na edicao de quem tinha = tirar. */
    if (mexeCpf && cpf !== soDigitos(colaborador?.cpf ?? '') && (cpf || editando)) campos.cpf = cpf
    /* so o que mudou: o que a pessoa ja tinha nao vai de novo */
    if (temContrato) {
      const rg = limparRG(form.rg)
      if (rg !== limparRG(colaborador?.rg)) campos.rg = rg
      if (String(form.empresaId ?? '') !== String(colaborador?.empresaId ?? '')) campos.empresaId = form.empresaId ?? ''
      if ((form.regime ?? '') !== (colaborador?.regime ?? '')) campos.regime = form.regime ?? ''
    }
    /* as permissoes da PESSOA so viajam de quem pode marca-las */
    if (marcaPessoais) campos.permissoesPessoais = form.permissoesPessoais ?? []

    setConferindo(campos)
  }

  const levarAgora = async () => {
    setLevando(true)
    setErros((atual) => ({ ...atual, geral: undefined }))
    try {
      await levarParaPlanilha(colaborador.id)
      setPlanilha('gravada')
    } catch (e) {
      setPlanilha('pendente')
      setErros((atual) => ({ ...atual, geral: e.message }))
    } finally {
      setLevando(false)
    }
  }

  const gravar = async () => {
    if (!conferindo) return
    setSalvando(true)
    try {
      await aoSalvar(conferindo)
      setConferindo(null)
      aoFechar()
    } catch (e) {
      setErros({ geral: e.message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={editando ? 'Editar colaborador' : 'Adicionar colaborador'}
      largura={580}
    >
      <form className="formcolab" onSubmit={enviar} noValidate>
        {curto && (
          <p className="formcolab__dica">
            Basta o e-mail e o setor. Nome, data de nascimento, CPF e RG a própria pessoa completa na conta dela, no
            primeiro acesso.
          </p>
        )}

        {/* foto a esquerda, nome a direita — no cadastro curto, nada disso */}
        {!curto && (
          <div className="formcolab__cabeca">
            <button
              type="button"
              className="formcolab__foto"
              onClick={() => entradaFoto.current?.click()}
              title="Escolher foto de perfil"
            >
              <Avatar nome={form.nome || '?'} foto={form.foto} tamanho={74} />
              <span className="formcolab__trocar">{form.foto ? 'Trocar' : 'Foto'}</span>
            </button>
            <input
              ref={entradaFoto}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={escolherFoto}
              tabIndex={-1}
            />

            <div className="formcolab__nome">
              <CampoTexto
                rotulo={editando ? 'Nome completo *' : 'Nome completo'}
                placeholder="Nome e sobrenome"
                value={form.nome}
                onChange={mudar('nome')}
                erro={erros.nome}
              />
              {form.foto && (
                <span className="formcolab__fotoacoes">
                  <button type="button" className="formcolab__semfoto" onClick={reenquadrar}>
                    Ajustar enquadramento
                  </button>
                  <button
                    type="button"
                    className="formcolab__semfoto"
                    onClick={() => {
                      setForm((a) => ({ ...a, foto: null, fotoOriginal: null, recorteFoto: null }))
                      setFotoMexida(true)
                    }}
                  >
                    Remover foto
                  </button>
                </span>
              )}
            </div>
          </div>
        )}

        <div className="formcolab__grade">
          {!curto && (
            <CampoTexto
              rotulo="Data de nascimento"
              type="date"
              value={form.nascimento}
              onChange={mudar('nascimento')}
              erro={erros.nascimento}
            />
          )}

          {!curto && (
            <CampoTexto
              rotulo="CPF"
              inputMode="numeric"
              placeholder="000.000.000-00"
              value={form.cpf}
              onChange={mudar('cpf')}
              erro={erros.cpf}
              disabled={editando && !cpfLiberado}
            />
          )}

          {!curto && temContrato && (
            <CampoTexto
              rotulo="RG"
              placeholder="00.000.000-0"
              value={form.rg}
              onChange={mudar('rg')}
              erro={erros.rg}
              maxLength={18}
              autoComplete="off"
            />
          )}

          {!curto && (
            <CampoTexto
              rotulo="Telefone"
              inputMode="numeric"
              placeholder="(11) 90000-0000"
              value={form.telefone}
              onChange={mudar('telefone')}
              erro={erros.telefone}
            />
          )}

          {/* o e-mail ocupa a linha toda: e o campo que importa no cadastro
              curto, e o mais comprido no inteiro */}
          <CampoTexto
            rotulo={curto ? 'E-mail *' : 'E-mail'}
            type="email"
            placeholder="pessoa@empresa.com.br"
            value={form.email}
            onChange={mudar('email')}
            erro={erros.email}
            largo={curto || temContrato}
            autoFocus={curto}
          />

          {/* Setor e Cargo lado a lado, nesta ordem: o setor diz de que
              grupo a pessoa é (e é o que decide o que ela pode fazer);
              o cargo, o que ela é dentro dele. Só o setor tem cor. */}
          <CampoSelecao
            rotulo="Setor *"
            value={form.cargo}
            onChange={mudar('cargo')}
            erro={erros.cargo}
            vazio="Escolha o setor..."
            /* setor com acesso total so aparece para quem tem acesso
               total (a API recusa do mesmo jeito) — ou quando ja e o da
               pessoa, para o cadastro dela abrir com o setor certo */
            opcoes={cargos
              .filter((c) => !c.acessoTotal || usuarioLogado?.acessoTotal || c.chave === colaborador?.cargo)
              .map((c) => ({ valor: c.chave, rotulo: c.nome, cor: c.cor }))}
          />

          {/* CARGO: sai do cadastro de Cargos e não muda permissão
              nenhuma — mas ATRIBUIR um pede permissão própria, senão
              qualquer um se daria o cargo que quisesse. */}
          <CampoSelecao
            rotulo="Cargo"
            value={form.cargoTituloId ?? ''}
            onChange={mudar('cargoTituloId')}
            erro={erros.cargoTituloId}
            disabled={!podeCargo}
            vazio={
              !podeCargo
                ? 'Somente quem define cargos'
                : titulos.length === 0
                  ? 'Nenhum cargo cadastrado ainda'
                  : 'Sem cargo'
            }
            opcoes={titulos.map((t) => ({ valor: String(t.id), rotulo: t.nome }))}
          />

          {temContrato && (
            <div className="formcolab__empresa">
              <CampoSelecao
                rotulo="Empresa"
                value={form.empresaId ?? ''}
                onChange={mudar('empresaId')}
                erro={erros.empresaId}
                vazio={empresas.length === 0 ? 'Nenhuma empresa cadastrada' : 'Escolha a empresa...'}
                opcoes={empresas.map((e) => ({ valor: String(e.id), rotulo: e.nome }))}
              />
              <button type="button" className="formcolab__editarempresas" onClick={() => setVendoEmpresas(true)}>
                Editar lista
              </button>
            </div>
          )}

          {temContrato && (
            <CampoSelecao
              rotulo="Regime de contrato"
              value={form.regime ?? ''}
              onChange={mudar('regime')}
              erro={erros.regime}
              vazio="Escolha o regime..."
              opcoes={REGIMES.map((r) => ({ valor: r, rotulo: r }))}
            />
          )}
        </div>

        {curto && (
          <button type="button" className="formcolab__mais" onClick={() => setMaisDados(true)}>
            Preencher os dados da pessoa agora
          </button>
        )}

        {/* o quadro de avisos e a agenda da pagina inicial: de cada PESSOA,
            e nao do setor — so quem esta marcado aqui coloca informacoes */}
        {marcaPessoais && (
          <fieldset className="formcolab__pessoais">
            <legend>Página inicial</legend>
            {PESSOAIS.map((p) => (
              <label key={p.chave} className="formcolab__pessoal">
                <input
                  type="checkbox"
                  checked={(form.permissoesPessoais ?? []).includes(p.chave)}
                  onChange={(e) =>
                    setForm((atual) => {
                      const lista = new Set(atual.permissoesPessoais ?? [])
                      if (e.target.checked) lista.add(p.chave)
                      else lista.delete(p.chave)
                      return { ...atual, permissoesPessoais: PESSOAIS.map((x) => x.chave).filter((c) => lista.has(c)) }
                    })
                  }
                />
                <span>{p.rotulo}</span>
              </label>
            ))}
          </fieldset>
        )}

        {editando && temContrato && pode('editar_usuario') && (
          <p className="formcolab__planilha">
            {planilha === 'gravada'
              ? 'Na planilha de colaboradores (Excel).'
              : planilha === 'pendente'
                ? 'Na fila da planilha de colaboradores (Excel): entra sozinha na próxima tentativa.'
                : 'A planilha de colaboradores (Excel) recebe sozinha só os cadastros novos.'}
            {planilha !== 'gravada' && (
              <button type="button" className="formcolab__mais" onClick={levarAgora} disabled={levando}>
                {levando ? 'Levando...' : planilha === 'pendente' ? 'Tentar agora' : 'Colocar na planilha'}
              </button>
            )}
          </p>
        )}

        {erros.geral && (
          <p className="formcolab__erro" role="alert">
            {erros.geral}
          </p>
        )}

        {outraPessoa && pode('editar_usuario') && (
          <div>
            <button type="button" className="formcolab__mais" onClick={() => setPedindoSenha(true)}>
              Gerar senha provisória
            </button>
            {senhaNova && (
              <p className="formcolab__dica" role="status">
                Nova senha provisória: <strong>{senhaNova}</strong>. Ela aparece só agora: passe para a pessoa, que
                troca no primeiro acesso.
              </p>
            )}
          </div>
        )}

        <footer className="formobra__acoes">
          <Button type="submit" loading={salvando}>
            {editando ? 'Salvar alterações' : 'Adicionar colaborador'}
          </Button>
        </footer>
      </form>

      <Confirma
        aberto={pedindoSenha}
        nivel={1}
        tom="acao"
        titulo="Gerar outra senha para esta pessoa?"
        mensagem="A senha atual deixa de valer, e as sessões abertas dela caem. Use quando a pessoa não consegue receber o código por e-mail."
        rotuloConfirmar="Gerar senha"
        aoConfirmar={async () => {
          setPedindoSenha(false)
          try {
            const { senhaProvisoria } = await gerarSenhaProvisoria(colaborador.id)
            setSenhaNova(senhaProvisoria)
          } catch (erro) {
            setErros({ geral: erro.message })
          }
        }}
        aoFechar={() => setPedindoSenha(false)}
      />

      {/* A conferência é sobre o SETOR.

          Cadastrar uma pessoa e escolher o setor dela sao a mesma acao aqui,
          e e o setor que decide o que ela pode fazer desde o primeiro acesso.
          Mostrar a lista antes de gravar e o que evita descobrir semana que
          vem que o novo tecnico tambem apagava obra. */}
      <Confirma
        aberto={Boolean(conferindo)}
        nivel={1}
        tom="acao"
        titulo={editando ? 'Salvar as alterações?' : 'Cadastrar este colaborador?'}
        mensagem={
          editando
            ? 'Os dados abaixo passam a valer para esta pessoa.'
            : 'A pessoa entra com uma senha temporária gerada automaticamente, que ela recebe no Teams, e troca no primeiro acesso. O que ficar em branco ela completa na conta dela.'
        }
        detalhes={<ResumoDoCargo campos={conferindo} cargos={cargos} titulos={titulos} empresas={empresas} />}
        rotuloConfirmar={editando ? 'Salvar' : 'Cadastrar'}
        aoConfirmar={gravar}
        aoFechar={() => setConferindo(null)}
      />

      <ModalEmpresas
        aberto={vendoEmpresas}
        aoFechar={() => setVendoEmpresas(false)}
        aoCriar={(empresa) => mudar('empresaId')(String(empresa.id))}
        aoExcluir={(id) =>
          setForm((atual) => (String(atual.empresaId) === String(id) ? { ...atual, empresaId: '' } : atual))
        }
      />

      {/* Colaborador NAO tem header: a foto dele nunca abre tela
          nenhuma. Por isso o editor vem sem o painel de header — esse
          é só do cliente. */}
      <EditorImagem
        aberto={Boolean(ajustando)}
        imagem={ajustando?.imagem}
        nome={form.nome}
        recorteInicial={ajustando?.nova ? null : form.recorteFoto}
        aoConfirmar={({ original, imagem, recorte }) => {
          setForm((atual) => ({
            ...atual,
            foto: imagem,
            fotoOriginal: original,
            recorteFoto: recorte,
          }))
          setFotoMexida(true)
        }}
        aoFechar={() => setAjustando(null)}
      />
    </Modal>
  )
}

/**
 * O resumo que aparece na confirmacao: quem e a pessoa e, principalmente, o
 * que o SETOR escolhido libera para ela.
 */
function ResumoDoCargo({ campos, cargos, titulos = [], empresas = [] }) {
  if (!campos) return null

  const cargo = cargos.find((c) => c.chave === campos.cargo)
  const titulo = titulos.find((t) => String(t.id) === String(campos.cargoTituloId))
  const chaves = cargo?.permissoes ?? []
  const rotulo = (chave) => TODAS.find((p) => p.chave === chave)?.rotulo ?? chave

  return (
    <dl>
      <dt>Nome</dt>
      <dd>{campos.nome || <em>a pessoa preenche no primeiro acesso</em>}</dd>

      <dt>E-mail</dt>
      <dd>{campos.email || <em>sem e-mail — entra pelo CPF</em>}</dd>

      {/* so quando o CPF muda (ou sai) nesta gravacao */}
      {campos.cpf !== undefined && (
        <>
          <dt>CPF</dt>
          <dd>{campos.cpf ? formatarCPF(campos.cpf) : <em>removido do cadastro</em>}</dd>
        </>
      )}

      {/* o RG, a empresa e o regime, quando vao nesta gravacao */}
      {campos.rg !== undefined && (
        <>
          <dt>RG</dt>
          <dd>{campos.rg ? formatarRG(campos.rg) : <em>removido do cadastro</em>}</dd>
        </>
      )}
      {campos.empresaId !== undefined && (
        <>
          <dt>Empresa</dt>
          <dd>{empresas.find((e) => String(e.id) === String(campos.empresaId))?.nome ?? <em>sem empresa</em>}</dd>
        </>
      )}
      {campos.regime !== undefined && (
        <>
          <dt>Regime de contrato</dt>
          <dd>{campos.regime || <em>não informado</em>}</dd>
        </>
      )}

      <dt>Setor</dt>
      <dd>{cargo?.nome ?? campos.cargo}</dd>

      <dt>Cargo</dt>
      <dd>{titulo?.nome || <em>não informado</em>}</dd>

      {/* as permissoes da PESSOA, quando vao nesta gravacao */}
      {campos.permissoesPessoais !== undefined && (
        <>
          <dt>Página inicial</dt>
          <dd>
            {campos.permissoesPessoais.length === 0 ? (
              <em>Não coloca informações no quadro de avisos nem na agenda.</em>
            ) : (
              <ul>
                {PESSOAIS.filter((p) => campos.permissoesPessoais.includes(p.chave)).map((p) => (
                  <li key={p.chave}>{p.rotulo}</li>
                ))}
              </ul>
            )}
          </dd>
        </>
      )}

      <dt>Pode</dt>
      <dd>
        {cargo?.acessoTotal ? (
          <strong>Acesso total — passa por todas as travas do sistema.</strong>
        ) : chaves.length === 0 ? (
          <em>Nenhuma permissão. A pessoa só vê a própria conta.</em>
        ) : (
          <ul>
            {chaves.map((c) => (
              <li key={c}>{rotulo(c)}</li>
            ))}
          </ul>
        )}
      </dd>
    </dl>
  )
}
