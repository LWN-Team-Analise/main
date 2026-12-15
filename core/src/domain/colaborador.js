/* ============================================================
   O cadastro do colaborador: o que a tela, a API e a planilha do Excel
   dizem do mesmo jeito (atualizacao 75)

   As EMPRESAS (LWN, Análise, F&C...) nao estao aqui: moram no banco
   (empresa_colaborador) e a tela acrescenta, renomeia e exclui.
   ============================================================ */

/** Os regimes de contrato do cadastro. */
export const REGIMES = ['CLT', 'PJ', 'Estágio', 'Jovem Aprendiz']

/** O RG como vai para o banco: so letras e numeros, em maiuscula. */
export const limparRG = (valor) =>
  String(valor ?? '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .slice(0, 14)

const milhares = (digitos) => digitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.')

/**
 * O RG para ler: 12.345.678-9 (o ultimo e o digito, que pode ser X). O de
 * 11 numeros e o CPF, que hoje tambem vale como RG. O que nao tem essa cara
 * (MG-12.345.678, o comeco ainda sendo digitado) sai como veio.
 */
export function formatarRG(valor) {
  const rg = limparRG(valor)
  if (/^\d{11}$/.test(rg)) return rg.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
  if (/^\d{7,9}[0-9X]$/.test(rg)) return `${milhares(rg.slice(0, -1))}-${rg.slice(-1)}`
  const comUF = rg.match(/^([A-Z]{2})(\d{5,10})$/)
  if (comUF) return `${comUF[1]}-${milhares(comUF[2])}`
  return rg
}

/** O RG serve? Vazio serve (o campo e opcional). */
export const rgValido = (valor) => {
  const rg = limparRG(valor)
  return rg === '' || (rg.length >= 5 && /\d{4}/.test(rg))
}
