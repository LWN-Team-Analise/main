/**
 * Os checks que uma obra enxerga, em SQL. E a mesma conta da tela
 * (roteiroVigente, em src/domain/obras.js): se as duas divergirem, a tela
 * mostra um check que a API nao acha.
 *
 *   obra comum        os do modelo que valiam quando ela nasceu;
 *   checks proprios   as copias dela (atualizacao 18);
 *   as duas           e os que entraram no modelo DEPOIS dela, quando marcados
 *                     para valer nas obras antigas (nas_antigas, atualizacao
 *                     85). Esses nao seguram etapa nenhuma: so a conclusao.
 */

/* o banco sem a atualizacao 85 nao tem a coluna: pelo jsonb ela vem nula */
const nasAntigas = (ck) => `(to_jsonb(${ck}) ->> 'nas_antigas') = 'true'`

/** A condicao "a obra `o` enxerga o check `ck`" (apelidos de obra e de etapa_check). */
export const enxergaCheck = (o, ck) => `(
  CASE WHEN ${o}.checks_proprios
       THEN ${ck}.obra_id = ${o}.id AND ${ck}.vigente_ate IS NULL
       ELSE ${ck}.obra_id IS NULL
            AND ${ck}.vigente_de <= ${o}.criado_em
            AND (${ck}.vigente_ate IS NULL OR ${o}.criado_em < ${ck}.vigente_ate)
  END
  OR (${ck}.obra_id IS NULL AND ${o}.criado_em < ${ck}.vigente_de AND ${nasAntigas(ck)}
      AND NOT EXISTS (SELECT 1 FROM etapa_check copia
                       WHERE copia.obra_id = ${o}.id AND copia.origem_id = ${ck}.id))
)`

/** A condicao "o check `ck` entrou depois da obra `o`": nao segura a etapa. */
export const entrouDepois = (o, ck) => `${ck}.vigente_de > ${o}.criado_em`
