import { BrowserWindow } from 'electron'

const FOOTER_TEMPLATE = `
  <div style="width: 100%; font-size: 9px; color: #888; text-align: center; font-family: sans-serif;">
    Page <span class="pageNumber"></span> of <span class="totalPages"></span>
  </div>
`

export async function renderHtmlToPdf(html: string): Promise<Buffer> {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      javascript: false,
      sandbox: true
    }
  })

  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    const buffer = await win.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: FOOTER_TEMPLATE,
      margins: { top: 0.4, bottom: 0.5, left: 0.4, right: 0.4 }
    })
    return buffer
  } finally {
    win.destroy()
  }
}
