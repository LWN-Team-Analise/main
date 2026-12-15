/* O texto do formulario da equipe: os enderecos viram link, como no Forms. */

const ENDERECO = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g

export function comLinks(texto) {
  return String(texto ?? '')
    .split(ENDERECO)
    .map((pedaco, i) =>
      i % 2 === 1 ? (
        <a key={i} href={pedaco} target="_blank" rel="noreferrer noopener">
          {pedaco}
        </a>
      ) : (
        pedaco
      ),
    )
}

/** 1536 -> "2 KB"; vazio quando nao se sabe. */
export function tamanhoDoArquivo(bytes) {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}
