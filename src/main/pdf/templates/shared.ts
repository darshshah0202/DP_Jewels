import { getInterFontFaceCss } from '../fonts'
import { formatDate } from '@shared/format'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export { escapeHtml }

export interface ReportShellInput {
  businessName: string
  reportTitle: string
  subtitle?: string
  bodyHtml: string
}

const GENERATED_AT = () => {
  const now = new Date()
  const iso = now.toISOString().slice(0, 10)
  const time = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  return `${formatDate(iso)} ${time}`
}

export function renderReportShell(input: ReportShellInput): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  ${getInterFontFaceCss()}
  * { box-sizing: border-box; }
  body {
    font-family: 'Inter', sans-serif;
    font-size: 11px;
    color: #0f172a;
    margin: 0;
    padding: 0;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid #3157d5;
    padding-bottom: 12px;
    margin-bottom: 20px;
  }
  .business-name { font-size: 16px; font-weight: 600; }
  .report-title { font-size: 13px; font-weight: 500; color: #3157d5; margin-top: 2px; }
  .subtitle { font-size: 10px; color: #5b6474; margin-top: 2px; }
  .generated { font-size: 9px; color: #5b6474; text-align: right; }
  table { width: 100%; border-collapse: collapse; font-size: 10px; }
  th {
    text-align: left;
    font-size: 8.5px;
    text-transform: uppercase;
    letter-spacing: 0.02em;
    color: #5b6474;
    border-bottom: 1px solid #e3e6eb;
    padding: 5px 6px;
  }
  td { padding: 5px 6px; border-bottom: 1px solid #f1f3f6; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .totals td { font-weight: 600; border-top: 2px solid #0f172a; border-bottom: none; }
  .section-title { font-size: 11px; font-weight: 600; margin: 18px 0 8px; }
  .kv { display: grid; grid-template-columns: 140px 1fr; gap: 4px 10px; font-size: 10.5px; margin-bottom: 16px; }
  .kv .k { color: #5b6474; }
  .sig-line { margin-top: 48px; display: flex; justify-content: space-between; }
  .sig-line div { width: 40%; border-top: 1px solid #0f172a; padding-top: 4px; font-size: 9.5px; color: #5b6474; text-align: center; }
  .chip { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 9px; background: #f1f3f6; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="business-name">${escapeHtml(input.businessName)}</div>
      <div class="report-title">${escapeHtml(input.reportTitle)}</div>
      ${input.subtitle ? `<div class="subtitle">${escapeHtml(input.subtitle)}</div>` : ''}
    </div>
    <div class="generated">Generated ${GENERATED_AT()}</div>
  </div>
  ${input.bodyHtml}
</body>
</html>`
}
