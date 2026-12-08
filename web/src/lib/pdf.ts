import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

export { pdfjsLib }
export type PDFDocumentProxy = pdfjsLib.PDFDocumentProxy

export const OPTIONS_PDF = {
  cMapUrl: './pdfjs/cmaps/',
  cMapPacked: true,
  standardFontDataUrl: './pdfjs/standard_fonts/',
}

export function chargerPdf(livre: string, numero: string | number) {
  return pdfjsLib.getDocument({ url: `pdf/${livre}/${numero}.pdf`, ...OPTIONS_PDF }).promise
}

/** Échelle de rendu : plus fine que l'écran pour rester net au zoom, bornée pour iOS. */
export function echelleRendu(largeurPage: number, hauteurPage: number, largeurCss: number) {
  const densite = Math.min((window.devicePixelRatio || 1) * 1.5, 4)
  let echelle = (largeurCss * densite) / largeurPage
  const maxPixels = 16_000_000
  if (largeurPage * hauteurPage * echelle * echelle > maxPixels) {
    echelle = Math.sqrt(maxPixels / (largeurPage * hauteurPage))
  }
  return echelle
}
