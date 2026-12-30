import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Avatar from '@/components/Avatar/Avatar'
import { CampoPastilhas } from '@/components/Campo/Campo'
import { Busca, Selo, Tela, useCarregar } from '@/components/Quadro/Quadro'
import { useDados } from '@/context/DadosContext'
import { simples } from '@/domain/demandas'
import { somarDiasISO } from '@/domain/registrosExcelencia'
import { carregarEquipe } from '@/services/excelenciaService'
import { dataBR } from '@/utils/formato'
import { Barra, Vazio } from './pecas/TelaDeRegistros'
import { plural } from './pecas/valores'
import './Excelencia.css'

/* ============================================================
   A equipe da Excelencia: o que cada pessoa tem na mao, somando os registros
   desta area, as demandas, os projetos, os chamados e o desenvolvimento.
   ============================================================ */

const DE_UMA_VEZ = 5

export default function Equipe() {
  const { dados, erro } = useCarregar(carregarEquipe)
  const { pessoaPorId } = useDados()
  const [busca, setBusca] = useState('')
  const [quais, setQuais] = useState('area')
  const pessoas = useMemo(() => {
    if (!dados) return []
    const semana = somarDiasISO(dados.hoje, 7)
    return dados.pessoas
      .map((p) => ({
        ...p,
        atrasados: p.itens.filter((i) => i.prazo && i.prazo < dados.hoje).length,
        semana: p.itens.filter((i) => i.prazo && i.prazo >= dados.hoje && i.prazo <= semana).length,
      }))
      .toSorted((a, b) => b.itens.length - a.itens.length || a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [dados])
  const maior = Math.max(1, ...pessoas.map((p) => p.itens.length))
  const deFora = pessoas.filter((p) => !p.daExcelencia).length
  const termo = simples(busca)
  const lista = pessoas.filter((p) => (quais === 'todos' || p.daExcelencia) && simples(p.nome).includes(termo))

  return (
    <Tela titulo="Equipe" lead="Quem cuida do quê, o que está atrasado e quem está com a mão cheia" dados={dados} erro={erro}>
      <Busca valor={busca} aoMudar={setBusca} rotulo="Pesquisar pessoa..." />
      {deFora > 0 && (
        <CampoPastilhas
          aria-label="Quem mostrar"
          opcoes={[
            { valor: 'area', rotulo: 'Equipe da Excelência' },
            { valor: 'todos', rotulo: `Com quem é de outro setor (${deFora})` },
          ]}
          valor={quais}
          aoMudar={setQuais}
        />
      )}
      {lista.length === 0 ? (
        <Vazio>{busca ? 'Ninguém com esse nome.' : 'Ninguém no setor da Excelência ainda.'}</Vazio>
      ) : (
        <div className="exc-duas">
          {lista.map((p) => (
            <Pessoa key={p.id} pessoa={p} foto={pessoaPorId(p.id)?.foto} hoje={dados.hoje} maior={maior} />
          ))}
        </div>
      )}
    </Tela>
  )
}

function Pessoa({ pessoa: p, foto, hoje, maior }) {
  const [tudo, setTudo] = useState(false)
  const itens = tudo ? p.itens : p.itens.slice(0, DE_UMA_VEZ)
  return (
    <section className="dcaixa" aria-label={p.nome}>
      <div className="exc-pessoa">
        <Avatar nome={p.nome} foto={foto} tamanho={40} />
        <div>
          <strong>{p.nome}</strong>
          <small>{[p.cargo, p.daExcelencia ? null : p.setor].filter(Boolean).join(' · ')}</small>
        </div>
      </div>
      <Barra valor={(p.itens.length / maior) * 100} tom={p.atrasados ? 'laranja' : 'azul'} rotulo={plural(p.itens.length, 'item aberto', 'itens abertos')} />
      <div className="cartaoq__meta">
        <span>{plural(p.itens.length, 'item aberto', 'itens abertos')}</span>
        {p.atrasados > 0 && <Selo tom="vermelho">{plural(p.atrasados, 'atrasado', 'atrasados')}</Selo>}
        {p.semana > 0 && <span>{plural(p.semana, 'vence em 7 dias', 'vencem em 7 dias')}</span>}
        <span>{plural(p.concluidos, 'concluído', 'concluídos')} em 30 dias</span>
      </div>
      {p.itens.length > 0 && (
        <ul className="exc-itens">
          {itens.map((i) => (
            <li key={i.id}>
              {i.link ? (
                <Link className="dlink" to={i.link}>
                  {i.titulo}
                </Link>
              ) : (
                <span>Item de {i.tela}</span>
              )}
              <small>{i.tela}</small>
              {i.prazo && (
                <span className="dprazo" data-situacao={i.prazo < hoje ? 'vencido' : undefined}>
                  {dataBR(i.prazo)}
                  {i.prazo < hoje && ' (atrasado)'}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {p.itens.length > DE_UMA_VEZ && (
        <button type="button" className="dlink exc-cabe" onClick={() => setTudo(!tudo)}>
          {tudo ? 'Ver menos' : `Ver mais ${p.itens.length - DE_UMA_VEZ}`}
        </button>
      )}
    </section>
  )
}
