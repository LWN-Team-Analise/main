import { useMemo, useState } from 'react'
import Avatar from '@/components/Avatar/Avatar'
import { Busca } from '@/components/Quadro/Quadro'
import { useDados } from '@/context/DadosContext'
import { simples } from '@/domain/demandas'
import './Desempenho.css'

/**
 * A lista de setores ou de pessoas para marcar (o `form.publico` diz qual).
 * `aoMudar(campo)(lista)`: a escolha nova.
 */
export default function Publico({ form, aoMudar }) {
  const { cargos, equipe } = useDados()
  const [busca, setBusca] = useState('')
  const campo = form.publico
  const lista = useMemo(() => {
    if (campo === 'setores') return cargos.filter((c) => !c.painelTv).map((c) => ({ id: c.chave, nome: c.nome }))
    return equipe
      .filter((u) => u.ativo !== false)
      .map((u) => ({ id: String(u.id), nome: u.nome, foto: u.foto }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [campo, cargos, equipe])
  const marcar = (id) => aoMudar(campo)(form[campo].includes(id) ? form[campo].filter((x) => x !== id) : [...form[campo], id])
  return (
    <div className="prova__publico">
      {campo === 'pessoas' && <Busca valor={busca} aoMudar={setBusca} rotulo="Procurar pessoa..." />}
      <ul>
        {lista
          .filter((x) => simples(x.nome).includes(simples(busca).trim()))
          .map((x) => (
            <li key={x.id}>
              <label className="dmarcar">
                <input type="checkbox" checked={form[campo].includes(x.id)} onChange={() => marcar(x.id)} />
                {campo === 'pessoas' && <Avatar nome={x.nome} foto={x.foto} tamanho={24} />}
                {x.nome}
              </label>
            </li>
          ))}
      </ul>
      <p className="quadro-form__aviso">
        {form[campo].length} escolhid{campo === 'setores' ? 'o' : 'a'}
        {form[campo].length === 1 ? '' : 's'}
      </p>
    </div>
  )
}
