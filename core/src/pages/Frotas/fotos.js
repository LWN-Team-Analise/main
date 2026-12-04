import { FOTO_BYTES_MAXIMOS, bytesDoDataUrl } from '@/domain/frotas'
import { ImagemInvalida, carregar } from '@/utils/imagem'

/**
 * A foto do carro pronta para enviar: JPEG, reduzida no proprio
 * aparelho, no MENOR tamanho que ainda se le.
 *
 * Foto de celular tem 4000px e 4-8 MB. Ela vai para o PDF do registro no
 * SharePoint (server/frotaSharePoint.js) do jeito que sai daqui, entao
 * quanto menor, menos espaco: 1024px de lado ainda mostra a placa, um
 * risco na lataria e o numero do painel, e fica perto de 100-200 KB.
 * Passando do ALVO, ela desce de tamanho; o teto do servidor
 * (FOTO_BYTES_MAXIMOS) e so a garantia.
 */
const ALVO = 200 * 1024
const TENTATIVAS = [
  { lado: 1024, qualidade: 0.6 },
  { lado: 900, qualidade: 0.55 },
  { lado: 800, qualidade: 0.5 },
  { lado: 640, qualidade: 0.5 },
]

export async function prepararFoto(arquivo) {
  if (!arquivo?.type?.startsWith('image/')) throw new ImagemInvalida('Escolha uma foto.')
  if (arquivo.size > 40 * 1024 * 1024) throw new ImagemInvalida('A foto é grande demais.')

  const url = URL.createObjectURL(arquivo)
  try {
    const img = await carregar(url)
    let menor = null
    for (const { lado, qualidade } of TENTATIVAS) {
      const escala = Math.min(1, lado / Math.max(img.width, img.height))
      const tela = document.createElement('canvas')
      tela.width = Math.max(1, Math.round(img.width * escala))
      tela.height = Math.max(1, Math.round(img.height * escala))
      const ctx = tela.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, tela.width, tela.height)
      ctx.drawImage(img, 0, 0, tela.width, tela.height)
      const conteudo = tela.toDataURL('image/jpeg', qualidade)
      const bytes = bytesDoDataUrl(conteudo)
      if (bytes <= ALVO) return conteudo
      if (!menor || bytes < menor.bytes) menor = { conteudo, bytes }
    }
    /* nenhuma chegou no alvo: a menor, se couber no teto do servidor */
    if (menor && menor.bytes <= FOTO_BYTES_MAXIMOS) return menor.conteudo
    throw new ImagemInvalida('Não foi possível reduzir esta foto. Tire outra.')
  } catch (erro) {
    if (erro instanceof ImagemInvalida) throw erro
    throw new ImagemInvalida('Não foi possível ler esta foto. Tire outra.')
  } finally {
    URL.revokeObjectURL(url)
  }
}
