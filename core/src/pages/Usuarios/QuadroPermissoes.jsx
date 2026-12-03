import { useState } from 'react'
import { AREAS_PERMISSAO } from '@/domain/permissoes'
import './QuadroPermissoes.css'

/**
 * O quadro de permissoes por AREA, como o menu: uma aba por area
 * (Atmosfera, Seu espaco, Admin, Almoxarife...) e, dentro dela, uma
 * sub-aba por tela, com a caixa que abre a tela e as permissoes de dentro.
 * A arrumacao mora em AREAS_PERMISSAO (domain/permissoes.js).
 *
 * Serve a tela do setor e o editor das Permissoes especificas: cada uma
 * desenha a propria caixa.
 *
 *   chip(chave, rotulo, tipo)  a caixa; tipo 'area' | 'aba' | undefined
 *   contar(chaves)             quantas estao marcadas (o numero da aba)
 *   aviso(chaves)              a linha de baixo da tela (a trava), ou null
 */
export default function QuadroPermissoes({ chip, contar, aviso }) {
  const [areaId, setAreaId] = useState(AREAS_PERMISSAO[0]?.id)
  /* a sub-aba aberta em cada area: voltar a area volta onde estava */
  const [telaDe, setTelaDe] = useState({})

  const area = AREAS_PERMISSAO.find((a) => a.id === areaId) ?? AREAS_PERMISSAO[0]
  if (!area) return null
  const tela = area.telas.find((t) => t.id === telaDe[area.id]) ?? area.telas[0]
  const chavesDaTela = tela ? [tela.chave, ...tela.alteracoes].filter(Boolean) : []

  const numero = (chaves) => {
    const n = contar(chaves)
    return (
      <span className={`permq__conta ${n > 0 ? 'tem' : ''}`.trim()} aria-label={`${n} de ${chaves.length} marcadas`}>
        {n}/{chaves.length}
      </span>
    )
  }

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
        {AREAS_PERMISSAO.map((a) => (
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
            onKeyDown={(e) => andar(e, AREAS_PERMISSAO, area.id, setAreaId)}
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
          {area.telas.map((t) => {
            const chaves = [t.chave, ...t.alteracoes].filter(Boolean)
            return (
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
                {numero(chaves)}
              </button>
            )
          })}
        </div>

        {tela && (
          <section className="permq__tela" aria-label={tela.rotulo}>
            <div className="perm__aba">
              {tela.chave ? (
                chip(tela.chave, tela.rotulo, 'aba')
              ) : (
                <span className="perm__chip perm__chip--aba perm__chip--fixo">{tela.rotulo}</span>
              )}
            </div>
            {tela.nota && <p className="permq__dica">{tela.nota}</p>}
            {tela.alteracoes.length > 0 ? (
              <ul className="perm__chips">
                {tela.alteracoes.map((c) => (
                  <li key={c}>{chip(c)}</li>
                ))}
              </ul>
            ) : (
              <p className="permq__dica">Esta tela não tem permissão de alteração: marcar a caixa já basta.</p>
            )}
            {aviso?.(chavesDaTela)}
          </section>
        )}
      </div>
    </div>
  )
}
