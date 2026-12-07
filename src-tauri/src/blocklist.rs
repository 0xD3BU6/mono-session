//! Domain / path policy for the integrated research browser.

use serde::Serialize;
use std::sync::{Arc, RwLock};
use url::Url;

pub const DEFAULT_RULES: &str = include_str!("../default-blocklist.txt");

/// Hostnames containing these anywhere are AI sites (freechatgpt.io, openai-proxy.dev…).
pub const HOST_SUBSTRINGS: &[&str] = &["chatgpt", "gpt", "openai", "deepseek", "aichat", "chatbot"];
/// Hostname labels (split on "." and "-") that mark an AI site (my-llm.app, claude.example…).
pub const HOST_LABELS: &[&str] = &["llm", "llms", "claude", "copilot", "qwen", "ollama", "lmarena", "lmstudio", "chatllm"];
pub const KEYWORD_RULE: &str = "AI site name";

fn host_keyword(host: &str) -> bool {
    HOST_SUBSTRINGS.iter().any(|k| host.contains(k))
        || host.split(['.', '-']).any(|label| HOST_LABELS.contains(&label))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Rule {
    pub raw: String,
    pub host: String,
    pub path: String,
    pub query: Vec<(String, String)>,
}

impl Rule {
    pub fn parse(line: &str) -> Option<Rule> {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            return None;
        }
        let mut rest = line;
        for prefix in ["https://", "http://", "*."] {
            if let Some(r) = rest.strip_prefix(prefix) {
                rest = r;
            }
        }
        let split = rest.find(['/', '?']).unwrap_or(rest.len());
        let host = rest[..split]
            .trim_end_matches('.')
            .trim_start_matches("www.")
            .to_ascii_lowercase();
        if host.is_empty() || host.contains(char::is_whitespace) {
            return None;
        }
        let tail = &rest[split..];
        let (path, query) = match tail.split_once('?') {
            Some((p, q)) => (p, q),
            None => (tail, ""),
        };
        let path = path.trim_end_matches('/').to_string();
        let query = url::form_urlencoded::parse(query.as_bytes())
            .map(|(k, v)| (k.into_owned(), v.into_owned()))
            .collect();
        Some(Rule {
            raw: line.to_string(),
            host,
            path,
            query,
        })
    }

    pub fn matches(&self, url: &Url) -> bool {
        let Some(host) = url.host_str() else {
            return false;
        };
        let host = host.trim_end_matches('.').to_ascii_lowercase();
        let host_ok = host == self.host || host.ends_with(&format!(".{}", self.host));
        if !host_ok {
            return false;
        }
        if !self.path.is_empty() {
            let p = url.path();
            let path_ok = p == self.path
                || p.strip_prefix(&self.path)
                    .is_some_and(|r| r.starts_with('/'));
            if !path_ok {
                return false;
            }
        }
        self.query.iter().all(|(k, v)| {
            url.query_pairs()
                .any(|(qk, qv)| qk == k.as_str() && qv == v.as_str())
        })
    }
}

pub fn parse_rules(text: &str) -> Vec<Rule> {
    text.lines().filter_map(Rule::parse).collect()
}

/// Outcome of checking a URL against the policy.
pub enum Verdict {
    Allow,
    /// Blocked by an AI rule (contains the matching rule text).
    BlockedAi(String),
    /// Scheme not allowed in the research browser (mailto:, file:, custom apps...).
    BlockedScheme,
}

#[derive(Clone, Default)]
pub struct Blocklist {
    rules: Arc<RwLock<Vec<Rule>>>,
}

impl Blocklist {
    pub fn new(custom: &str) -> Self {
        let b = Blocklist::default();
        b.set_custom(custom);
        b
    }

    pub fn set_custom(&self, custom: &str) {
        let mut rules = parse_rules(DEFAULT_RULES);
        rules.extend(parse_rules(custom));
        *self.rules.write().unwrap() = rules;
    }

    pub fn rules(&self) -> Vec<Rule> {
        self.rules.read().unwrap().clone()
    }

    /// WebKit content-blocker rules (Safari format) that block every request type
    /// (documents, scripts, iframes, fetch/XHR, websockets, media) matching the
    /// blocklist. WebKit's URL regex has no alternation, so a rule that needs
    /// "followed by / ? # or end" becomes one entry per ending.
    pub fn content_blocker_json(&self) -> String {
        let mut out = Vec::new();
        let mut filters: Vec<String> = Vec::new();
        for k in HOST_SUBSTRINGS {
            filters.push(format!("^https?://[^/]*{}", regex_escape(k)));
        }
        for k in HOST_LABELS {
            filters.push(format!("^https?://([^/]*[.-])?{}[.-]", regex_escape(k)));
        }
        for r in self.rules.read().unwrap().iter() {
            filters.extend(rule_filters(r));
        }
        {
            for filter in filters {
                out.push(serde_json::json!({
                    "trigger": { "url-filter": filter },
                    "action": { "type": "block" }
                }));
            }
        }
        serde_json::Value::Array(out).to_string()
    }

    pub fn check(&self, url: &Url) -> Verdict {
        match url.scheme() {
            "http" | "https" => {}
            "about" | "data" | "blob" => return Verdict::Allow,
            _ => return Verdict::BlockedScheme,
        }
        if let Some(host) = url.host_str() {
            if host_keyword(&host.to_ascii_lowercase()) {
                return Verdict::BlockedAi(KEYWORD_RULE.into());
            }
        }
        match self.rules.read().unwrap().iter().find(|r| r.matches(url)) {
            Some(r) => Verdict::BlockedAi(r.raw.clone()),
            None => Verdict::Allow,
        }
    }
}

fn regex_escape(s: &str) -> String {
    let mut o = String::with_capacity(s.len() * 2);
    for c in s.chars() {
        if ".^$*+?()[]{}|\\/".contains(c) {
            o.push('\\');
        }
        o.push(c);
    }
    o
}

/// URL regexes for one rule, in WebKit's content-blocker regex subset.
fn rule_filters(r: &Rule) -> Vec<String> {
    let host = format!("^https?://([^/]*\\.)?{}(:[0-9]+)?", regex_escape(&r.host));
    let path = regex_escape(&r.path);
    match (r.path.is_empty(), r.query.as_slice()) {
        (true, []) => vec![format!("{host}[/?#]"), format!("{host}$")],
        (false, []) => vec![format!("{host}{path}[/?#]"), format!("{host}{path}$")],
        (_, [(k, v)]) => {
            let base = if r.path.is_empty() { format!("{host}/[^?#]*") } else { format!("{host}{path}[^?#]*") };
            let kv = format!("{}={}", regex_escape(k), regex_escape(v));
            ["&", "#", "$"].iter().map(|end| format!("{base}\\?(.*&)?{kv}{end}")).collect()
        }
        // Several query conditions: the navigation check still applies them exactly;
        // here, fall back to blocking that path.
        (_, _) => vec![format!("{host}{path}[/?#]"), format!("{host}{path}$")],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn blocked(b: &Blocklist, u: &str) -> bool {
        matches!(b.check(&Url::parse(u).unwrap()), Verdict::BlockedAi(_))
    }

    #[test]
    fn domain_and_subdomain() {
        let b = Blocklist::new("");
        assert!(blocked(&b, "https://chatgpt.com/"));
        assert!(blocked(&b, "https://www.perplexity.ai/search?q=x"));
        assert!(!blocked(&b, "https://notperplexity.ai/"));
        assert!(!blocked(&b, "https://developer.mozilla.org/"));
    }

    #[test]
    fn path_prefix() {
        let b = Blocklist::new("");
        assert!(blocked(&b, "https://github.com/copilot"));
        assert!(blocked(&b, "https://github.com/copilot/c/123"));
        assert!(!blocked(&b, "https://github.com/copilotx"));
        assert!(!blocked(&b, "https://github.com/rust-lang/rust"));
        assert!(blocked(&b, "https://huggingface.co/chat/"));
        assert!(!blocked(&b, "https://huggingface.co/docs"));
    }

    #[test]
    fn query_rules() {
        let b = Blocklist::new("");
        assert!(blocked(&b, "https://www.google.com/search?q=rust&udm=50"));
        assert!(!blocked(&b, "https://www.google.com/search?q=rust&udm=14"));
        assert!(blocked(&b, "https://duckduckgo.com/?q=x&ia=chat"));
        assert!(!blocked(&b, "https://duckduckgo.com/?q=x"));
    }

    #[test]
    fn unknown_llm_sites_by_name() {
        let b = Blocklist::new("");
        for u in ["https://freechatgpt.io/", "https://my-llm.app/", "https://chat.deepseek-mirror.net/x",
                  "https://lmarena.ai/", "https://beta.lmarena.ai/", "https://claude.example.org/", "https://openai-proxy.dev/"] {
            assert!(blocked(&b, u), "{u}");
        }
        for u in ["https://www.allmusic.com/", "https://egypt.travel/", "https://docs.rs/llvm-sys", "https://stackoverflow.com/q/1",
                  "https://github.com/search?q=chatgpt"] {
            assert!(!blocked(&b, u), "{u}");
        }
    }

    #[test]
    fn content_blocker_rules() {
        let b = Blocklist::new("");
        let json: serde_json::Value = serde_json::from_str(&b.content_blocker_json()).unwrap();
        let arr = json.as_array().unwrap();
        assert!(arr.len() > 300, "{}", arr.len());
        let filters: Vec<&str> = arr.iter().map(|r| r["trigger"]["url-filter"].as_str().unwrap()).collect();
        assert!(filters.contains(&"^https?://([^/]*\\.)?chatgpt\\.com(:[0-9]+)?[/?#]"));
        assert!(filters.iter().any(|f| f.contains("udm=50")));
        assert!(filters.iter().all(|f| !f.contains('|')), "WebKit regex has no alternation");
        if let Ok(path) = std::env::var("MONO_EXPORT_FILTER") {
            std::fs::write(path, b.content_blocker_json()).unwrap();
        }
    }

    #[test]
    fn custom_rules_and_schemes() {
        let b = Blocklist::new("https://example.com/ai\n# comment\n");
        assert!(blocked(&b, "https://sub.example.com/ai/x"));
        assert!(!blocked(&b, "https://example.com/docs"));
        assert!(matches!(
            b.check(&Url::parse("mailto:a@b.c").unwrap()),
            Verdict::BlockedScheme
        ));
        assert!(matches!(
            b.check(&Url::parse("about:blank").unwrap()),
            Verdict::Allow
        ));
    }
}
