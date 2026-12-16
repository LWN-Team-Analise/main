import { useEffect, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import { CampoSelecao } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import * as qualidade from '@/services/qualidadeService'

/**
 * O FOCAL POINT das tarefas da Qualidade (atualizacao 78): quem cadastra as
 * tarefas na planilha e diz quem cuida de cada cliente. Uma pessoa so, que
 * abra o Acompanhamento dos documentos (a API confere). Troca quem tem acesso
 * total ou o focal point de agora.
 */
export default function ModalFocalPoint({ aberto, painel, aoMudar, aoFechar }) {
  const { equipe } = useDados()
  const [escolhido, setEscolhido] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const atual = painel.focalPoint?.id ?? ''

  useEffect(() => {
    if (!aberto) return
    setEscolhido(atual)
    setErro('')
  }, [aberto, atual])

  const salvar = async (e) => {
    e.preventDefault()
    setSalvando(true)
    setErro('')
    try {
      aoMudar(await qualidade.definirFocalPoint(escolhido))
      aoFechar()
    } catch (falha) {
      setErro(falha.message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Focal point da Qualidade" largura={460}>
      <form className="qdoc__form" onSubmit={salvar}>
        <p className="qfocal__texto">
          É quem cadastra as tarefas da Qualidade e define quem cuida de cada cliente. Quando uma tarefa é concluída, essa pessoa é avisada.
        </p>
        <CampoSelecao
          rotulo="Pessoa"
          value={escolhido}
          onChange={(e) => {
            setEscolhido(e?.target ? e.target.value : e)
            setErro('')
          }}
          opcoes={[
            { valor: '', rotulo: 'Ninguém' },
            ...equipe
              .filter((p) => p.ativo !== false)
              .map((p) => ({ valor: String(p.id), rotulo: p.nome }))
              .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
          ]}
          vazio="Escolha a pessoa"
          erro={erro}
        />
        <footer className="formobra__acoes">
          <Button type="submit" loading={salvando} disabled={escolhido === atual}>
            Salvar
          </Button>
        </footer>
      </form>
    </Modal>
  )
}
