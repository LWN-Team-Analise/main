import { useEffect, useMemo, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import { CampoArea, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { SITUACOES_EQUIPAMENTO, TIPOS_EQUIPAMENTO } from '@/domain/equipamentos'
import { salvarEquipamento } from '@/services/equipamentosService'

const VAZIO = {
  tipo: 'notebook',
  situacao: 'em_uso',
  marca: '',
  modelo: '',
  patrimonio: '',
  numeroSerie: '',
  processador: '',
  memoria: '',
  armazenamento: '',
  sistema: '',
  responsavelId: '',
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
  const { equipe } = useDados()
  const [form, setForm] = useState(VAZIO)
  const [erros, setErros] = useState({})
  const [salvando, setSalvando] = useState(false)
  const novo = !alvo?.id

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

  const mudar = (campo) => (e) => {
    setForm((atual) => ({ ...atual, [campo]: e.target.value }))
    setErros({})
  }

  const enviar = async (e) => {
    e.preventDefault()
    if (!form.marca.trim() && !form.modelo.trim()) return setErros({ marca: 'Informe ao menos a marca ou o modelo.' })
    setSalvando(true)
    try {
      const salvo = await salvarEquipamento(alvo.id ?? null, { ...form, responsavelId: form.responsavelId || null })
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
        <CampoTexto rotulo="Marca" maxLength={60} placeholder="Ex.: Dell" value={form.marca} onChange={mudar('marca')} erro={erros.marca} />
        <CampoTexto rotulo="Modelo" maxLength={80} placeholder="Ex.: Latitude 5440" value={form.modelo} onChange={mudar('modelo')} erro={erros.modelo} />
        <CampoTexto rotulo="Patrimônio" maxLength={40} placeholder="Ex.: LWN-0142" value={form.patrimonio} onChange={mudar('patrimonio')} erro={erros.patrimonio} />
        <CampoTexto rotulo="Número de série" maxLength={80} placeholder="Ex.: 7HX2K93" value={form.numeroSerie} onChange={mudar('numeroSerie')} erro={erros.numeroSerie} />
        <CampoTexto rotulo="Processador" maxLength={80} placeholder="Ex.: Intel Core i5-1335U" value={form.processador} onChange={mudar('processador')} erro={erros.processador} />
        <CampoTexto rotulo="Memória" maxLength={40} placeholder="Ex.: 16 GB" value={form.memoria} onChange={mudar('memoria')} erro={erros.memoria} />
        <CampoTexto rotulo="Armazenamento" maxLength={60} placeholder="Ex.: 512 GB SSD" value={form.armazenamento} onChange={mudar('armazenamento')} erro={erros.armazenamento} />
        <CampoTexto rotulo="Sistema" maxLength={60} placeholder="Ex.: Windows 11 Pro" value={form.sistema} onChange={mudar('sistema')} erro={erros.sistema} />
        <CampoSelecao
          rotulo="Com quem está"
          vazio="Sem responsável"
          opcoes={[{ valor: '', rotulo: 'Sem responsável' }, ...pessoas]}
          value={form.responsavelId}
          onChange={mudar('responsavelId')}
          erro={erros.responsavelId}
        />
        <CampoTexto rotulo="Local" maxLength={80} placeholder="Ex.: Escritório SP, home office" value={form.local} onChange={mudar('local')} erro={erros.local} />
        <CampoTexto rotulo="Data da compra" type="date" value={form.aquisicao} onChange={mudar('aquisicao')} />
        <CampoTexto rotulo="Garantia até" type="date" value={form.garantiaAte} onChange={mudar('garantiaAte')} />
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
