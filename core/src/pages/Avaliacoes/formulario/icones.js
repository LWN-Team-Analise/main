import {
  CalendarDays,
  CircleDot,
  Gauge,
  ListOrdered,
  Paperclip,
  Rows3,
  SeparatorHorizontal,
  SquareCheckBig,
  SquareChevronDown,
  Star,
  TextCursorInput,
} from 'lucide-react'

/* o desenho de cada item do "Adicionar pergunta" (MENU, domain/formularioEquipe.js) */
export default {
  unica: CircleDot,
  varias: SquareCheckBig,
  suspensa: SquareChevronDown,
  texto: TextCursorInput,
  nota: Star,
  data: CalendarDays,
  ranking: ListOrdered,
  likert: Rows3,
  nps: Gauge,
  arquivo: Paperclip,
  secao: SeparatorHorizontal,
}
