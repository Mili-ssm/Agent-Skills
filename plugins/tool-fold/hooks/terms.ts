// Comparable terms of a short work summary written in Spanish or English (or both): folded, stemmed, synonyms merged.
// Pure: no engine, no store. Similarity (Jaccard over these terms) lives in estimates.tsx.

const STOPWORDS = new Set([
  // English
  'the', 'and', 'for', 'with', 'from', 'into', 'run', 'runs', 'running', 'that', 'this', 'are', 'was', 'all', 'any', 'you', 'your', 'its', 'our', 'not', 'but', 'then', 'than', 'will', 'should', 'also', 'each', 'use', 'using',
  // Spanish (accents already folded)
  'les', 'los', 'las', 'del', 'para', 'con', 'por', 'una', 'uno', 'que', 'ejecuta', 'ejecutar', 'ejecutando', 'como', 'sobre', 'entre', 'sin', 'todo', 'toda', 'todos', 'todas', 'este', 'esta', 'esto', 'ese', 'esa', 'muy', 'hay', 'tambien', 'desde', 'hasta', 'usar', 'usando',
])

// Words of one meaning, any language; the first is the canonical English term. Listed words are stemmed like the text.
// A word belongs to one group only (the tests check it).
export const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['test', 'prueba', 'probar', 'testear'],
  ['write', 'rewrite', 'escribir', 'reescribir', 'redactar', 'reescribe'],
  ['read', 'leer', 'lee', 'lectura'],
  ['review', 'revisar', 'revision', 'inspect', 'inspeccionar'],
  ['fix', 'arreglar', 'corregir', 'correccion', 'repair', 'reparar', 'solucionar'],
  ['implement', 'implementar', 'implementacion'],
  ['refactor', 'refactorizar', 'refactorizacion'],
  ['search', 'buscar', 'busqueda', 'find', 'encontrar', 'localizar'],
  ['plan', 'planificar', 'planning', 'planificacion', 'planear'],
  ['document', 'documentar', 'documento', 'documentacion', 'docs', 'doc'],
  ['analyze', 'analyse', 'analizar', 'analisis', 'analysis'],
  ['research', 'investigar', 'investigacion', 'estudiar', 'study'],
  ['migrate', 'migrar', 'migracion', 'migration'],
  ['update', 'actualizar', 'actualizacion', 'upgrade'],
  ['delete', 'borrar', 'eliminar', 'remove', 'quitar'],
  ['create', 'crear', 'creacion', 'generate', 'generar', 'add', 'agregar', 'anadir'],
  ['check', 'verificar', 'comprobar', 'validar', 'validate', 'verify', 'verificacion'],
  ['split', 'dividir', 'separar', 'division'],
  ['error', 'bug', 'fallo', 'falla', 'defecto', 'defect'],
  ['change', 'cambiar', 'cambio', 'modificar', 'modify', 'edit', 'editar'],
  ['move', 'mover', 'trasladar'],
  ['rename', 'renombrar'],
  ['summarize', 'resumir', 'summary', 'resumen'],
  ['explain', 'explicar', 'explicacion'],
  ['install', 'instalar', 'instalacion'],
  ['deploy', 'desplegar', 'despliegue', 'publicar', 'publish', 'release'],
  ['config', 'configurar', 'configuracion', 'configure', 'configuration'],
  ['compare', 'comparar', 'comparacion'],
  ['optimize', 'optimizar', 'optimizacion', 'performance', 'rendimiento'],
  ['clean', 'limpiar', 'limpieza', 'cleanup'],
  ['project', 'proyecto'],
  ['function', 'funcion'],
  ['file', 'archivo', 'fichero'],
  ['code', 'codigo', 'source'],
  ['security', 'seguridad'],
  ['design', 'disenar', 'diseno'],
]

const DERIVATIONS: readonly { suffix: string; minRest: number }[] = [
  { suffix: 'amente', minRest: 3 },
  { suffix: 'mente', minRest: 3 },
  { suffix: 'iendo', minRest: 3 },
  { suffix: 'ando', minRest: 3 },
  { suffix: 'acion', minRest: 3 },
  { suffix: 'icion', minRest: 3 },
  { suffix: 'cion', minRest: 3 },
  { suffix: 'ing', minRest: 3 },
  { suffix: 'ado', minRest: 3 },
  { suffix: 'ido', minRest: 3 },
  { suffix: 'ada', minRest: 3 },
  { suffix: 'ida', minRest: 3 },
  { suffix: 'ed', minRest: 3 },
  { suffix: 'ly', minRest: 4 },
  { suffix: 'ar', minRest: 4 },
  { suffix: 'er', minRest: 4 },
  { suffix: 'ir', minRest: 4 },
]

const MIN_STEM = 3
const isVowel = (char: string | undefined): boolean => char !== undefined && 'aeiou'.includes(char)

/**
 * Light stem of a folded word, never below 3 letters: plural (`-es`, `-s`), one derivation or verb ending, a doubled
 * consonant it leaves, then a final `-e`, `-a` or `-o`. Collisions are accepted (`casa`/`caso`, `data`/`date`).
 */
export function stemOf(word: string): string {
  let stem = word
  if (stem.length >= 5 && stem.endsWith('es') && !isVowel(stem.at(-3))) {
    stem = stem.slice(0, -2)
  } else if (stem.length >= 4 && stem.endsWith('s') && !/(ss|us|is)$/.test(stem)) {
    stem = stem.slice(0, -1)
  }
  const derivation = DERIVATIONS.find(item => stem.endsWith(item.suffix) && stem.length - item.suffix.length >= item.minRest)
  if (derivation !== undefined) {
    stem = stem.slice(0, -derivation.suffix.length)
    if (stem.length > MIN_STEM && stem.at(-1) === stem.at(-2) && !'lsz'.includes(stem.at(-1) ?? '')) {
      stem = stem.slice(0, -1)
    }
  }
  if (stem.length > MIN_STEM && 'eao'.includes(stem.at(-1) ?? '-')) {
    stem = stem.slice(0, -1)
  }
  return stem
}

const CANONICAL = new Map<string, string>()
for (const [head, ...rest] of SYNONYM_GROUPS) {
  const canonical = stemOf(head ?? '')
  for (const word of [head ?? '', ...rest]) {
    CANONICAL.set(stemOf(word), canonical)
  }
}

/** Lowercase, accents folded. */
const fold = (text: string): string => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

/** Comparable terms of a text: tokens of 3+ letters or digits, stopwords out, stemmed, synonyms of both languages merged. */
export function termsOf(text: string): Set<string> {
  const tokens = fold(text).match(/[\p{L}\p{N}]{3,}/gu) ?? []
  const terms = new Set<string>()
  for (const token of tokens) {
    if (!STOPWORDS.has(token)) {
      const stem = stemOf(token)
      terms.add(CANONICAL.get(stem) ?? stem)
    }
  }
  return terms
}

/** The words of a text as written (folded, 3+ letters, stopwords out), no stemming and no synonyms: for evidence that must literally appear. */
export function literalWordsOf(text: string): Set<string> {
  return new Set((fold(text).match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter(token => !STOPWORDS.has(token)))
}
