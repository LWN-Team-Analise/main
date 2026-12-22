import { useEffect, useMemo, useRef, useState } from 'react'
import Button from '@/components/Button/Button'
import { CampoArea, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import Modal from '@/components/Modal/Modal'
import { useDados } from '@/context/DadosContext'
import { LIMITES_PROJETO, avancoValido, situacaoDoProjeto, SITUACAO_PROJETO_POR_ID } from '@/domain/projetos'

/* Os pop-ups dos Projetos. Cada um so existe enquanto esta aberto: os campos
   ja nascem com os valores do projeto. `aoEnviar` grava e, dando certo, o
   pop-up fecha; o erro fica nele, no campo que a API apontou. */

/** O formulario de um pop-up: os campos, o erro de cada um e o envio. */
function useFormulario(inicial, aoEnviar, aoFechar) {
  const [campos, setCampos] = useState(inicial)
  const [erro, setErro] = useState({})
  const [enviando, setEnviando] = useState(false)
  const mudar = (campo, valor) => {
    setCampos((c) => ({ ...c, [campo]: valor }))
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

/**
 * O campo que recebe o foco quando o pop-up abre. O Modal leva o foco para a
 * caixa dele depois que os campos montam (e o autoFocus perde): este vem
 * logo depois, e seleciona o que ja esta escrito.
 */
function useFocoInicial(ligado = true) {
  const campo = useRef(null)
  useEffect(() => {
    if (!ligado) return undefined
    const vez = setTimeout(() => {
      campo.current?.focus()
      campo.current?.select?.()
    }, 0)
    return () => clearTimeout(vez)
  }, [ligado])
  return campo
}

/** As pessoas ativas da equipe (e a ja escolhida, mesmo que tenha saido), em ordem. */
function usePessoas(escolhida) {
  const { equipe } = useDados()
  return useMemo(
    () =>
      equipe
        .filter((p) => p.ativo !== false || String(p.id) === String(escolhida))
        .map((p) => ({ valor: String(p.id), rotulo: p.nome }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
    [equipe, escolhida],
  )
}

/**
 * Criar (`p` vazio) ou editar um projeto: tipo, nome, descricao,
 * responsavel, inicio e previsao. No novo, tambem o % de comeco.
 */
export function ModalProjeto({ p, tipos, aoFechar, aoEnviar }) {
  const novo = !p?.id
  const f = useFormulario(
    {
      tipoId: p?.tipoId ?? '',
      nome: p?.nome ?? '',
      descricao: p?.descricao ?? '',
      responsavelId: p?.responsavelId ?? '',
      inicio: p?.inicio ?? '',
      previsao: p?.previsao ?? '',
      avanco: '0',
    },
    aoEnviar,
    aoFechar,
  )
  const pessoas = usePessoas(f.campos.responsavelId)
  const foco = useFocoInicial(novo)
  const opcoesTipo = [{ valor: '', rotulo: 'Sem tipo' }, ...tipos.map((t) => ({ valor: t.id, rotulo: t.nome }))]
  const enviar = f.enviar((c) => ({
    tipoId: c.tipoId || null,
    nome: c.nome.trim(),
    descricao: c.descricao.trim(),
    responsavelId: c.responsavelId || null,
    inicio: c.inicio || null,
    previsao: c.previsao || null,
    ...(novo ? { avanco: avancoValido(c.avanco) ?? 0 } : {}),
  }))
  return (
    <Modal aberto aoFechar={aoFechar} titulo={novo ? 'Novo projeto' : 'Dados do projeto'} subtitulo={novo ? undefined : p.nome} largura={600}>
      <form className="dform" onSubmit={enviar} noValidate>
        <CampoTexto rotulo="Nome *" maxLength={LIMITES_PROJETO.nome} ref={foco} {...f.ligar('nome')} />
        <div className="dform__dupla">
          <CampoSelecao
            rotulo="Tipo"
            vazio="Sem tipo"
            opcoes={opcoesTipo}
            dica={tipos.length ? undefined : 'Os tipos se cadastram na aba Tipos de projeto.'}
            {...f.ligar('tipoId')}
          />
          <CampoSelecao
            rotulo="Responsável"
            vazio="Sem responsável"
            opcoes={[{ valor: '', rotulo: 'Sem responsável' }, ...pessoas]}
            busca="Procurar pessoa"
            {...f.ligar('responsavelId')}
          />
        </div>
        <CampoArea
          rotulo="Descrição"
          linhas={4}
          maxLength={LIMITES_PROJETO.descricao}
          placeholder="O objetivo, o escopo, o que entrega..."
          {...f.ligar('descricao')}
        />
        <div className="dform__dupla">
          <CampoData rotulo="Início" valor={f.campos.inicio} aoMudar={(v) => f.mudar('inicio', v)} erro={f.erro.inicio} />
          <CampoData
            rotulo="Previsão de término"
            valor={f.campos.previsao}
            aoMudar={(v) => f.mudar('previsao', v)}
            min={f.campos.inicio || undefined}
            erro={f.erro.previsao}
          />
        </div>
        {novo && (
          <CampoTexto
            rotulo="Avanço de hoje (%)"
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            dica="Quase sempre 0. Depois se muda a qualquer momento."
            {...f.ligar('avanco')}
          />
        )}
        <Rodape f={f} rotulo={novo ? 'Criar projeto' : 'Salvar'} />
      </form>
    </Modal>
  )
}

const ATALHOS = [0, 25, 50, 75, 100]

/** O % de avanco de agora, com o porque (opcional). */
export function ModalAvanco({ p, aoFechar, aoEnviar }) {
  const f = useFormulario({ avanco: String(p.avanco), texto: '' }, aoEnviar, aoFechar)
  const valor = avancoValido(f.campos.avanco) ?? 0
  const situacao = situacaoDoProjeto(valor)
  const mudou = valor !== p.avanco
  const foco = useFocoInicial()
  const enviar = f.enviar((c) => ({ avanco: avancoValido(c.avanco), texto: c.texto.trim() }))
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Mudar o avanço" subtitulo={p.nome} largura={480}>
      <form className="dform" onSubmit={enviar} noValidate>
        <div className="pavanco">
          <div className="pavanco__numero">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              aria-label="Avanço em porcentagem"
              value={f.campos.avanco}
              onChange={(e) => f.mudar('avanco', e.target.value)}
              onBlur={() => f.mudar('avanco', String(valor))}
              ref={foco}
            />
            <span aria-hidden="true">%</span>
          </div>
          <span className="pavanco__de">
            {mudou ? `Era ${p.avanco}% · ` : ''}
            {SITUACAO_PROJETO_POR_ID[situacao].rotulo}
          </span>
          <input
            type="range"
            className="pavanco__deslizar"
            min={0}
            max={100}
            step={1}
            aria-label="Avanço"
            value={valor}
            onChange={(e) => f.mudar('avanco', e.target.value)}
          />
          <div className="pavanco__atalhos" role="group" aria-label="Atalhos">
            {ATALHOS.map((n) => (
              <button key={n} type="button" aria-pressed={valor === n} onClick={() => f.mudar('avanco', String(n))}>
                {n}%
              </button>
            ))}
          </div>
          {f.erro.avanco && (
            <p className="demandas__erro" role="alert">
              {f.erro.avanco}
            </p>
          )}
        </div>
        <CampoArea
          rotulo="O que avançou? (opcional)"
          linhas={3}
          maxLength={LIMITES_PROJETO.texto}
          placeholder="Fica no acompanhamento do projeto, com o seu nome e a data."
          {...f.ligar('texto')}
        />
        <Rodape f={f} rotulo="Salvar o avanço" />
      </form>
    </Modal>
  )
}

/** O nome de um tipo de projeto (novo ou renomear). */
export function ModalTipo({ titulo, nome, aoFechar, aoEnviar }) {
  const f = useFormulario({ nome: nome ?? '' }, aoEnviar, aoFechar)
  const foco = useFocoInicial()
  return (
    <Modal aberto aoFechar={aoFechar} titulo={titulo} largura={420}>
      <form className="dform" onSubmit={f.enviar((c) => c.nome.trim())} noValidate>
        <CampoTexto rotulo="Nome *" maxLength={LIMITES_PROJETO.tipo} ref={foco} placeholder="Ex.: Melhoria de processo" {...f.ligar('nome')} />
        <Rodape f={f} rotulo="Salvar" />
      </form>
    </Modal>
  )
}
