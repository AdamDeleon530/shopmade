// Builds e2e-results/report.html from the per-site JSON files. Run: npx tsx e2e/report.ts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const dir = 'e2e-results/sites'
const rows = readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')))
const order = { fail: 0, review: 1, blocked: 2, pass: 3 } as Record<string, number>
rows.sort((a, b) => order[a.verdict]! - order[b.verdict]! || a.store.localeCompare(b.store))
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const size = (g: any) => g ? `${g.width ?? '?'} × ${g.depth ?? '?'} × ${g.height ?? '?'} in` : '—'
const count = (v: string) => rows.filter(r => r.verdict === v).length

const html = `<!doctype html><meta charset="utf-8"><title>Shopmade store test</title>
<style>body{font:15px/1.45 system-ui;margin:24px;color:#14233F;background:#EEF1F4}h1{margin:0 0 4px}table{border-collapse:collapse;width:100%;background:#fff}
td,th{border-bottom:1px solid #d5dbe3;padding:8px;vertical-align:top;text-align:left}th{background:#F7F8FA}.v{font-weight:700;border-radius:99px;padding:2px 10px}
.pass{background:#DDF1E5}.fail{background:#F6DAD7}.blocked{background:#E6E9EE}.review{background:#FBF0C4}img{width:220px;border:1px solid #ccd;border-radius:8px}small{color:#5B6474}</style>
<h1>Store test</h1><p>${rows.length} pages · ${count('pass')} pass · ${count('fail')} fail · ${count('review')} to review · ${count('blocked')} blocked · ${new Date().toLocaleString()}</p>
<table><tr><th>Result</th><th>Page</th><th>What we read</th><th>Drawing</th><th>Screenshot</th></tr>
${rows.map(r => `<tr><td><span class="v ${r.verdict}">${r.verdict}</span>${r.problems?.length ? `<ul>${r.problems.map((p: string) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}</td>
<td><b>${esc(r.store)}</b><br><a href="${esc(r.url)}">${esc(r.product?.title || r.id)}</a><br><small>${esc(r.why)}${r.trap ? `<br>Trap: ${esc(r.trap)}` : ''}</small></td>
<td>${r.product?.blocked ? `Blocked: ${esc(r.product.blocked.reason)} ${esc(r.product.blocked.status)}` : `Size: <b>${size(r.got)}</b> <small>${esc(r.product?.dims?.raw ?? '')}</small><br>
Sources: ${esc((r.product?.sources ?? []).join(', '))}<br>Details: ${esc((r.product?.measurements ?? []).slice(0, 6).map((m: any) => `${m.label} ${m.inches ?? m.text}`).join('; '))}<br>
Materials: ${esc((r.product?.materials ?? []).join(', '))}<br><small>${r.product?.specsCount ?? 0} spec rows · ${r.product?.photos ?? 0} photos · ${r.seconds}s</small>`}</td>
<td>${r.drawing?.readings?.length ? r.drawing.readings.flatMap((d: any) => d.pieces).map((p: any) => `<b>${esc(p.name)}</b> ${size(p.overall)}`).join('<br>') + (r.drawing.readings.flatMap((d: any) => d.checks).filter((c: any) => !c.ok).map((c: any) => `<br><small>⚠ ${esc(c.math)} vs ${c.printed}</small>`).join('')) : r.product?.diagrams?.length ? `<small>${r.drawing?.limited ? 'limit reached' : 'found, not read'}</small>` : '—'}</td>
<td><img src="${esc(r.screenshot)}" loading="lazy"></td></tr>`).join('\n')}
</table>`
writeFileSync('e2e-results/report.html', html)
console.log(`Report: e2e-results/report.html (${rows.length} pages)`)
