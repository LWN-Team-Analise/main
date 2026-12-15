import { useEffect, useState } from 'react'
import { Check, Trash2 } from 'lucide-react'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import { useDados } from '@/context/DadosContext'
import './ModalEmpresas.css'

/**
 * As EMPRESAS do cadastro do colaborador — LWN, Análise, F&C...
 * (atualizacao 75). Abre por cima do cadastro, pelo "Editar lista" do campo
 * Empresa.
 *
 * Cada linha e o proprio campo: mexeu no nome, aparece o Salvar (o Enter
 * tambem salva; o Esc desfaz). Renomear vale na hora para quem ja esta na
 * empresa; excluir deixa essas pessoas sem empresa.
 */
export default function ModalEmpresas({ aberto, aoFechar, aoCriar, aoExcluir }) {
  const { empresas, equipe, adicionarEmpresa, atualizarEmpresa, removerEmpresa } = useDados()

  const [nomes, setNomes] = useState({})
  const [nova, setNova] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState('')
  const [excluindo, setExcluindo] = useState(null)

  useEffect(() => {
    if (!aberto) return
    setNomes({})
    setNova('')
    setErro('')
    setExcluindo(null)
  }, [aberto])

  const quantos = (id) => equipe.filter((p) => String(p.empresaId ?? '') === String(id)).length

  const fazer = async (quem, acao) => {
    if (ocupado) return
    setOcupado(quem)
    setErro('')
    try {
      await acao()
    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupado('')
    }
  }

  const repetida = (nome, id = null) =>
    empresas.some((e) => e.id !== id && e.nome.trim().toLowerCase() === nome.trim().toLowerCase())

  const renomear = (empresa) => {
    const nome = (nomes[empresa.id] ?? '').trim()
    if (!nome) return setErro('Informe o nome da empresa.')
    if (nome === empresa.nome) return desfazer(empresa.id)
    if (repetida(nome, empresa.id)) return setErro('Já existe uma empresa com esse nome.')
    return fazer(empresa.id, async () => {
      await atualizarEmpresa(empresa.id, { nome })
      desfazer(empresa.id)
    })
  }

  const desfazer = (id) =>
    setNomes((atual) => {
      const { [id]: _sai, ...resto } = atual
      return resto
    })

  const adicionar = () => {
    const nome = nova.trim()
    if (!nome) return setErro('Escreva o nome da empresa.')
    if (repetida(nome)) return setErro('Já existe uma empresa com esse nome.')
    return fazer('nova', async () => {
      const empresa = await adicionarEmpresa({ nome })
      setNova('')
      if (empresa?.id) aoCriar?.(empresa)
    })
  }

  /* o Enter daqui nao pode enviar o formulario do colaborador, que esta por
     baixo; o Esc desfaz o nome mexido antes de fechar o pop-up */
  const teclas = (aoEnter, aoEsc) => (evento) => {
    if (evento.key === 'Enter') {
      evento.preventDefault()
      evento.stopPropagation()
      aoEnter()
    } else if (evento.key === 'Escape' && aoEsc) {
      evento.stopPropagation()
      evento.nativeEvent.stopImmediatePropagation?.()
      aoEsc()
    }
  }

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} nivel={1} titulo="Empresas" largura={460}>
      <div className="empresas">
        {empresas.length === 0 && <p className="empresas__vazio">Nenhuma empresa cadastrada ainda.</p>}
        <ul className="empresas__lista">
          {empresas.map((empresa) => {
            const nome = nomes[empresa.id]
            const mudou = nome !== undefined && nome.trim() !== empresa.nome
            const n = quantos(empresa.id)
            return (
              <li key={empresa.id} className="empresas__linha">
                <input
                  className="campo__controle"
                  aria-label={`Nome da empresa ${empresa.nome}`}
                  value={nome ?? empresa.nome}
                  maxLength={80}
                  onChange={(e) => {
                    setNomes((atual) => ({ ...atual, [empresa.id]: e.target.value }))
                    setErro('')
                  }}
                  onKeyDown={teclas(() => renomear(empresa), nome !== undefined ? () => desfazer(empresa.id) : null)}
                />
                {mudou ? (
                  <button
                    type="button"
                    className="empresas__acao empresas__acao--salvar"
                    onClick={() => renomear(empresa)}
                    disabled={Boolean(ocupado)}
                  >
                    <Check size={15} aria-hidden="true" />
                    Salvar
                  </button>
                ) : (
                  <span className="empresas__quantos" title={`${n} pessoa${n === 1 ? '' : 's'} nesta empresa`}>
                    {n}
                  </span>
                )}
                <button
                  type="button"
                  className="empresas__acao empresas__acao--excluir"
                  aria-label={`Excluir ${empresa.nome}`}
                  title="Excluir"
                  onClick={() => setExcluindo({ ...empresa, pessoas: n })}
                  disabled={Boolean(ocupado)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>

        <div className="empresas__nova">
          <input
            className="campo__controle"
            aria-label="Nome da empresa nova"
            placeholder="Nova empresa"
            value={nova}
            maxLength={80}
            onChange={(e) => {
              setNova(e.target.value)
              setErro('')
            }}
            onKeyDown={teclas(adicionar)}
          />
          <Button type="button" onClick={adicionar} loading={ocupado === 'nova'} disabled={!nova.trim()}>
            Adicionar
          </Button>
        </div>

        {erro && (
          <p className="formcolab__erro" role="alert">
            {erro}
          </p>
        )}
      </div>

      <Confirma
        aberto={Boolean(excluindo)}
        nivel={2}
        titulo={`Excluir ${excluindo?.nome ?? ''}?`}
        mensagem={
          excluindo?.pessoas
            ? `${excluindo.pessoas} pessoa${excluindo.pessoas === 1 ? ' fica' : 's ficam'} sem empresa no cadastro.`
            : 'Ninguém está nesta empresa.'
        }
        rotuloConfirmar="Excluir"
        aoConfirmar={() => {
          const { id } = excluindo
          setExcluindo(null)
          return fazer(id, async () => {
            await removerEmpresa(id)
            aoExcluir?.(id)
          })
        }}
        aoFechar={() => setExcluindo(null)}
      />
    </Modal>
  )
}
