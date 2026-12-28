// Makes a PDF or plain text from the tailored CV.
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import type { TailoredCv } from './types';

// Makes special characters safe for HTML.
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// One part of the CV. Empty parts are left out.
function section(title: string, body: string) {
  return body.trim() ? `<h2>${esc(title)}</h2>${body}` : '';
}

// A list with bullet points.
function bullets(items: string[]) {
  return items.length ? `<ul>${items.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : '';
}

// Writes the CV as an HTML page. The PDF is made from it.
export function tailoredCvHtml(cv: TailoredCv): string {
  // Titles in the language of the CV.
  const tr = cv.language === 'tr';
  const t = {
    profile: tr ? 'Profil' : 'Profile',
    skills: tr ? 'Yetenekler' : 'Skills',
    experience: tr ? 'Deneyim' : 'Experience',
    projects: tr ? 'Projeler' : 'Projects',
    education: tr ? 'Eğitim' : 'Education',
    other: tr ? 'Diğer' : 'Other',
  };
  return `<!DOCTYPE html><html><head><meta charset="utf-8" />
<style>
  @page { margin: 18mm 16mm; }
  body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #1c1e26; font-size: 10.5pt; line-height: 1.4; }
  h1 { font-size: 20pt; margin: 0; }
  .headline { color: #4f46e5; font-weight: 600; margin: 2px 0; }
  .contact { color: #6b7080; font-size: 9.5pt; margin-bottom: 8px; }
  h2 { font-size: 10.5pt; text-transform: uppercase; letter-spacing: .06em; color: #4f46e5;
       border-bottom: 1px solid #e3e5ec; padding-bottom: 2px; margin: 14px 0 6px; }
  .row { display: flex; justify-content: space-between; font-weight: 600; }
  .muted { color: #6b7080; font-weight: 400; }
  ul { margin: 3px 0 8px 16px; padding: 0; }
  li { margin: 1px 0; }
  .skills span { display: inline-block; background: #eef2ff; color: #3730a3; border-radius: 4px;
                 padding: 1px 6px; margin: 0 4px 4px 0; font-size: 9.5pt; }
</style></head><body>
<h1>${esc(cv.name)}</h1>
<div class="headline">${esc(cv.headline)}</div>
<div class="contact">${esc(cv.contact)}</div>
${section(t.profile, `<p>${esc(cv.summary)}</p>`)}
${section(t.skills, cv.skills.length ? `<div class="skills">${cv.skills.map((s) => `<span>${esc(s)}</span>`).join('')}</div>` : '')}
${section(
  t.experience,
  cv.experience
    .map(
      (e) =>
        `<div class="row"><span>${esc(e.title)}${e.organization ? ` · ${esc(e.organization)}` : ''}</span><span class="muted">${esc(e.period)}</span></div>${bullets(e.bullets)}`,
    )
    .join(''),
)}
${section(t.projects, cv.projects.map((p) => `<div class="row"><span>${esc(p.name)}</span></div>${bullets(p.bullets)}`).join(''))}
${section(
  t.education,
  cv.education
    .map((e) => `<div class="row"><span>${esc(e.school)}${e.degree ? ` · <span class="muted">${esc(e.degree)}</span>` : ''}</span><span class="muted">${esc(e.period)}</span></div>`)
    .join(''),
)}
${section(t.other, bullets(cv.other))}
</body></html>`;
}

/** Creates a PDF of the tailored CV and opens the share sheet (or the print dialog on web). */
export async function shareTailoredCv(cv: TailoredCv) {
  // The page that becomes a PDF.
  const html = tailoredCvHtml(cv);
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Share CV' });
  } else {
    await Print.printAsync({ uri });
  }
}

/** Plain text version for copying into application forms. */
export function tailoredCvText(cv: TailoredCv): string {
  // The text line by line.
  const lines = [cv.name, cv.headline, cv.contact, '', cv.summary, '', cv.skills.join(' · ')];
  for (const e of cv.experience) {
    lines.push('', `${e.title} – ${e.organization} (${e.period})`, ...e.bullets.map((b) => `• ${b}`));
  }
  for (const p of cv.projects) lines.push('', p.name, ...p.bullets.map((b) => `• ${b}`));
  for (const e of cv.education) lines.push('', `${e.school} – ${e.degree} (${e.period})`);
  if (cv.other.length) lines.push('', ...cv.other.map((o) => `• ${o}`));
  return lines.join('\n');
}
