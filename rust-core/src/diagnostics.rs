use oxc_parser::ParserReturn;
use oxc_span::SourceType;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyntaxDiagnostic {
    pub file_path: String,
    pub line: usize,
    pub column: usize,
    pub end_line: usize,
    pub end_column: usize,
    pub message: String,
    pub severity: String,
}

pub fn source_type_for_path(path: &str) -> Option<SourceType> {
    let lower = path.to_ascii_lowercase();
    if lower.ends_with(".tsx") {
        Some(SourceType::tsx())
    } else if lower.ends_with(".ts") || lower.ends_with(".mts") || lower.ends_with(".cts") {
        Some(SourceType::ts())
    } else if lower.ends_with(".jsx") {
        Some(SourceType::jsx())
    } else if lower.ends_with(".js") || lower.ends_with(".mjs") || lower.ends_with(".cjs") {
        Some(SourceType::mjs())
    } else {
        None
    }
}

pub fn byte_offset_to_line_col(source: &str, byte_offset: usize) -> (usize, usize) {
    let clamped = byte_offset.min(source.len());
    let mut line = 1usize;
    let mut col = 1usize;
    for (idx, ch) in source.char_indices() {
        if idx >= clamped {
            break;
        }
        if ch == '\n' {
            line += 1;
            col = 1;
        } else {
            col += 1;
        }
    }
    (line, col)
}

pub fn byte_offset_to_utf16(source: &str, byte_offset: usize) -> usize {
    let clamped = byte_offset.min(source.len());
    let mut utf16 = 0usize;
    for (idx, ch) in source.char_indices() {
        if idx >= clamped {
            break;
        }
        utf16 += ch.len_utf16();
    }
    utf16
}

pub fn collect_syntax_diagnostics(
    file_path: &str,
    source: &str,
    parsed: &ParserReturn<'_>,
) -> Vec<SyntaxDiagnostic> {
    parsed
        .errors
        .iter()
        .map(|err| {
            let (start_byte, end_byte) = err
                .labels
                .as_ref()
                .and_then(|labels| labels.first())
                .map(|label| (label.offset(), label.offset() + label.len()))
                .unwrap_or((0, 0));

            let (line, column) = byte_offset_to_line_col(source, start_byte);
            let (end_line, end_column) = byte_offset_to_line_col(source, end_byte.max(start_byte));

            SyntaxDiagnostic {
                file_path: file_path.to_string(),
                line,
                column,
                end_line,
                end_column,
                message: err.message.to_string(),
                severity: "error".to_string(),
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use oxc_allocator::Allocator;
    use oxc_parser::Parser;

    #[test]
    fn reports_accurate_line_and_column_for_syntax_errors() {
        let source = "const a = 1;\nconst b = ;\n";
        let allocator = Allocator::default();
        let ret = Parser::new(&allocator, source, SourceType::ts()).parse();
        let diags = collect_syntax_diagnostics("main.ts", source, &ret);
        assert!(!diags.is_empty());
        assert_eq!(diags[0].file_path, "main.ts");
        assert_eq!(diags[0].line, 2);
        assert_eq!(diags[0].severity, "error");
    }

    #[test]
    fn valid_tsx_produces_zero_diagnostics() {
        let source = "export function App() { return <div>Hello</div>; }\n";
        let allocator = Allocator::default();
        let ret = Parser::new(&allocator, source, SourceType::tsx()).parse();
        let diags = collect_syntax_diagnostics("App.tsx", source, &ret);
        assert!(diags.is_empty());
    }
}
