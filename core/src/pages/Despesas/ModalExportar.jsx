import { useEffect, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import Seletor from '@/components/Seletor/Seletor'
import { CampoPastilhas, CampoSelecao } from '@/components/Campo/Campo'
import { CATEGORIAS, CHAVES_CATEGORIA, MESES } from '@/domain/despesas'
import { hojeISO, reais } from '@/utils/formato'
import { exportarEnvios, rotuloDoPeriodo } from './planilhaDespesas'

/**
 * "Exportar para o Excel" da lista de Envios gerais.
 *
 * Tres jeitos de dizer o que entra na planilha:
 *
 *   O que esta na tela   os filtros de Envios gerais, a procura e o tipo;
 *   Base completa        todos os envios de todos, desde sempre;
 *   Escolher             de quem, qual periodo e qual tipo, aqui mesmo.
 *
 * Com filtro na tela, abre no primeiro. Sem filtro, abre em Escolher, no
 * mes corrente, com todos: o pedido mais comum e "a planilha do mes".
 */

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

const ORIGENS = [
  { valor: 'tela', rotulo: 'O que está filtrado', tom: 'neutro' },
  { valor: 'tudo', rotulo: 'Base completa', tom: 'neutro' },
  { valor: 'escolher', rotulo: 'Escolher', tom: 'neutro' },
]

const FORMATO = 'No formato das listas do SharePoint: as abas Refeicoes, Bonus e Despesas.'

const QUEM = [
  { valor: 'todos', rotulo: 'Todos os usuários', tom: 'neutro' },
  { valor: 'um', rotulo: 'Um usuário', tom: 'neutro' },
]

const PERIODOS = [
  { valor: 'mes', rotulo: 'Mês', tom: 'neutro' },
  { valor: 'ano', rotulo: 'Ano', tom: 'neutro' },
  { valor: 'tudo', rotulo: 'Todo o período', tom: 'neutro' },
]

const TIPOS = [
  { valor: 'todos', rotulo: 'Todos', tom: 'neutro' },
  ...CHAVES_CATEGORIA.map((c) => ({ valor: c, rotulo: CATEGORIAS[c].rotulo, tom: 'neutro' })),
]

function inicial(filtrado) {
  const hoje = hojeISO()
  return {
    origem: filtrado ? 'tela' : 'escolher',
    quem: 'todos',
    pessoa: '',
    periodo: 'mes',
    mes: Number(hoje.slice(5, 7)),
    ano: Number(hoje.slice(0, 4)),
    tipo: 'todos',
  }
}

/**
 *   pessoas   [{ id, nome }] quem tem envio
 *   daTela    o pedido de exportarEnvios que repete a tela, com `pessoas`,
 *             `envios` e `total` para dizer o que vai sair
 *   filtrado  a tela tem algum filtro ligado
 */
export default function ModalExportar({ aberto, aoFechar, pessoas = [], daTela, filtrado = false, aoExportado }) {
  const [form, setForm] = useState(() => inicial(filtrado))
  const [erro, setErro] = useState('')
  const [gerando, setGerando] = useState(false)

  /* toda vez que abre, volta ao pedido mais comum */
  useEffect(() => {
    if (aberto) {
      setForm(inicial(filtrado))
      setErro('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto])

  const mudar = (campo) => (valor) => {
    setForm((atual) => ({ ...atual, [campo]: valor }))
    setErro('')
  }

  const anoAtual = Number(hojeISO().slice(0, 4))
  const anos = Array.from({ length: 7 }, (_, i) => anoAtual - 6 + i).map((a) => ({
    valor: String(a),
    rotulo: String(a),
  }))

  const periodo =
    form.periodo === 'mes'
      ? { mes: `${form.ano}-${String(form.mes).padStart(2, '0')}` }
      : form.periodo === 'ano'
        ? { ano: form.ano }
        : {}

  const pessoa = pessoas.find((p) => p.id === String(form.pessoa))
  const escolher = form.origem === 'escolher'

  /* o pedido e o nome dele no recado, conforme a origem */
  const pedido = () => {
    if (form.origem === 'tela') return { recorte: daTela, nome: 'o que está filtrado' }
    if (form.origem === 'tudo') return { recorte: { usuarios: 'todos' }, nome: 'a base completa' }
    return {
      recorte: {
        usuarios: form.quem === 'todos' ? 'todos' : [pessoa.id],
        categoria: form.tipo === 'todos' ? undefined : form.tipo,
        periodo,
        quem: pessoa?.nome,
      },
      nome: `${form.quem === 'todos' ? 'todos os usuários' : pessoa.nome}, ${rotuloDoPeriodo(periodo).toLowerCase()}`,
    }
  }

  const exportar = async (evento) => {
    evento.preventDefault()
    if (escolher && form.quem === 'um' && !pessoa) {
      setErro('Escolha o usuário.')
      return
    }
    setGerando(true)
    setErro('')
    try {
      const { recorte, nome } = pedido()
      const { envios, total } = await exportarEnvios(recorte)
      aoExportado?.(`Planilha gerada — ${nome}: ${plural(envios, 'envio', 'envios')}, ${reais(total)}.`)
      aoFechar()
    } catch (e) {
      setErro(e.message)
    } finally {
      setGerando(false)
    }
  }

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Exportar para o Excel" largura={500}>
      <form className="formdesp" onSubmit={exportar} noValidate>
        <CampoPastilhas
          rotulo="O que vai na planilha"
          valor={form.origem}
          aoMudar={mudar('origem')}
          opcoes={filtrado ? ORIGENS : ORIGENS.slice(1)}
          dica={
            form.origem === 'tela'
              ? `${plural(daTela?.envios ?? 0, 'envio', 'envios')} de ${plural(
                  daTela?.pessoas ?? 0,
                  'pessoa',
                  'pessoas',
                )}, ${reais(daTela?.total ?? 0)}. ${FORMATO}`
              : form.origem === 'tudo'
                ? `Todos os envios, de todas as pessoas, desde o começo. ${FORMATO}`
                : FORMATO
          }
        />

        {escolher && (
          <CampoPastilhas rotulo="De quem" valor={form.quem} aoMudar={mudar('quem')} opcoes={QUEM} />
        )}

        {escolher && form.quem === 'um' && (
          <CampoSelecao
            rotulo="Usuário"
            value={form.pessoa}
            onChange={(e) => mudar('pessoa')(e.target.value)}
            opcoes={pessoas.map((p) => ({ valor: p.id, rotulo: p.nome }))}
            vazio="Escolha quem..."
          />
        )}

        {escolher && (
          <CampoPastilhas rotulo="Período" valor={form.periodo} aoMudar={mudar('periodo')} opcoes={PERIODOS} />
        )}

        {escolher && form.periodo !== 'tudo' && (
          <div className="formdesp__par">
            {form.periodo === 'mes' && (
              <Seletor
                largo
                valor={String(form.mes)}
                aoMudar={(m) => mudar('mes')(Number(m))}
                opcoes={MESES.map((nome, i) => ({ valor: String(i + 1), rotulo: nome }))}
                aria-label="Mês"
              />
            )}
            <Seletor
              largo
              valor={String(form.ano)}
              aoMudar={(a) => mudar('ano')(Number(a))}
              opcoes={anos}
              aria-label="Ano"
            />
          </div>
        )}

        {escolher && <CampoPastilhas rotulo="Tipo" valor={form.tipo} aoMudar={mudar('tipo')} opcoes={TIPOS} />}

        {erro && (
          <p className="formdesp__erro" role="alert">
            {erro}
          </p>
        )}

        <footer className="formobra__acoes">
          <Button type="submit" loading={gerando}>
            Exportar
          </Button>
        </footer>
      </form>
    </Modal>
  )
}
