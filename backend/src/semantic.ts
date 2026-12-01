import fs from 'fs';
import path from 'path';
import YAML from 'yaml';

export interface TableDef {
  description: string;
  columns: Record<string, string>;
}

export interface SemanticLayer {
  version: number;
  company: string;
  currency: string;
  currency_display: Record<string, string>;
  business_terms: Record<string, string>;
  tables: Record<string, TableDef>;
  metrics: Record<string, Record<string, string>>;
  dimensions: Record<string, string>;
  sql_guidelines: string[];
}

let cachedSemantic: SemanticLayer | null = null;
let cachedRawYaml: string | null = null;

const SEMANTIC_PATH = path.resolve(__dirname, '../semantic/retail.yaml');

/**
 * Load and parse backend/semantic/retail.yaml (cached in memory).
 */
export function loadSemanticLayer(): SemanticLayer {
  if (cachedSemantic) return cachedSemantic;
  const raw = fs.readFileSync(SEMANTIC_PATH, 'utf8');
  cachedRawYaml = raw;
  cachedSemantic = YAML.parse(raw) as SemanticLayer;
  return cachedSemantic;
}

/**
 * Return raw YAML string for inclusion in LLM system prompts.
 */
export function getSemanticYamlText(): string {
  if (cachedRawYaml) return cachedRawYaml;
  loadSemanticLayer();
  return cachedRawYaml!;
}

/**
 * Build allowlisted table -> Set<column> map directly from retail.yaml.
 * Explicitly guarantees customers.phone and customers.email are never allowlisted.
 */
export function getAllowedSchemaMap(): Map<string, Set<string>> {
  const semantic = loadSemanticLayer();
  const map = new Map<string, Set<string>>();

  for (const [tableName, tableDef] of Object.entries(semantic.tables)) {
    const cols = new Set<string>();
    for (const col of Object.keys(tableDef.columns)) {
      const lowerCol = col.toLowerCase();
      if (tableName.toLowerCase() === 'customers' && (lowerCol === 'phone' || lowerCol === 'email')) {
        continue;
      }
      cols.add(lowerCol);
    }
    map.set(tableName.toLowerCase(), cols);
  }

  return map;
}
