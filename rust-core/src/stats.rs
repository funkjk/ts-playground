use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CodeStats {
    pub lines: usize,
    pub chars: usize,
    pub estimated_tokens: usize,
}

pub fn compute_code_stats(sources: &[&str]) -> CodeStats {
    let mut lines = 0usize;
    let mut chars = 0usize;
    let mut token_weight = 0.0f64;

    for src in sources {
        if !src.is_empty() {
            lines += src.lines().count().max(1);
        }
        for ch in src.chars() {
            chars += 1;
            if ch.is_ascii_alphanumeric() {
                token_weight += 0.25;
            } else if ch.is_ascii_whitespace() {
                token_weight += 0.15;
            } else if ch.is_ascii() {
                token_weight += 0.45;
            } else {
                // CJK / multi-byte characters typically consume ~0.75-1.0 tokens each
                token_weight += 0.85;
            }
        }
    }

    CodeStats {
        lines,
        chars,
        estimated_tokens: token_weight.ceil() as usize,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_stats_for_ascii_and_japanese() {
        let stats = compute_code_stats(&["const greeting = 'こんにちは世界';\nconsole.log(greeting);"]);
        assert_eq!(stats.lines, 2);
        assert!(stats.chars > 40);
        assert!(stats.estimated_tokens > 10);
    }
}
