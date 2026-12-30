import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import Button from '@/components/Button/Button'
import { CampoDinheiro, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { Erro, useEnvio } from '@/components/Quadro/Quadro'
import { MODULO_POR_ID, comUnidade } from '@/domain/registrosExcelencia'
import { Colunas } from '@/pages/Home/graficos'
import { excluirValor, lancarValor } from '@/services/excelenciaService'
import { dataBR, hojeISO, reais } from '@/utils/formato'

/* ============================================================
   Os numeros de um registro: a medicao de cada mes (indicador), de cada dia
   (meta) ou os gastos (orcamento). Medir de novo o mesmo dia troca o valor.
   ============================================================ */

export const mesPorExtenso = (dia) => {
  const texto = new Date(`${dia.slice(0, 7)}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return texto[0].toUpperCase() + texto.slice(1)
}
export const mesCurto = (dia) => new Date(`${dia.slice(0, 7)}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')

/* os ultimos 24 meses, do mais novo ao mais antigo */
const MESES_ATRAS = () => {
  const [ano, mes] = hojeISO().split('-').map(Number)
  return Array.from({ length: 24 }, (_, i) => {
    const dia = new Date(Date.UTC(ano, mes - 1 - i, 1)).toISOString().slice(0, 7)
    return { valor: dia, rotulo: mesPorExtenso(dia) }
  })
}

const TEXTOS = {
  mes: { titulo: 'Medições', botao: 'Registrar medição', vazio: 'Nenhuma medição ainda.' },
  dia: { titulo: 'Medições', botao: 'Registrar medição', vazio: 'Nenhuma medição ainda.' },
  gasto: { titulo: 'Gastos lançados', botao: 'Lançar gasto', vazio: 'Nenhum gasto lançado.' },
}

export default function Medicoes({ registro: r, executa, aoTrocar }) {
  const tipo = MODULO_POR_ID[r.modulo].valores
  const textos = TEXTOS[tipo]
  const gasto = tipo === 'gasto'
  const [form, setForm] = useState({ dia: tipo === 'mes' ? hojeISO().slice(0, 7) : hojeISO(), valor: '', centavos: null, descricao: '' })
  const { enviando, erro, enviar } = useEnvio()
  const mudar = (campo) => (v) => setForm((f) => ({ ...f, [campo]: v?.target ? v.target.value : (v ?? '') }))
  const mostrar = (v) => (gasto ? reais(v) : comUnidade(v, r.dados.unidade))
  const ultimos = r.valores.slice(-12)

  return (
    <section>
      <h3>{textos.titulo}</h3>
      {/* o grafico so com o que da para desenhar a partir do zero */}
      {!gasto && ultimos.length > 1 && ultimos.every((v) => v.valor >= 0) && ultimos.some((v) => v.valor > 0) && (
        <Colunas
          alturaTotal={210}
          referencia={tipo === 'mes' ? Number(r.dados.meta) : Number(r.dados.alvo)}
          rotuloReferencia="meta"
          semValores
          itens={ultimos.map((v) => ({
            chave: v.id,
            titulo: tipo === 'mes' ? mesPorExtenso(v.dia) : dataBR(v.dia),
            rotulo: tipo === 'mes' ? mesCurto(v.dia) : dataBR(v.dia).slice(0, 5),
            sub: v.dia.slice(0, 4),
            valor: v.valor,
            texto: mostrar(v.valor),
          }))}
        />
      )}
      {r.valores.length === 0 ? (
        <p className="dvazio">{textos.vazio}</p>
      ) : (
        <ul className="exc-valores">
          {[...r.valores].reverse().map((v) => (
            <li key={v.id}>
              <span>{tipo === 'mes' ? mesPorExtenso(v.dia) : dataBR(v.dia)}</span>
              <strong>{mostrar(v.valor)}</strong>
              <small>{[v.descricao, v.por].filter(Boolean).join(' · ')}</small>
              {executa && (
                <button
                  type="button"
                  className="exc-lista__botao"
                  disabled={enviando}
                  aria-label={`Excluir ${mostrar(v.valor)} de ${dataBR(v.dia)}`}
                  onClick={() => enviar(async () => aoTrocar(await excluirValor(r, v.id)))}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {executa && (
        <form
          className="exc-lancar"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            enviar(async () => {
              aoTrocar(await lancarValor(r, { dia: form.dia, valor: gasto ? form.centavos / 100 : form.valor, descricao: form.descricao }))
              setForm((f) => ({ ...f, valor: '', centavos: null, descricao: '' }))
            })
          }}
        >
          {tipo === 'mes' ? (
            <CampoSelecao rotulo="Mês" opcoes={MESES_ATRAS()} value={form.dia} onChange={mudar('dia')} />
          ) : (
            <CampoData rotulo="Data" valor={form.dia} aoMudar={mudar('dia')} max={hojeISO()} />
          )}
          {gasto ? (
            <CampoDinheiro rotulo="Valor" centavos={form.centavos} aoMudar={(v) => setForm((f) => ({ ...f, centavos: v }))} />
          ) : (
            <CampoTexto rotulo="Valor" inputMode="decimal" value={form.valor} onChange={(e) => mudar('valor')(e.target.value.replace(/[^\d.,-]/g, '').slice(0, 18))} />
          )}
          <CampoTexto rotulo={gasto ? 'Com o quê' : 'Observação'} value={form.descricao} onChange={mudar('descricao')} maxLength={300} />
          <Button type="submit" loading={enviando} disabled={gasto ? !form.centavos || !form.descricao.trim() : form.valor === ''}>
            {textos.botao}
          </Button>
        </form>
      )}
      <Erro>{erro}</Erro>
    </section>
  )
}
