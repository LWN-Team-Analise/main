import { Navigate, useParams } from 'react-router-dom'
import AppShell from '@/components/AppShell/AppShell'
import { TELAS_EM_BRANCO } from '@/domain/excelencia'

/**
 * /app/excelencia/:tela — as telas da Area da excelencia que ainda nao tem
 * conteudo: so o nome, e o resto em branco (domain/excelencia.js).
 */
export default function TelaEmBranco() {
  const { tela: id } = useParams()
  const tela = TELAS_EM_BRANCO.find((t) => t.id === id)
  if (!tela) return <Navigate to="/app" replace />
  return (
    <AppShell>
      <h1 className="tela__titulo">{tela.rotulo}</h1>
    </AppShell>
  )
}
