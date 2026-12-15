import { useCallback, useState } from 'react'
import useOutlook from '@/hooks/useOutlook'
import { conectarTeams, inicioConexaoTeams } from '@/services/pushService'

/**
 * Conectar a conta que manda as mensagens no Teams (server/teams.js) — nao e
 * o "Entrar com o Outlook", que vincula a conta de cada pessoa. So quem tem
 * acesso total conecta; a API confere.
 *
 *     const { conectar, ocupado, erro } = useContaDoTeams(aoConectar)
 */
export default function useContaDoTeams(aoConectar) {
  const { abrir } = useOutlook()
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  const conectar = useCallback(async () => {
    setErro('')
    setOcupado(true)
    try {
      const { codigo, redirecionar } = await abrir(inicioConexaoTeams)
      await conectarTeams(codigo, redirecionar)
      await aoConectar?.()
    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupado(false)
    }
  }, [abrir, aoConectar])

  return { conectar, ocupado, erro }
}
