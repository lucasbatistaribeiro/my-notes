/** Monta os PDFs dos testes, sem depender de outro programa. */

/** Junta os objetos num arquivo. Os textos vão em latin1, como o WinAnsiEncoding do PDF. */
function build(objects, root, more = '') {
  const parts = [Buffer.from('%PDF-1.7\n%âãÏÓ\n', 'latin1')]
  let at = parts[0].length
  const offsets = objects.map((object, i) => {
    const start = at
    const data = Buffer.from(`${i + 1} 0 obj\n${object}\nendobj\n`, 'latin1')
    parts.push(data)
    at += data.length
    return start
  })
  const table = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  parts.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objects.length + 1} /Root ${root} 0 R ${more}>>\nstartxref\n${at}\n%%EOF\n`, 'latin1'))
  return Buffer.concat(parts)
}
const stream = (text, dict = '') => `<< ${dict} /Length ${Buffer.byteLength(text, 'latin1')} >>\nstream\n${text}\nendstream`
const HELVETICA = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
const write = (lines, x = 72, y = 740) => `BT /F1 14 Tf 18 TL ${x} ${y} Td ${lines.map((line) => `(${line.replace(/[\\()]/g, '\\$&')}) Tj T*`).join(' ')} ET`

const GROUP = 50

/**
 * Um livro com uma linha de texto por item. wide diz quais páginas são deitadas, notes traz anotações por página
 * (P12 vira a referência da página 12) e padding engorda cada página, para imitar um arquivo grande.
 */
export function book(pages, { wide = [], notes = {}, padding = 0, root = '', trailer = '', font = HELVETICA, resources = '', extra = [] } = {}) {
  // As páginas ficam em grupos, como nos PDFs de verdade. Sem isso, achar a última exige passar por todas.
  const groups = Math.ceil(pages.length / GROUP)
  const first = 4 + groups
  const pageAt = (number) => `${first + (number - 1) * 2} 0 R`
  const range = (length, item) => Array.from({ length }, (_, i) => item(i)).join(' ')
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R ${root} >>`,
    `<< /Type /Pages /Count ${pages.length} /Kids [${range(groups, (i) => `${4 + i} 0 R`)}] >>`,
    font
  ]
  for (let i = 0; i < groups; i++) {
    const count = Math.min(GROUP, pages.length - i * GROUP)
    objects.push(`<< /Type /Pages /Parent 2 0 R /Count ${count} /Kids [${range(count, (j) => pageAt(i * GROUP + j + 1))}] >>`)
  }
  pages.forEach((lines, i) => {
    const size = wide.includes(i + 1) ? '842 595' : '595 842'
    const annots = (notes[i + 1] ?? []).map((note) => note.replace(/P(\d+)/g, (_, number) => pageAt(Number(number))))
    objects.push(`<< /Type /Page /Parent ${4 + Math.floor(i / GROUP)} 0 R /MediaBox [0 0 ${size}] /Resources << /Font << /F1 3 0 R >> ${resources} >> /Contents ${first + i * 2 + 1} 0 R /Annots [${annots.join(' ')}] >>`)
    objects.push(stream(typeof lines === 'string' ? lines : write(lines, 72, wide.includes(i + 1) ? 500 : 740) + (padding ? `\n%${'x'.repeat(padding)}` : '')))
  })
  return build([...objects, ...extra], 1, trailer)
}
const link = (y, action) => `<< /Type /Annot /Subtype /Link /Rect [72 ${y} 300 ${y + 20}] /Border [0 0 0] ${action} >>`

/** Os arquivos do cofre de teste. */
export const pdfFiles = () => {
  const story = Array.from({ length: 60 }, (_, i) => [`Capítulo ${i + 1}`, 'Uma linha comum do livro.', ...([3, 20, 45].includes(i + 1) ? ['Aqui tem uma Jabuticába madura.'] : [])])
  const whole = book(story, {
    wide: [5],
    notes: {
      1: [
        link(600, '/A << /S /URI /URI (https://exemplo.com/pagina) >>'),
        link(560, '/Dest [P40 /XYZ 0 842 null]'),
        link(520, '/A << /S /URI /URI (file:///C:/Windows/notepad.exe) >>'),
        link(480, '/A << /S /JavaScript /JS (this.submitForm\\("https://exemplo.com/script"\\)) >>'),
        link(440, '/A << /S /Launch /F (C:/Windows/notepad.exe) >>')
      ],
      2: ['<< /Type /Annot /Subtype /Text /Rect [300 700 320 720] /Contents (Um coment\xe1rio) /T (Ana) >>']
    },
    root: '/OpenAction << /S /JavaScript /JS (app.launchURL\\("https://exemplo.com/abrir"\\)) >>'
  })
  return {
    'Livro.pdf': whole,
    // Letras japonesas sem a fonte dentro do arquivo, e uma imagem de fax toda preta.
    'Especial.pdf': book(['BT /F1 24 Tf 72 700 Td <93FA967B> Tj ET q 200 0 0 200 72 400 cm /Im Do Q'], {
      font: '<< /Type /Font /Subtype /Type0 /BaseFont /MS-Gothic /Encoding /90ms-RKSJ-H /DescendantFonts [8 0 R] >>',
      resources: '/XObject << /Im 7 0 R >>',
      extra: [
        stream('\xff\x00\x10\x01', '/Type /XObject /Subtype /Image /Width 8 /Height 8 /BitsPerComponent 1 /ColorSpace /DeviceGray /Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns 8 /Rows 8 /BlackIs1 true >>'),
        '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /MS-Gothic /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 2 >> /FontDescriptor 9 0 R >>',
        '<< /Type /FontDescriptor /FontName /MS-Gothic /Flags 4 /FontBBox [0 -137 1000 859] /ItalicAngle 0 /Ascent 859 /Descent -137 /CapHeight 700 /StemV 80 >>'
      ]
    }),
    // 1.500 páginas e uns 30 MB.
    'Grande.pdf': book(Array.from({ length: 1500 }, (_, i) => [`Folha ${i + 1}`]), { padding: 20_000 }),
    'Senha.pdf': book([['segredo']], {
      trailer: `/ID [<${'ab'.repeat(16)}> <${'ab'.repeat(16)}>] /Encrypt << /Filter /Standard /V 1 /R 2 /Length 40 /P -4 /O <${'12'.repeat(32)}> /U <${'34'.repeat(32)}> >> `
    }),
    'Quebrado.pdf': 'isto não é um PDF',
    'Vazio.pdf': '',
    'Cortado.pdf': whole.subarray(0, whole.length >> 1)
  }
}
