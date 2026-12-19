// Shared contract for language adapters.
//
// A revision is indexed once per adapter, then each file's raw imports resolve
// against that index. Path-based languages use only the file set; Rust and C#
// build module, namespace, and manifest indexes from the same input.

export interface RawImport {
  // Evidence text for the edge site: an import specifier, expanded use path,
  // namespace, or type name depending on the language.
  specifier: string;
  line: number;
  // Python `from . import a, b` names that may be submodules.
  names?: string[];
  // C# directive target: namespace import, static type import, or alias target.
  mode?: "namespace" | "type" | "alias";
  // Rust enclosing inline module names, appended to the file's module path
  // while resolving self/super paths.
  scope?: string[];
}

export type Resolution =
  | { status: "resolved"; targets: string[] }
  | { status: "external" }
  | { status: "unresolved" };

export interface ManifestEdge {
  file: string;
  line: number;
  specifier: string;
  targetFile: string;
  kind: "crate" | "project";
}

export interface AnalyzerInput {
  // Supported source files for this adapter: repo-relative path -> text.
  files: ReadonlyMap<string, string>;
  // Every blob path in the revision, for existence checks.
  paths: ReadonlySet<string>;
  // Manifest files matched by adapter.manifests: repo-relative path -> text.
  manifests: ReadonlyMap<string, string>;
}

export interface LanguageAnalyzer {
  extract(filePath: string, text: string): RawImport[];
  resolve(filePath: string, raw: RawImport): Resolution;
  manifestEdges?(): ManifestEdge[];
}

export interface LanguageAdapter {
  id: string;
  extensions: string[];
  manifests?: (filePath: string) => boolean;
  createAnalyzer(input: AnalyzerInput): LanguageAnalyzer;
}
