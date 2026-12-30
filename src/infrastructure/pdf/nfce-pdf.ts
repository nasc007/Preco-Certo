/**
 * Extração de texto do PDF da consulta pública da NFC-e, 100% no
 * aparelho (pdf.js). É o caminho que funciona quando a SEFAZ não
 * deixa baixar o XML sem certificado: a pessoa imprime/salva a
 * página da consulta em PDF e importa o arquivo aqui.
 *
 * - A biblioteca só é carregada quando a pessoa usa o recurso
 *   (import dinâmico) e o worker é servido pelo próprio site em
 *   `pdf/` — gerado no build a partir da dependência, sem CDN e sem
 *   API paga, fora do precache (baixa sob demanda e fica no cache do
 *   service worker depois do primeiro uso).
 * - O arquivo nunca sai do aparelho e não é guardado.
 * - As linhas são reconstruídas pela posição (y, depois x): na ordem
 *   crua do PDF, os valores da coluna da direita vêm antes dos
 *   rótulos; ordenando por posição, "Valor total R$: 109,29" e os
 *   itens voltam a ficar na mesma linha, como na página.
 */

interface PdfTextItemLike {
  str: string
  transform: number[]
}

export function pdfItemsToLines(items: PdfTextItemLike[]): string[] {
  const positioned = items
    .filter((item) => item.str.trim().length > 0)
    .map((item) => ({ text: item.str.trim(), x: item.transform[4], y: item.transform[5] }))
    .sort((a, b) => b.y - a.y || a.x - b.x)

  const rows: Array<{ y: number; parts: Array<{ text: string; x: number }> }> = []
  for (const item of positioned) {
    const row = rows.find((candidate) => Math.abs(candidate.y - item.y) <= 2)
    if (row) row.parts.push(item)
    else rows.push({ y: item.y, parts: [item] })
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map((row) =>
      row.parts
        .sort((a, b) => a.x - b.x)
        .map((part) => part.text)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
}

export async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdf/pdf.worker.min.mjs',
    document.baseURI,
  ).href
  const data = new Uint8Array(await file.arrayBuffer())
  const loadingTask = pdfjs.getDocument({ data })
  try {
    const doc = await loadingTask.promise
    const lines: string[] = []
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber)
      const textContent = await page.getTextContent()
      const items = textContent.items.filter(
        (item): item is PdfTextItemLike & typeof item => 'str' in item,
      )
      lines.push(...pdfItemsToLines(items))
    }
    return lines.join('\n')
  } finally {
    await loadingTask.destroy().catch(() => undefined)
  }
}
