import { carregarBiblioteca, carregarLogo } from '@/pages/Ponto/pdfPonto'
import { paraNomeDeArquivo } from '@/utils/planilha'

/* ============================================================
   O certificado interno de uma trilha, em PDF (A4 deitado). O codigo
   e o que ficou guardado na conclusao (treinamento_trilha_conclusao).
   ============================================================ */

const AZUL = [23, 58, 110]
const CINZA = [90, 98, 112]

export async function baixarCertificado({ nome, trilha, treinamentos, codigo, concluidaEm }) {
  await carregarBiblioteca()
  const logo = await carregarLogo()
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape', compress: true })
  const largura = doc.internal.pageSize.getWidth()
  const altura = doc.internal.pageSize.getHeight()
  const meio = largura / 2

  doc.setDrawColor(...AZUL).setLineWidth(2).rect(28, 28, largura - 56, altura - 56)
  doc.setLineWidth(0.6).rect(35, 35, largura - 70, altura - 70)
  /* a logo reduzida tem 600x208 */
  if (logo) doc.addImage(logo, 'PNG', meio - 65, 58, 130, 45)

  const centro = (texto, y, { tamanho, cor = CINZA, estilo = 'normal', limite = largura - 180 }) => {
    doc.setFont('helvetica', estilo).setFontSize(tamanho).setTextColor(...cor)
    const linhas = doc.splitTextToSize(String(texto), limite)
    doc.text(linhas, meio, y, { align: 'center' })
    return y + linhas.length * tamanho * 1.2
  }

  let y = centro('CERTIFICADO DE CONCLUSÃO', 148, { tamanho: 24, cor: AZUL, estilo: 'bold' })
  y = centro('Certificamos que', y + 14, { tamanho: 12 })
  y = centro(nome, y + 14, { tamanho: 22, cor: [20, 24, 32], estilo: 'bold' })
  y = centro('concluiu a trilha de aprendizagem', y + 4, { tamanho: 12 })
  y = centro(trilha, y + 10, { tamanho: 17, cor: AZUL, estilo: 'bold' })

  /* os treinamentos, corridos: cabe a trilha comprida sem outra pagina */
  const espaco = altura - 118 - (y + 12)
  let tamanho = 10.5
  const lista = treinamentos.join('  •  ')
  while (tamanho > 6 && doc.setFontSize(tamanho).splitTextToSize(lista, largura - 180).length * tamanho * 1.2 > espaco) tamanho -= 0.5
  centro(lista, y + 12, { tamanho })

  const dia = new Date(concluidaEm).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })
  centro(`Concluída em ${dia}`, altura - 88, { tamanho: 11, cor: [20, 24, 32] })
  centro(`Certificado interno da LWN Engenharia · código ${codigo}`, altura - 60, { tamanho: 9 })
  doc.save(`certificado-${paraNomeDeArquivo(trilha)}.pdf`)
}
