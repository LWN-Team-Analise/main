import { useEffect, useMemo, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import { CampoArea, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { filiaisDaLWN } from '@/domain/clientes'
import { CAMPOS_CONFIGURACAO, SITUACOES_EQUIPAMENTO, TIPOS_EQUIPAMENTO, temConfiguracao } from '@/domain/equipamentos'
import { salvarEquipamento } from '@/services/equipamentosService'

const VAZIO = {
  tipo: 'notebook',
  situacao: 'em_uso',
  marca: '',
  /* o modelo e o numero de serie sairam da tela, mas o que ja foi
     cadastrado volta como veio: editar o equipamento nao apaga os de antes */
  modelo: '',
  patrimonio: '',
  numeroSerie: '',
  processador: '',
  memoria: '',
  armazenamento: '',
  sistema: '',
  responsavelId: '',
  /* o nome da filial da LWN escolhida (um cliente: LWN Santana, LWN
     Anapolis...). E o mesmo texto de antes no banco: a lista, a busca e a
     planta continuam lendo `local` */
  local: '',
  aquisicao: '',
  garantiaAte: '',
  observacao: '',
}

/* so os campos do cadastro: o posto da planta nao passa por aqui */
const CAMPOS = Object.keys(VAZIO)

/**
 * O cadastro de um equipamento: tipo, identificacao, configuracao, com quem
 * esta e as datas. `alvo` {} = novo (pode vir com o tipo ja escolhido);
 * o equipamento = editar. Serve a lista do Inventario e a planta.
 */
export default function ModalEquipamento({ alvo, aoFechar, aoSalvo, nivel = 0 }) {
  const { equipe, clientes } = useDados()
  const [form, setForm] = useState(VAZIO)
  const [erros, setErros] = useState({})
  const [salvando, setSalvando] = useState(false)
  const novo = !alvo?.id
  /* processador, memoria, armazenamento e sistema: so notebook e PC */
  const comConfiguracao = temConfiguracao(form.tipo)

  useEffect(() => {
    if (!alvo) return
    setForm({ ...VAZIO, ...Object.fromEntries(CAMPOS.filter((k) => k in alvo).map((k) => [k, alvo[k] ?? ''])) })
    setErros({})
  }, [alvo])

  const pessoas = useMemo(
    () =>
      equipe
        .filter((p) => p.ativo !== false || String(p.id) === String(form.responsavelId))
        .map((p) => ({ valor: String(p.id), rotulo: p.nome }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
    [equipe, form.responsavelId],
  )

  /* as filiais da LWN em Clientes; o local de antes que nao e uma delas
     (escrito a mao, ou de uma filial renomeada) continua na lista */
  const locais = useMemo(() => {
    const opcoes = filiaisDaLWN(clientes).map((c) => ({ valor: c.nome, rotulo: c.nome }))
    const atual = form.local.trim()
    if (atual && !opcoes.some((o) => o.valor === atual)) opcoes.push({ valor: atual, rotulo: atual })
    return opcoes
  }, [clientes, form.local])

  const mudar = (campo) => (e) => {
    setForm((atual) => ({ ...atual, [campo]: e.target.value }))
    setErros({})
  }

  const enviar = async (e) => {
    e.preventDefault()
    /* o equipamento antigo que so tinha o modelo segue valendo (a API confere marca ou modelo) */
    if (!form.marca.trim() && !form.modelo.trim()) return setErros({ marca: 'Informe a marca.' })
    /* tipo sem configuracao: o que se digitou antes de trocar o tipo nao
       vai junto, e o que o equipamento ja tinha fica como estava */
    const configuracao = comConfiguracao ? {} : Object.fromEntries(CAMPOS_CONFIGURACAO.map((k) => [k, alvo?.[k] ?? '']))
    setSalvando(true)
    try {
      const salvo = await salvarEquipamento(alvo.id ?? null, { ...form, ...configuracao, responsavelId: form.responsavelId || null })
      aoSalvo(salvo, novo)
      aoFechar()
    } catch (falha) {
      setErros({ [falha.campo ?? 'geral']: falha.message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      aberto={Boolean(alvo)}
      aoFechar={aoFechar}
      titulo={novo ? 'Novo equipamento' : 'Editar equipamento'}
      subtitulo="Inventário"
      largura={620}
      nivel={nivel}
    >
      <form className="equipform" onSubmit={enviar} noValidate>
        <CampoSelecao
          rotulo="Tipo"
          opcoes={TIPOS_EQUIPAMENTO.map((t) => ({ valor: t.id, rotulo: t.rotulo }))}
          value={form.tipo}
          onChange={mudar('tipo')}
          erro={erros.tipo}
        />
        <CampoSelecao
          rotulo="Situação"
          opcoes={SITUACOES_EQUIPAMENTO.map((s) => ({ valor: s.id, rotulo: s.rotulo }))}
          value={form.situacao}
          onChange={mudar('situacao')}
          erro={erros.situacao}
        />
        <CampoTexto rotulo="TAG" maxLength={40} placeholder="Ex.: LWN-NOT-0142" value={form.patrimonio} onChange={mudar('patrimonio')} erro={erros.patrimonio} />
        <CampoTexto rotulo="Marca" maxLength={60} placeholder="Ex.: Dell" value={form.marca} onChange={mudar('marca')} erro={erros.marca} />
        {comConfiguracao && (
          <>
            <CampoTexto rotulo="Processador (opcional)" maxLength={80} placeholder="Ex.: Intel Core i5-1335U" value={form.processador} onChange={mudar('processador')} erro={erros.processador} />
            <CampoTexto rotulo="Memória (opcional)" maxLength={40} placeholder="Ex.: 16 GB" value={form.memoria} onChange={mudar('memoria')} erro={erros.memoria} />
            <CampoTexto rotulo="Armazenamento (opcional)" maxLength={60} placeholder="Ex.: 512 GB SSD" value={form.armazenamento} onChange={mudar('armazenamento')} erro={erros.armazenamento} />
            <CampoTexto rotulo="Sistema (opcional)" maxLength={60} placeholder="Ex.: Windows 11 Pro" value={form.sistema} onChange={mudar('sistema')} erro={erros.sistema} />
          </>
        )}
        <CampoSelecao
          rotulo="Com quem está"
          vazio="Sem responsável"
          opcoes={[{ valor: '', rotulo: 'Sem responsável' }, ...pessoas]}
          value={form.responsavelId}
          onChange={mudar('responsavelId')}
          erro={erros.responsavelId}
        />
        <CampoSelecao
          rotulo="Local"
          vazio="Sem local"
          opcoes={[{ valor: '', rotulo: 'Sem local' }, ...locais]}
          value={form.local}
          onChange={mudar('local')}
          erro={erros.local}
          dica={locais.length ? undefined : 'Cadastre as filiais (LWN Santana, LWN Anápolis...) em Clientes.'}
        />
        <CampoTexto rotulo="Data da compra (opcional)" type="date" value={form.aquisicao} onChange={mudar('aquisicao')} erro={erros.aquisicao} />
        <CampoTexto rotulo="Garantia até (opcional)" type="date" value={form.garantiaAte} onChange={mudar('garantiaAte')} erro={erros.garantiaAte} />
        <CampoArea
          rotulo="Observação"
          largo
          linhas={2}
          maxLength={500}
          placeholder="Ex.: tela com risco, carregador reserva com a TI"
          value={form.observacao}
          onChange={mudar('observacao')}
          erro={erros.observacao}
        />
        {erros.geral && (
          <p className="equip__erro" role="alert">
            {erros.geral}
          </p>
        )}
        <footer className="equipform__rodape">
          <Button type="submit" loading={salvando}>
            {novo ? 'Cadastrar' : 'Salvar'}
          </Button>
        </footer>
      </form>
    </Modal>
  )
}
