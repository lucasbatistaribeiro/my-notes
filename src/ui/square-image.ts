/** Uma cópia pequena e quadrada do meio de uma imagem, como data:. */
export async function squareOf(file: Blob, size: number): Promise<string> {
  const image = new Image()
  // A política de segurança da página não aceita endereços blob:.
  image.src = await new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(reader.result as string)
    reader.onerror = () => fail(reader.error)
    reader.readAsDataURL(file)
  })
  await image.decode()
  // Um SVG pode não ter tamanho.
  const [width, height] = [image.naturalWidth || size, image.naturalHeight || size]
  const side = Math.min(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size)
  return canvas.toDataURL('image/webp', 0.9)
}
