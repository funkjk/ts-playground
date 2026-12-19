mod deps;
mod diagnostics;
mod secrets;
mod stats;

use std::collections::HashSet;

use oxc_allocator::Allocator;
use oxc_parser::Parser;
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

use crate::deps::{
    build_dependency_analysis, extract_ast_specifiers, DependencyEdge, DetectedPackage,
};
use crate::diagnostics::{collect_syntax_diagnostics, source_type_for_path, SyntaxDiagnostic};
use crate::secrets::{apply_secret_mask, scan_ast_secrets, SecretFinding};
use crate::stats::{compute_code_stats, CodeStats};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceFileInput {
    pub path: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceAnalysisResult {
    pub diagnostics: Vec<SyntaxDiagnostic>,
    pub external_packages: Vec<DetectedPackage>,
    pub dependency_edges: Vec<DependencyEdge>,
    pub circular_paths: Vec<Vec<String>>,
    pub secret_findings: Vec<SecretFinding>,
    pub stats: CodeStats,
}

pub fn analyze_workspace_internal(files: &[WorkspaceFileInput]) -> WorkspaceAnalysisResult {
    let mut diagnostics = Vec::new();
    let mut secret_findings = Vec::new();
    let mut file_specifiers: Vec<(String, Vec<String>)> = Vec::new();
    let all_paths: HashSet<String> = files.iter().map(|f| f.path.clone()).collect();

    for file in files {
        if let Some(source_type) = source_type_for_path(&file.path) {
            let allocator = Allocator::default();
            let parsed = Parser::new(&allocator, &file.content, source_type).parse();
            diagnostics.extend(collect_syntax_diagnostics(&file.path, &file.content, &parsed));
            let specs = extract_ast_specifiers(&parsed.program);
            file_specifiers.push((file.path.clone(), specs));
            secret_findings.extend(scan_ast_secrets(&file.path, &file.content, &parsed.program));
        }
    }

    let (external_packages, dependency_edges, circular_paths) =
        build_dependency_analysis(&file_specifiers, &all_paths);

    let raw_sources: Vec<&str> = files.iter().map(|f| f.content.as_str()).collect();
    let stats = compute_code_stats(&raw_sources);

    WorkspaceAnalysisResult {
        diagnostics,
        external_packages,
        dependency_edges,
        circular_paths,
        secret_findings,
        stats,
    }
}

#[wasm_bindgen]
pub fn analyze_workspace(files_js: JsValue) -> Result<JsValue, JsValue> {
    let files: Vec<WorkspaceFileInput> = serde_wasm_bindgen::from_value(files_js)
        .map_err(|e| JsValue::from_str(&format!("Invalid workspace files payload: {e}")))?;
    let result = analyze_workspace_internal(&files);
    serde_wasm_bindgen::to_value(&result)
        .map_err(|e| JsValue::from_str(&format!("Failed to serialize analysis result: {e}")))
}

#[wasm_bindgen]
pub fn scan_secrets(files_js: JsValue) -> Result<JsValue, JsValue> {
    let files: Vec<WorkspaceFileInput> = serde_wasm_bindgen::from_value(files_js)
        .map_err(|e| JsValue::from_str(&format!("Invalid files payload: {e}")))?;
    let result = analyze_workspace_internal(&files);
    serde_wasm_bindgen::to_value(&result.secret_findings)
        .map_err(|e| JsValue::from_str(&format!("Failed to serialize secret findings: {e}")))
}

#[wasm_bindgen]
pub fn mask_secrets(content: &str, findings_js: JsValue) -> Result<String, JsValue> {
    let findings: Vec<SecretFinding> = serde_wasm_bindgen::from_value(findings_js)
        .map_err(|e| JsValue::from_str(&format!("Invalid secret findings payload: {e}")))?;
    Ok(apply_secret_mask(content, &findings))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn analyzes_multi_file_workspace_end_to_end() {
        let files = vec![
            WorkspaceFileInput {
                path: "main.ts".to_string(),
                content: r#"
                    import { z } from "zod";
                    import { helper } from "./helper";
                    // import ghost from "fake-pkg";
                    const key = "AIzaSyD-1234567890abcdefghijklmnop";
                    console.log(z, helper, key);
                "#
                .to_string(),
            },
            WorkspaceFileInput {
                path: "helper.ts".to_string(),
                content: "export const helper = 42;".to_string(),
            },
        ];

        let res = analyze_workspace_internal(&files);
        assert!(res.diagnostics.is_empty());
        assert_eq!(res.external_packages.len(), 1);
        assert_eq!(res.external_packages[0].package_name, "zod");
        assert_eq!(res.dependency_edges.len(), 1);
        assert!(res.dependency_edges[0].resolved);
        assert_eq!(res.secret_findings.len(), 1);
        assert_eq!(res.secret_findings[0].kind, "google_api_key");
        assert!(res.stats.lines >= 5);
    }
}
