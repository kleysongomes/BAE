/**
 * Reduz uma imagem enviada pelo administrador e devolve um data URL pequeno o bastante para
 * caber num documento do Firestore (limite de 1 MB por documento; o projeto não usa o Storage).
 */
export async function compressImage(file: File, opts: { maxWidth?: number; maxHeight?: number; maxChars?: number } = {}): Promise<string> {
  const { maxWidth = 1600, maxHeight = 1600, maxChars = 700_000 } = opts
  if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem (JPG, PNG ou WebP).')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('Não foi possível abrir essa imagem.'))
      i.src = url
    })
    let scale = Math.min(1, maxWidth / img.naturalWidth, maxHeight / img.naturalHeight)
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Seu navegador não conseguiu processar a imagem.')
    // Diminui qualidade e, se preciso, tamanho até caber
    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.85, 0.75, 0.65]) {
        let data = canvas.toDataURL('image/webp', quality)
        if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', quality)
        if (data.length <= maxChars) return data
      }
      scale *= 0.8
    }
    throw new Error('A imagem é grande demais. Tente uma menor.')
  } finally {
    URL.revokeObjectURL(url)
  }
}
