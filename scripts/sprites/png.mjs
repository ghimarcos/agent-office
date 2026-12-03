// Codifica RGBA cru em PNG (8 bits, cor verdadeira com alfa) sem dependência externa.
import zlib from 'node:zlib'

const TABELA_CRC = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = TABELA_CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function bloco(tipo, dados) {
  const cabecalho = Buffer.alloc(8)
  cabecalho.writeUInt32BE(dados.length, 0)
  cabecalho.write(tipo, 4, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([cabecalho.subarray(4), dados])))
  return Buffer.concat([cabecalho, dados, crc])
}

export function codificarPng(largura, altura, rgba) {
  const passo = largura * 4
  const cru = Buffer.alloc((passo + 1) * altura)
  // Cada linha começa com o byte de filtro; 0 = sem filtro.
  for (let y = 0; y < altura; y++) rgba.copy(cru, y * (passo + 1) + 1, y * passo, (y + 1) * passo)

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(largura, 0)
  ihdr.writeUInt32BE(altura, 4)
  ihdr[8] = 8 // bits por canal
  ihdr[9] = 6 // RGBA

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco('IHDR', ihdr),
    bloco('IDAT', zlib.deflateSync(cru, { level: 9 })),
    bloco('IEND', Buffer.alloc(0)),
  ])
}
