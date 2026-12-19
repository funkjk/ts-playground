use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use oxc_ast::ast::{
    ExportAllDeclaration, ExportNamedDeclaration, Expression, ImportDeclaration, ImportExpression,
};
use oxc_ast_visit::{walk, Visit};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DetectedPackage {
    pub specifier: String,
    pub package_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    pub source_files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DependencyEdge {
    pub from: String,
    pub to: String,
    pub resolved: bool,
}

struct ImportVisitor {
    specifiers: Vec<String>,
}

impl<'a> Visit<'a> for ImportVisitor {
    fn visit_import_declaration(&mut self, it: &ImportDeclaration<'a>) {
        self.specifiers.push(it.source.value.as_str().to_string());
        walk::walk_import_declaration(self, it);
    }

    fn visit_export_named_declaration(&mut self, it: &ExportNamedDeclaration<'a>) {
        if let Some(src) = &it.source {
            self.specifiers.push(src.value.as_str().to_string());
        }
        walk::walk_export_named_declaration(self, it);
    }

    fn visit_export_all_declaration(&mut self, it: &ExportAllDeclaration<'a>) {
        self.specifiers.push(it.source.value.as_str().to_string());
        walk::walk_export_all_declaration(self, it);
    }

    fn visit_import_expression(&mut self, it: &ImportExpression<'a>) {
        if let Expression::StringLiteral(lit) = &it.source {
            self.specifiers.push(lit.value.as_str().to_string());
        }
        walk::walk_import_expression(self, it);
    }
}

pub fn extract_ast_specifiers(program: &oxc_ast::ast::Program<'_>) -> Vec<String> {
    let mut visitor = ImportVisitor {
        specifiers: Vec::new(),
    };
    visitor.visit_program(program);
    visitor.specifiers
}

pub fn is_bare_specifier(spec: &str) -> bool {
    !(spec.is_empty()
        || spec.starts_with("./")
        || spec.starts_with("../")
        || spec.starts_with('/')
        || spec.starts_with("http://")
        || spec.starts_with("https://")
        || spec.starts_with("data:")
        || spec.starts_with("blob:"))
}

pub fn parse_package_specifier(spec: &str) -> (String, Option<String>) {
    if spec.starts_with('@') {
        let mut parts = spec.split('/');
        let scope = parts.next().unwrap_or_default();
        let pkg = parts.next().unwrap_or_default();
        if let Some((name, ver)) = pkg.split_once('@') {
            return (format!("{scope}/{name}"), Some(ver.to_string()));
        }
        return (format!("{scope}/{pkg}"), None);
    }
    let first = spec.split('/').next().unwrap_or(spec);
    if let Some((name, ver)) = first.split_once('@') {
        (name.to_string(), Some(ver.to_string()))
    } else {
        (first.to_string(), None)
    }
}

fn resolve_relative_target(
    importer: &str,
    specifier: &str,
    all_files: &HashSet<String>,
) -> Option<String> {
    let base_dir = importer
        .rsplit_once('/')
        .map(|(dir, _)| dir)
        .unwrap_or("");
    let raw = if let Some(stripped) = specifier.strip_prefix('/') {
        stripped.to_string()
    } else if base_dir.is_empty() {
        specifier.to_string()
    } else {
        format!("{base_dir}/{specifier}")
    };

    let mut stack: Vec<&str> = Vec::new();
    for seg in raw.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                stack.pop();
            }
            other => stack.push(other),
        }
    }
    let candidate = stack.join("/");
    if all_files.contains(&candidate) {
        return Some(candidate);
    }
    for ext in [".ts", ".tsx", ".js", ".jsx", ".vue", ".svelte", ".json", ".css"] {
        let with_ext = format!("{candidate}{ext}");
        if all_files.contains(&with_ext) {
            return Some(with_ext);
        }
    }
    for ext in [".ts", ".tsx", ".js", ".jsx", ".vue", ".svelte"] {
        let index_path = format!("{candidate}/index{ext}");
        if all_files.contains(&index_path) {
            return Some(index_path);
        }
    }
    None
}

pub fn build_dependency_analysis(
    file_specifiers: &[(String, Vec<String>)],
    all_file_paths: &HashSet<String>,
) -> (Vec<DetectedPackage>, Vec<DependencyEdge>, Vec<Vec<String>>) {
    let mut pkg_map: BTreeMap<String, (String, Option<String>, BTreeSet<String>)> = BTreeMap::new();
    let mut edges: Vec<DependencyEdge> = Vec::new();
    let mut adj: HashMap<String, Vec<String>> = HashMap::new();

    for (file_path, specs) in file_specifiers {
        for spec in specs {
            if is_bare_specifier(spec) {
                let (package_name, version) = parse_package_specifier(spec);
                let entry = pkg_map
                    .entry(spec.clone())
                    .or_insert_with(|| (package_name, version, BTreeSet::new()));
                entry.2.insert(file_path.clone());
            } else if spec.starts_with("./") || spec.starts_with("../") || spec.starts_with('/') {
                match resolve_relative_target(file_path, spec, all_file_paths) {
                    Some(target) => {
                        edges.push(DependencyEdge {
                            from: file_path.clone(),
                            to: target.clone(),
                            resolved: true,
                        });
                        adj.entry(file_path.clone()).or_default().push(target);
                    }
                    None => {
                        edges.push(DependencyEdge {
                            from: file_path.clone(),
                            to: spec.clone(),
                            resolved: false,
                        });
                    }
                }
            }
        }
    }

    let packages = pkg_map
        .into_iter()
        .map(|(specifier, (package_name, version, files))| DetectedPackage {
            specifier,
            package_name,
            version,
            source_files: files.into_iter().collect(),
        })
        .collect();

    let cycles = detect_cycles(&adj);
    (packages, edges, cycles)
}

fn detect_cycles(adj: &HashMap<String, Vec<String>>) -> Vec<Vec<String>> {
    let mut visited: HashSet<String> = HashSet::new();
    let mut stack: Vec<String> = Vec::new();
    let mut on_stack: HashSet<String> = HashSet::new();
    let mut found_keys: BTreeSet<String> = BTreeSet::new();
    let mut cycles: Vec<Vec<String>> = Vec::new();

    let mut nodes: Vec<String> = adj.keys().cloned().collect();
    nodes.sort();

    fn dfs(
        node: &str,
        adj: &HashMap<String, Vec<String>>,
        visited: &mut HashSet<String>,
        stack: &mut Vec<String>,
        on_stack: &mut HashSet<String>,
        found_keys: &mut BTreeSet<String>,
        cycles: &mut Vec<Vec<String>>,
    ) {
        visited.insert(node.to_string());
        stack.push(node.to_string());
        on_stack.insert(node.to_string());

        if let Some(neighbors) = adj.get(node) {
            for next in neighbors {
                if !visited.contains(next) {
                    dfs(next, adj, visited, stack, on_stack, found_keys, cycles);
                } else if on_stack.contains(next) {
                    if let Some(pos) = stack.iter().position(|n| n == next) {
                        let mut cycle = stack[pos..].to_vec();
                        cycle.push(next.clone());
                        let key = cycle.join(" -> ");
                        if found_keys.insert(key) {
                            cycles.push(cycle);
                        }
                    }
                }
            }
        }

        stack.pop();
        on_stack.remove(node);
    }

    for node in nodes {
        if !visited.contains(&node) {
            dfs(
                &node,
                adj,
                &mut visited,
                &mut stack,
                &mut on_stack,
                &mut found_keys,
                &mut cycles,
            );
        }
    }

    cycles
}

#[cfg(test)]
mod tests {
    use super::*;
    use oxc_allocator::Allocator;
    use oxc_parser::Parser;
    use oxc_span::SourceType;

    #[test]
    fn ignores_imports_inside_comments_and_strings() {
        let source = r#"
            // import fake1 from "comment-pkg";
            /* import fake2 from "block-comment-pkg"; */
            const example = 'import fake3 from "string-pkg"';
            import { z } from "zod";
            import dayjs from "dayjs@1.11";
            import { QueryClient } from "@tanstack/react-query";
        "#;
        let allocator = Allocator::default();
        let ret = Parser::new(&allocator, source, SourceType::ts()).parse();
        let specs = extract_ast_specifiers(&ret.program);
        let all: HashSet<String> = HashSet::from(["main.ts".to_string()]);
        let (pkgs, _, _) = build_dependency_analysis(&[("main.ts".to_string(), specs)], &all);

        let names: Vec<&str> = pkgs.iter().map(|p| p.package_name.as_str()).collect();
        assert_eq!(names, vec!["@tanstack/react-query", "dayjs", "zod"]);
        assert_eq!(pkgs[1].version.as_deref(), Some("1.11"));
    }

    #[test]
    fn detects_circular_workspace_dependencies() {
        let all: HashSet<String> = HashSet::from(["a.ts".to_string(), "b.ts".to_string()]);
        let file_specs = vec![
            ("a.ts".to_string(), vec!["./b".to_string()]),
            ("b.ts".to_string(), vec!["./a".to_string()]),
        ];
        let (_, edges, cycles) = build_dependency_analysis(&file_specs, &all);
        assert_eq!(edges.len(), 2);
        assert!(edges.iter().all(|e| e.resolved));
        assert_eq!(cycles.len(), 1);
        assert_eq!(cycles[0], vec!["a.ts", "b.ts", "a.ts"]);
    }
}
