import { useState } from 'react'
import {
  Award,
  Boxes,
  Briefcase,
  Building2,
  CalendarClock,
  Car,
  ChartColumn,
  ChartLine,
  Cloud,
  FileCheck,
  Handshake,
  LayoutGrid,
  Network,
  Package,
  ShieldCheck,
  Star,
  Trophy,
  UserRound,
  Wrench,
} from 'lucide-react'
import { areasDoQuadro, rotuloCurto } from '@/domain/permissoes'
import './QuadroPermissoes.css'

/* o icone do titulo de cada area e o desenho clarinho no canto do cartao */
const DESENHO_DA_AREA = {
  atmosfera: { Icone: Cloud, Fundo: Building2 },
  espaco: { Icone: UserRound, Fundo: CalendarClock },
  admin: { Icone: ShieldCheck, Fundo: Network },
  almoxarife: { Icone: Package, Fundo: Boxes },
  comercial: { Icone: Briefcase, Fundo: Handshake },
  qualidade: { Icone: Award, Fundo: FileCheck },
  tecnica: { Icone: Wrench, Fundo: Car },
  excelencia: { Icone: Star, Fundo: Trophy },
  diretoria: { Icone: ChartColumn, Fundo: ChartLine },
}
const DESENHO_PADRAO = { Icone: LayoutGrid, Fundo: LayoutGrid }

/* a tela com mais permissoes que isto ocupa a largura do cartao, com as
   permissoes em duas colunas ("Criar obra | Editar obras"); as outras
   ficam duas por linha */
const LARGA_A_PARTIR_DE = 4

/**
 * O quadro de permissoes por AREA, como o menu (Atmosfera, Seu espaco,
 * Admin, Almoxarife...), com as telas de cada area e, de cada tela, a
 * caixa que a abre e as permissoes de dentro. A arrumacao mora em
 * AREAS_PERMISSAO (domain/permissoes.js).
 *
 * Dois jeitos de mostrar (`modo`):
 *
 *   'grade' — todas as areas de uma vez, um cartao ao lado do outro (a
 *             tela do setor). Nada fica escondido atras de aba: bate o
 *             olho e ve o setor inteiro. Dentro do cartao as telas vao
 *             duas por linha; a que tem muitas permissoes ocupa a linha
 *             toda e mostra as permissoes em duas colunas.
 *   'abas'  — uma aba por area e uma sub-aba por tela (as Permissoes
 *             especificas, que tem pouco espaco).
 *
 * `grupo` escolhe o que entra: 'principais' (sem as notificacoes no
 * Teams), 'avisos' (so elas — a tela vira so o titulo, porque a caixa que
 * a abre fica na aba das permissoes) ou 'todas'.
 *
 * Cada tela desenha a propria caixa:
 *
 *   chip(chave, rotulo, tipo)  a caixa; tipo 'area' | 'aba' | undefined
 *   contar(chaves)             quantas estao marcadas (o numero da area)
 *   aviso(chaves, { tela, area }) a linha de baixo da tela (a trava), ou null
 */
export default function QuadroPermissoes({ chip, contar, aviso, modo = 'abas', grupo = 'todas' }) {
  const areas = areasDoQuadro(grupo)
  const soAvisos = grupo === 'avisos'

  const numero = (chaves) => {
    const n = contar(chaves)
    return (
      <span className={`permq__conta ${n > 0 ? 'tem' : ''}`.trim()} aria-label={`${n} de ${chaves.length} marcadas`}>
        {n}/{chaves.length}
      </span>
    )
  }

  /* o nome da permissao de dentro: na aba das notificacoes, sem o
     "Receber no Teams" que ja esta no titulo */
  const chipDeDentro = (c) => chip(c, soAvisos ? rotuloCurto(c) : undefined)

  /* a caixa da tela: na aba das notificacoes e so o nome */
  const topoDaTela = (tela) =>
    tela.chave && !soAvisos ? (
      chip(tela.chave, tela.rotulo, 'aba')
    ) : (
      <span className="perm__chip perm__chip--aba perm__chip--fixo">{tela.rotulo}</span>
    )

  const chavesDe = (tela) => [soAvisos ? null : tela.chave, ...tela.alteracoes].filter(Boolean)

  if (modo === 'grade') {
    return (
      <div className={`permg ${soAvisos ? 'permg--avisos' : ''}`.trim()}>
        {areas.map((area) => {
          const { Icone, Fundo } = DESENHO_DA_AREA[area.id] ?? DESENHO_PADRAO
          return (
            <section key={area.id} className="permg__area" aria-labelledby={`permg-${grupo}-${area.id}`}>
              <Fundo className="permg__fundo" aria-hidden="true" strokeWidth={1.1} />
              <header className="permg__cabeca">
                <span className="permg__icone" aria-hidden="true">
                  <Icone size={19} strokeWidth={2.1} />
                </span>
                <h4 id={`permg-${grupo}-${area.id}`}>{area.rotulo}</h4>
                {numero(area.chaves)}
              </header>

              {area.chave && (
                <div className="permg__areaaba">
                  {chip(area.chave, `Área ${area.rotulo.toLowerCase()}`, 'area')}
                  <span className="permg__dica">Abre a área no menu. Embaixo, cada aba de dentro dela.</span>
                </div>
              )}

              <div className="permg__telas">
                {area.telas.map((tela) => {
                  const larga = tela.alteracoes.length >= LARGA_A_PARTIR_DE
                  return (
                    <div key={tela.id} className={`permg__tela ${larga ? 'is-larga' : ''}`.trim()}>
                      <div className="permg__telatopo">{topoDaTela(tela)}</div>
                      {tela.nota && <p className="permg__dica">{tela.nota}</p>}
                      {tela.alteracoes.length > 0 && (
                        <ul className="permg__alts">
                          {tela.alteracoes.map((c) => (
                            <li key={c}>{chipDeDentro(c)}</li>
                          ))}
                        </ul>
                      )}
                      {aviso?.(chavesDe(tela), { tela, area })}
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    )
  }

  return <QuadroEmAbas areas={areas} chip={chip} numero={numero} aviso={aviso} topoDaTela={topoDaTela} chipDeDentro={chipDeDentro} chavesDe={chavesDe} />
}

/** Uma aba por area e, dentro dela, uma sub-aba por tela. */
function QuadroEmAbas({ areas, chip, numero, aviso, topoDaTela, chipDeDentro, chavesDe }) {
  const [areaId, setAreaId] = useState(areas[0]?.id)
  /* a sub-aba aberta em cada area: voltar a area volta onde estava */
  const [telaDe, setTelaDe] = useState({})

  const area = areas.find((a) => a.id === areaId) ?? areas[0]
  if (!area) return null
  const tela = area.telas.find((t) => t.id === telaDe[area.id]) ?? area.telas[0]

  /* setas no teclado andam pelas abas, como numa barra de abas de verdade */
  const andar = (evento, lista, atual, escolher) => {
    if (evento.key !== 'ArrowRight' && evento.key !== 'ArrowLeft') return
    evento.preventDefault()
    const i = lista.findIndex((x) => x.id === atual)
    const prox = lista[(i + (evento.key === 'ArrowRight' ? 1 : lista.length - 1)) % lista.length]
    escolher(prox.id)
    evento.currentTarget.parentElement?.querySelector(`[data-id="${prox.id}"]`)?.focus()
  }

  const escolherTela = (id) => setTelaDe((atual) => ({ ...atual, [area.id]: id }))

  return (
    <div className="permq">
      <div className="permq__areas" role="tablist" aria-label="Áreas do menu">
        {areas.map((a) => (
          <button
            key={a.id}
            type="button"
            role="tab"
            data-id={a.id}
            id={`permq-area-${a.id}`}
            aria-selected={a.id === area.id}
            aria-controls="permq-painel"
            tabIndex={a.id === area.id ? 0 : -1}
            className={`permq__area ${a.id === area.id ? 'is-atual' : ''}`.trim()}
            onClick={() => setAreaId(a.id)}
            onKeyDown={(e) => andar(e, areas, area.id, setAreaId)}
          >
            {a.rotulo}
            {numero(a.chaves)}
          </button>
        ))}
      </div>

      <div className="permq__painel" role="tabpanel" id="permq-painel" aria-labelledby={`permq-area-${area.id}`}>
        {area.chave && (
          <div className="permq__areaaba">
            {chip(area.chave, `Área ${area.rotulo.toLowerCase()}`, 'area')}
            <span className="permq__dica">Abre a área no menu. Embaixo, cada aba de dentro dela.</span>
          </div>
        )}

        <div className="permq__telas" role="tablist" aria-label={`Telas de ${area.rotulo}`}>
          {area.telas.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              data-id={t.id}
              aria-selected={t.id === tela.id}
              tabIndex={t.id === tela.id ? 0 : -1}
              className={`permq__telabotao ${t.id === tela.id ? 'is-atual' : ''}`.trim()}
              onClick={() => escolherTela(t.id)}
              onKeyDown={(e) => andar(e, area.telas, tela.id, escolherTela)}
            >
              {t.rotulo}
              {numero(chavesDe(t))}
            </button>
          ))}
        </div>

        {tela && (
          <section className="permq__tela" aria-label={tela.rotulo}>
            <div className="perm__aba">{topoDaTela(tela)}</div>
            {tela.nota && <p className="permq__dica">{tela.nota}</p>}
            {tela.alteracoes.length > 0 ? (
              <ul className="perm__chips">
                {tela.alteracoes.map((c) => (
                  <li key={c}>{chipDeDentro(c)}</li>
                ))}
              </ul>
            ) : (
              <p className="permq__dica">Esta tela não tem permissão de alteração: marcar a caixa já basta.</p>
            )}
            {aviso?.(chavesDe(tela), { tela, area })}
          </section>
        )}
      </div>
    </div>
  )
}
