import { useState } from 'react'
import Button from '@/components/Button/Button'
import { CampoArea, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import Modal from '@/components/Modal/Modal'
import { LIMITES_DEMANDA, PRIORIDADES, PRIORIDADE_POR_ID } from '@/domain/demandas'
import { hojeISO } from '@/utils/formato'

/* Os pop-ups da demanda na Central. Cada um so existe enquanto esta aberto:
   os campos ja nascem com os valores da demanda. */

export const OPCOES_PRIORIDADE = PRIORIDADES.map((p) => ({ valor: p.id, rotulo: `${p.id} — ${p.rotulo}` }))
const opcoes = (lista) => (lista ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))

/** O formulario de um pop-up: os campos, o erro de cada um e o envio. */
function useFormulario(inicial, aoEnviar, aoFechar) {
  const [campos, setCampos] = useState(inicial)
  const [erro, setErro] = useState({})
  const [enviando, setEnviando] = useState(false)
  const mudar = (campo, valor) => {
    setCampos((c) => ({ ...c, ...(typeof campo === 'object' ? campo : { [campo]: valor }) }))
    setErro({})
  }
  const enviar = (montar) => async (e) => {
    e.preventDefault()
    setEnviando(true)
    try {
      await aoEnviar(montar ? montar(campos) : campos)
      aoFechar()
    } catch (falha) {
      setErro({ [falha.campo ?? 'geral']: falha.message })
      setEnviando(false)
    }
  }
  /* o que o CampoTexto, a CampoArea e a CampoSelecao recebem */
  const ligar = (campo) => ({ value: campos[campo], onChange: (e) => mudar(campo, e.target.value), erro: erro[campo] })
  return { campos, mudar, ligar, erro, enviando, enviar }
}

function Rodape({ f, rotulo }) {
  return (
    <>
      {f.erro.geral && (
        <p className="demandas__erro" role="alert">
          {f.erro.geral}
        </p>
      )}
      <footer className="dform__rodape">
        <Button type="submit" loading={f.enviando}>
          {rotulo}
        </Button>
      </footer>
    </>
  )
}

/** Aprovar: a prioridade (a automatica ja marcada), quem atende e ate quando. */
export function ModalAprovar({ d, opcoes: o, sugestao, aoFechar, aoEnviar }) {
  const f = useFormulario(
    { prioridade: d.prioridade ?? '', responsavelId: d.responsavelId ?? '', prazo: sugestao?.[d.prioridade] ?? '', justificativa: '' },
    aoEnviar,
    aoFechar,
  )
  /* mudar a prioridade troca o prazo sugerido, se ninguem escolheu outro dia */
  const trocarPrioridade = (prioridade) => {
    const automatico = !f.campos.prazo || f.campos.prazo === sugestao?.[f.campos.prioridade]
    f.mudar({ prioridade, ...(automatico ? { prazo: sugestao?.[prioridade] ?? '' } : {}) })
  }
  const mudou = d.prioridade && f.campos.prioridade !== d.prioridade
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Aprovar a solicitação" subtitulo={`${d.numero} ${d.assunto}`} largura={520}>
      <form className="dform" onSubmit={f.enviar()} noValidate>
        <CampoSelecao
          rotulo="Prioridade *"
          vazio="Escolha a prioridade"
          opcoes={OPCOES_PRIORIDADE}
          value={f.campos.prioridade}
          onChange={(e) => trocarPrioridade(e.target.value)}
          erro={f.erro.prioridade}
          dica={PRIORIDADE_POR_ID[f.campos.prioridade]?.criterio}
        />
        {mudou && (
          <CampoArea
            rotulo="Por que a prioridade mudou? *"
            linhas={2}
            maxLength={LIMITES_DEMANDA.texto}
            {...f.ligar('justificativa')}
          />
        )}
        <CampoSelecao rotulo="Responsável *" vazio="Quem vai atender" opcoes={opcoes(o?.responsaveis)} {...f.ligar('responsavelId')} />
        <CampoData
          rotulo="Prazo *"
          valor={f.campos.prazo}
          aoMudar={(v) => f.mudar('prazo', v)}
          min={hojeISO()}
          erro={f.erro.prazo}
        />
        <Rodape f={f} rotulo="Aprovar" />
      </form>
    </Modal>
  )
}

/** De quem a demanda depende: alguem da equipe, um texto (o fornecedor, uma peca) ou os dois. */
export function ModalTerceiros({ opcoes: o, aoFechar, aoEnviar }) {
  const f = useFormulario({ usuarioId: '', texto: '' }, aoEnviar, aoFechar)
  const enviar = f.enviar((c) => ({ ...(c.usuarioId ? { usuarioId: c.usuarioId } : {}), texto: c.texto.trim() }))
  const pessoas = (o?.colaboradores ?? []).map((p) => ({ valor: p.id, rotulo: p.setor ? `${p.nome} (${p.setor})` : p.nome }))
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Aguardar terceiros" subtitulo="O cronômetro para até o atendimento ser retomado. O colaborador escolhido recebe um aviso." largura={500}>
      <form className="dform" onSubmit={enviar} noValidate>
        <CampoSelecao
          rotulo="Quem precisa responder"
          opcoes={[{ valor: '', rotulo: 'Ninguém da equipe' }, ...pessoas]}
          busca="Procurar colaborador"
          {...f.ligar('usuarioId')}
        />
        <CampoArea
          rotulo={f.campos.usuarioId ? 'O que falta (opcional)' : 'De quem ou do que depende? *'}
          placeholder={f.campos.usuarioId ? undefined : 'O fornecedor, uma peça, uma aprovação de fora...'}
          linhas={3}
          maxLength={LIMITES_DEMANDA.texto}
          {...f.ligar('texto')}
        />
        <Rodape f={f} rotulo="Salvar" />
      </form>
    </Modal>
  )
}

/** Categoria, prioridade, responsavel e prazo de uma demanda aberta. */
export function ModalEditar({ d, opcoes: o, aoFechar, aoEnviar }) {
  const f = useFormulario(
    {
      categoriaId: d.categoriaId ?? '',
      subcategoriaId: d.subcategoriaId ?? '',
      prioridade: d.prioridade ?? '',
      responsavelId: d.responsavelId ?? '',
      prazo: d.prazo ?? '',
      justificativa: '',
    },
    aoEnviar,
    aoFechar,
  )
  const c = f.campos
  const subcategorias = o?.categorias.find((x) => x.id === c.categoriaId)?.subcategorias ?? []
  const pedeMotivo = (d.prioridade && c.prioridade !== d.prioridade) || (d.prazo && c.prazo !== d.prazo)
  /* so vai o que mudou: o campo em branco nao apaga nada */
  const montar = () => ({
    ...(c.categoriaId !== (d.categoriaId ?? '') || c.subcategoriaId !== (d.subcategoriaId ?? '')
      ? { categoriaId: c.categoriaId, subcategoriaId: c.subcategoriaId }
      : {}),
    ...(c.prioridade && c.prioridade !== d.prioridade ? { prioridade: c.prioridade } : {}),
    ...(c.responsavelId && c.responsavelId !== d.responsavelId ? { responsavelId: c.responsavelId } : {}),
    ...(c.prazo && c.prazo !== d.prazo ? { prazo: c.prazo } : {}),
    justificativa: c.justificativa,
  })
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Alterar a demanda" subtitulo={`${d.numero} ${d.assunto}`} largura={540}>
      <form className="dform" onSubmit={f.enviar(montar)} noValidate>
        <div className="dform__dupla">
          <CampoSelecao
            rotulo="Categoria"
            opcoes={opcoes(o?.categorias)}
            value={c.categoriaId}
            onChange={(e) => f.mudar({ categoriaId: e.target.value, subcategoriaId: '' })}
            erro={f.erro.categoriaId}
          />
          <CampoSelecao
            rotulo="Subcategoria"
            opcoes={[{ valor: '', rotulo: 'Nenhuma' }, ...opcoes(subcategorias)]}
            {...f.ligar('subcategoriaId')}
          />
        </div>
        <div className="dform__dupla">
          <CampoSelecao rotulo="Prioridade" vazio="Sem classificação" opcoes={OPCOES_PRIORIDADE} {...f.ligar('prioridade')} />
          <CampoSelecao rotulo="Responsável" vazio="A definir" opcoes={opcoes(o?.responsaveis)} {...f.ligar('responsavelId')} />
        </div>
        {d.aprovada && <CampoData rotulo="Prazo" valor={c.prazo} aoMudar={(v) => f.mudar('prazo', v)} erro={f.erro.prazo} />}
        {pedeMotivo && (
          <CampoArea rotulo="Justificativa *" linhas={2} maxLength={LIMITES_DEMANDA.texto} {...f.ligar('justificativa')} />
        )}
        <Rodape f={f} rotulo="Salvar" />
      </form>
    </Modal>
  )
}

/** A demanda entra num projeto que ja existe ou num novo. */
export function ModalProjeto({ d, opcoes: o, aoFechar, aoEnviar }) {
  const existentes = (o?.projetos ?? []).filter((p) => p.id !== d.projetoId)
  const f = useFormulario({ projetoId: '', nome: d.projetoId ? '' : d.assunto }, aoEnviar, aoFechar)
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Converter em projeto" subtitulo={`${d.numero} ${d.assunto}`} largura={480}>
      <form className="dform" onSubmit={f.enviar((c) => (c.projetoId ? { projetoId: c.projetoId } : { nome: c.nome }))} noValidate>
        {existentes.length > 0 && (
          <CampoSelecao rotulo="Projeto" opcoes={[{ valor: '', rotulo: 'Novo projeto' }, ...opcoes(existentes)]} {...f.ligar('projetoId')} />
        )}
        {!f.campos.projetoId && <CampoTexto rotulo="Nome do projeto novo *" maxLength={120} {...f.ligar('nome')} />}
        <Rodape f={f} rotulo="Converter" />
      </form>
    </Modal>
  )
}

export function ModalTarefa({ opcoes: o, aoFechar, aoEnviar }) {
  const f = useFormulario({ titulo: '', responsavelId: '', prazo: '' }, aoEnviar, aoFechar)
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Nova tarefa" subtitulo="Quem recebe é avisado e passa a ver a demanda." largura={480}>
      <form className="dform" onSubmit={f.enviar()} noValidate>
        <CampoTexto rotulo="Tarefa *" maxLength={200} autoFocus {...f.ligar('titulo')} />
        <div className="dform__dupla">
          <CampoSelecao
            rotulo="Responsável"
            opcoes={[{ valor: '', rotulo: 'Ninguém ainda' }, ...opcoes(o?.responsaveis)]}
            {...f.ligar('responsavelId')}
          />
          <CampoData rotulo="Prazo" valor={f.campos.prazo} aoMudar={(v) => f.mudar('prazo', v)} erro={f.erro.prazo} />
        </div>
        <Rodape f={f} rotulo="Criar tarefa" />
      </form>
    </Modal>
  )
}

/** Um registro manual de horas, novo ou corrigido. Com `opcoes`, tambem o de outra pessoa. */
export function ModalHoras({ hora, opcoes: o, aoFechar, aoEnviar }) {
  const f = useFormulario(
    {
      dia: hora?.dia ?? hojeISO(),
      horas: hora ? String(Math.floor(hora.minutos / 60)) : '',
      minutosSoltos: hora ? String(hora.minutos % 60) : '',
      descricao: hora?.descricao ?? '',
      usuarioId: '',
    },
    aoEnviar,
    aoFechar,
  )
  const soNumero = (campo) => ({
    value: f.campos[campo],
    onChange: (e) => f.mudar(campo, e.target.value.replace(/\D/g, '').slice(0, 2)),
    inputMode: 'numeric',
    placeholder: '0',
  })
  return (
    <Modal aberto aoFechar={aoFechar} titulo={hora ? 'Corrigir as horas' : 'Registrar horas'} largura={460}>
      <form
        className="dform"
        noValidate
        onSubmit={f.enviar((c) => ({
          dia: c.dia,
          minutos: Number(c.horas || 0) * 60 + Number(c.minutosSoltos || 0),
          descricao: c.descricao.trim(),
          ...(c.usuarioId ? { usuarioId: c.usuarioId } : {}),
        }))}
      >
        {!hora && o && (
          <CampoSelecao rotulo="De quem" opcoes={[{ valor: '', rotulo: 'Minhas horas' }, ...opcoes(o.responsaveis)]} {...f.ligar('usuarioId')} />
        )}
        <div className="dform__tripla">
          <CampoData rotulo="Data *" valor={f.campos.dia} aoMudar={(v) => f.mudar('dia', v)} max={hojeISO()} erro={f.erro.dia} />
          <CampoTexto rotulo="Horas" {...soNumero('horas')} />
          <CampoTexto rotulo="Minutos" {...soNumero('minutosSoltos')} />
        </div>
        {f.erro.minutos && (
          <p className="demandas__erro" role="alert">
            {f.erro.minutos}
          </p>
        )}
        <CampoArea rotulo="O que foi feito *" linhas={3} maxLength={LIMITES_DEMANDA.texto} {...f.ligar('descricao')} />
        <Rodape f={f} rotulo="Salvar" />
      </form>
    </Modal>
  )
}
