import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AUTH_EMAIL_TEMPLATES } from "../lib/email/auth-templates";

/** Writes supabase/templates/*.html and subjects.json from the shared layout. */
const outDir = join(process.cwd(), "supabase", "templates");
mkdirSync(outDir, { recursive: true });
const subjects: Record<string, { name: string; subject: string; file: string }> = {};
for (const t of AUTH_EMAIL_TEMPLATES) {
  writeFileSync(join(outDir, t.file), t.html);
  subjects[t.file.replace(/\.html$/, "")] = {
    name: t.name,
    subject: t.subject,
    file: `supabase/templates/${t.file}`,
  };
}
writeFileSync(join(outDir, "subjects.json"), JSON.stringify(subjects, null, 2) + "\n");
console.log(`Wrote ${AUTH_EMAIL_TEMPLATES.length} templates to supabase/templates/`);
