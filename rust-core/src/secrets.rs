use std::collections::HashMap;
use std::sync::OnceLock;

use oxc_ast::ast::{BindingPatternKind, PropertyKey, StringLiteral, TemplateElement, VariableDeclarator};
use oxc_ast_visit::{walk, Visit};
use regex::Regex;
use serde::{Deserialize, Serialize};

use crate::diagnostics::{byte_offset_to_line_col, byte_offset_to_utf16};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SecretFinding {
    pub id: String,
    pub file_path: String,
    pub line: usize,
    pub column: usize,
    pub kind: String,
    pub masked_preview: String,
    pub start_offset: usize,
    pub end_offset: usize,
}

struct SecretPattern {
    kind: &'static str,
    regex: Regex,
}

fn compiled_patterns() -> &'static [SecretPattern] {
    static PATTERNS: OnceLock<Vec<SecretPattern>> = OnceLock::new();
    PATTERNS.get_or_init(|| {
        vec![
            SecretPattern {
                kind: "anthropic_key",
                regex: Regex::new(r"sk-ant-[A-Za-z0-9_-]{20,}").expect("valid regex"),
            },
            SecretPattern {
                kind: "openai_key",
                regex: Regex::new(r"sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}").expect("valid regex"),
            },
            SecretPattern {
                kind: "google_api_key",
                regex: Regex::new(r"AIza[0-9A-Za-z_-]{28,}").expect("valid regex"),
            },
            SecretPattern {
                kind: "github_token",
                regex: Regex::new(r"(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})").expect("valid regex"),
            },
            SecretPattern {
                kind: "aws_access_key",
                regex: Regex::new(r"AKIA[0-9A-Z]{16}").expect("valid regex"),
            },
            SecretPattern {
                kind: "slack_token",
                regex: Regex::new(r"xox[baprs]-[0-9A-Za-z-]{15,}").expect("valid regex"),
            },
            SecretPattern {
                kind: "private_key",
                regex: Regex::new(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----").expect("valid regex"),
            },
        ]
    })
}

fn is_secret_identifier(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.contains("apikey")
        || lower.contains("api_key")
        || lower.contains("secret")
        || lower.contains("token")
        || lower.contains("password")
        || lower.contains("passwd")
        || lower.contains("private_key")
}

fn shannon_entropy(s: &str) -> f64 {
    if s.is_empty() {
        return 0.0;
    }
    let mut counts: HashMap<char, usize> = HashMap::new();
    let mut total = 0usize;
    for ch in s.chars() {
        *counts.entry(ch).or_insert(0) += 1;
        total += 1;
    }
    let len = total as f64;
    counts.values().fold(0.0, |acc, &c| {
        let p = c as f64 / len;
        acc - p * p.log2()
    })
}

fn mask_preview(val: &str) -> String {
    let chars: Vec<char> = val.chars().collect();
    if chars.len() <= 10 {
        return "****".to_string();
    }
    let head: String = chars[..4].iter().collect();
    let tail: String = chars[chars.len() - 4..].iter().collect();
    format!("{head}****...****{tail}")
}

struct SecretVisitor<'s> {
    file_path: &'s str,
    source: &'s str,
    findings: Vec<SecretFinding>,
    in_suspect_binding: bool,
}

impl<'s> SecretVisitor<'s> {
    fn inspect_literal(&mut self, value: &str, content_start_byte: usize, content_end_byte: usize) {
        if value.len() < 12 {
            return;
        }

        for pat in compiled_patterns() {
            if let Some(m) = pat.regex.find(value) {
                let start_byte = content_start_byte + m.start();
                let end_byte = content_start_byte + m.end();
                self.push_finding(pat.kind, m.as_str(), start_byte, end_byte);
                return;
            }
        }

        if self.in_suspect_binding
            && value.len() >= 20
            && !value.contains(' ')
            && !value.starts_with("http://")
            && !value.starts_with("https://")
            && !value.starts_with("<REDACTED")
            && shannon_entropy(value) >= 3.6
        {
            self.push_finding("high_entropy_secret", value, content_start_byte, content_end_byte);
        }
    }

    fn push_finding(&mut self, kind: &str, raw_value: &str, start_byte: usize, end_byte: usize) {
        let (line, column) = byte_offset_to_line_col(self.source, start_byte);
        let start_offset = byte_offset_to_utf16(self.source, start_byte);
        let end_offset = byte_offset_to_utf16(self.source, end_byte);
        let id = format!("sec-{}-{}-{}", self.file_path, start_offset, end_offset);
        self.findings.push(SecretFinding {
            id,
            file_path: self.file_path.to_string(),
            line,
            column,
            kind: kind.to_string(),
            masked_preview: mask_preview(raw_value),
            start_offset,
            end_offset,
        });
    }
}

impl<'a> Visit<'a> for SecretVisitor<'_> {
    fn visit_variable_declarator(&mut self, it: &VariableDeclarator<'a>) {
        let prev = self.in_suspect_binding;
        if let BindingPatternKind::BindingIdentifier(ident) = &it.id.kind {
            if is_secret_identifier(ident.name.as_str()) {
                self.in_suspect_binding = true;
            }
        }
        walk::walk_variable_declarator(self, it);
        self.in_suspect_binding = prev;
    }

    fn visit_object_property(&mut self, it: &oxc_ast::ast::ObjectProperty<'a>) {
        let prev = self.in_suspect_binding;
        let key_name = match &it.key {
            PropertyKey::StaticIdentifier(id) => Some(id.name.as_str()),
            PropertyKey::StringLiteral(lit) => Some(lit.value.as_str()),
            _ => None,
        };
        if key_name.is_some_and(is_secret_identifier) {
            self.in_suspect_binding = true;
        }
        walk::walk_object_property(self, it);
        self.in_suspect_binding = prev;
    }

    fn visit_string_literal(&mut self, it: &StringLiteral<'a>) {
        let span_start = it.span.start as usize;
        let span_end = it.span.end as usize;
        // Skip surrounding quotes for accurate inner content span
        let inner_start = (span_start + 1).min(span_end);
        let inner_end = span_end.saturating_sub(1).max(inner_start);
        self.inspect_literal(it.value.as_str(), inner_start, inner_end);
    }

    fn visit_template_element(&mut self, it: &TemplateElement<'a>) {
        let span_start = it.span.start as usize;
        let span_end = it.span.end as usize;
        self.inspect_literal(it.value.raw.as_str(), span_start, span_end);
    }
}

pub fn scan_ast_secrets(
    file_path: &str,
    source: &str,
    program: &oxc_ast::ast::Program<'_>,
) -> Vec<SecretFinding> {
    let mut visitor = SecretVisitor {
        file_path,
        source,
        findings: Vec::new(),
        in_suspect_binding: false,
    };
    visitor.visit_program(program);
    visitor.findings
}

pub fn apply_secret_mask(source: &str, findings: &[SecretFinding]) -> String {
    if findings.is_empty() {
        return source.to_string();
    }

    let utf16_units: Vec<u16> = source.encode_utf16().collect();
    let mut sorted: Vec<&SecretFinding> = findings.iter().collect();
    sorted.sort_by_key(|a| std::cmp::Reverse(a.start_offset));

    let mut out = utf16_units;
    for f in sorted {
        if f.start_offset < f.end_offset && f.end_offset <= out.len() {
            let replacement = format!("<REDACTED:{}>", f.kind.to_ascii_uppercase());
            let rep_units: Vec<u16> = replacement.encode_utf16().collect();
            out.splice(f.start_offset..f.end_offset, rep_units);
        }
    }

    String::from_utf16_lossy(&out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use oxc_allocator::Allocator;
    use oxc_parser::Parser;
    use oxc_span::SourceType;

    #[test]
    fn detects_known_provider_keys_and_masks_cleanly() {
        let source = r#"
            const openai = "sk-proj-1234567890abcdefghijklmnop";
            const gh = "ghp_1234567890abcdefghijklmnop";
            const safe = "hello world";
        "#;
        let allocator = Allocator::default();
        let ret = Parser::new(&allocator, source, SourceType::ts()).parse();
        let findings = scan_ast_secrets("config.ts", source, &ret.program);

        assert_eq!(findings.len(), 2);
        assert_eq!(findings[0].kind, "openai_key");
        assert_eq!(findings[1].kind, "github_token");

        let masked = apply_secret_mask(source, &findings);
        assert!(masked.contains("<REDACTED:OPENAI_KEY>"));
        assert!(masked.contains("<REDACTED:GITHUB_TOKEN>"));
        assert!(masked.contains("\"hello world\""));
        assert!(!masked.contains("sk-proj-123456"));
    }

    #[test]
    fn detects_high_entropy_secret_assignment() {
        let source = r#"const apiToken = "9fK2mP8qR4vX7wZ1cN6bT3yH5jL0dS";"#;
        let allocator = Allocator::default();
        let ret = Parser::new(&allocator, source, SourceType::ts()).parse();
        let findings = scan_ast_secrets("auth.ts", source, &ret.program);

        assert_eq!(findings.len(), 1);
        assert_eq!(findings[0].kind, "high_entropy_secret");
    }
}
