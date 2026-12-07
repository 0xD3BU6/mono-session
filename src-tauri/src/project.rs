//! Project folder access: file tree, read/write, file ops, file list and text search.
//! Every path is checked to be inside the opened project root.

use ignore::WalkBuilder;
use serde::Serialize;
use std::fs;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::sync::RwLock;
use tauri::State;

const MAX_FILE_BYTES: u64 = 20 * 1024 * 1024;
const MAX_LISTED_FILES: usize = 50_000;

#[derive(Default)]
pub struct ProjectState {
    root: RwLock<Option<PathBuf>>,
}

impl ProjectState {
    fn root(&self) -> Result<PathBuf, String> {
        self.root
            .read()
            .unwrap()
            .clone()
            .ok_or_else(|| "No project folder is open".to_string())
    }

    /// Resolve `path` and make sure it is inside the project root.
    /// Works for paths that don't exist yet by resolving the nearest existing ancestor.
    fn check(&self, path: &str) -> Result<PathBuf, String> {
        let root = self.root()?;
        let p = PathBuf::from(path);
        let p = if p.is_absolute() { p } else { root.join(p) };
        let mut existing = p.as_path();
        let mut suffix = Vec::new();
        while !existing.exists() {
            suffix.push(
                existing
                    .file_name()
                    .ok_or("Invalid path")?
                    .to_os_string(),
            );
            existing = existing.parent().ok_or("Invalid path")?;
        }
        let mut resolved = existing.canonicalize().map_err(|e| e.to_string())?;
        for part in suffix.iter().rev() {
            if part == ".." || part == "." {
                return Err("Invalid path".into());
            }
            resolved.push(part);
        }
        if !resolved.starts_with(&root) {
            return Err("Path is outside the project folder".into());
        }
        Ok(resolved)
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    name: String,
    path: String,
    is_dir: bool,
}

fn path_str(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

#[tauri::command]
pub fn project_open(state: State<ProjectState>, path: String) -> Result<String, String> {
    let root = PathBuf::from(&path)
        .canonicalize()
        .map_err(|e| format!("Can't open {path}: {e}"))?;
    if !root.is_dir() {
        return Err(format!("{path} is not a folder"));
    }
    *state.root.write().unwrap() = Some(root.clone());
    Ok(path_str(&root))
}

#[tauri::command]
pub fn project_close(state: State<ProjectState>) {
    *state.root.write().unwrap() = None;
}

#[tauri::command]
pub fn fs_read_dir(state: State<ProjectState>, path: String) -> Result<Vec<Entry>, String> {
    let dir = state.check(&path)?;
    let mut out: Vec<Entry> = fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|d| d.ok())
        .filter(|d| d.file_name() != ".git")
        .map(|d| {
            let p = d.path();
            Entry {
                name: d.file_name().to_string_lossy().into_owned(),
                is_dir: p.is_dir(),
                path: path_str(&p),
            }
        })
        .collect();
    out.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(out)
}

#[tauri::command]
pub fn fs_read_file(state: State<ProjectState>, path: String) -> Result<String, String> {
    let p = state.check(&path)?;
    let meta = fs::metadata(&p).map_err(|e| e.to_string())?;
    if meta.len() > MAX_FILE_BYTES {
        return Err("File is too large to open (over 20 MB)".into());
    }
    let mut bytes = Vec::with_capacity(meta.len() as usize);
    fs::File::open(&p)
        .and_then(|mut f| f.read_to_end(&mut bytes))
        .map_err(|e| e.to_string())?;
    if bytes.iter().take(8000).any(|&b| b == 0) {
        return Err("Binary files can't be opened in the editor".into());
    }
    String::from_utf8(bytes).map_err(|_| "File is not valid UTF-8 text".into())
}

#[tauri::command]
pub fn fs_write_file(state: State<ProjectState>, path: String, content: String) -> Result<(), String> {
    let p = state.check(&path)?;
    fs::write(&p, content).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn fs_create_file(state: State<ProjectState>, path: String) -> Result<String, String> {
    let p = state.check(&path)?;
    if p.exists() {
        return Err("A file or folder with that name already exists".into());
    }
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&p, "").map_err(|e| e.to_string())?;
    Ok(path_str(&p))
}

#[tauri::command]
pub fn fs_create_dir(state: State<ProjectState>, path: String) -> Result<String, String> {
    let p = state.check(&path)?;
    if p.exists() {
        return Err("A file or folder with that name already exists".into());
    }
    fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    Ok(path_str(&p))
}

#[tauri::command]
pub fn fs_rename(state: State<ProjectState>, from: String, to: String) -> Result<String, String> {
    let f = state.check(&from)?;
    let t = state.check(&to)?;
    if f == state.root()? {
        return Err("Can't rename the project folder".into());
    }
    if t.exists() {
        return Err("A file or folder with that name already exists".into());
    }
    fs::rename(&f, &t).map_err(|e| e.to_string())?;
    Ok(path_str(&t))
}

#[tauri::command]
pub fn fs_delete(state: State<ProjectState>, path: String) -> Result<(), String> {
    let p = state.check(&path)?;
    if p == state.root()? {
        return Err("Can't delete the project folder".into());
    }
    if p.is_dir() {
        fs::remove_dir_all(&p)
    } else {
        fs::remove_file(&p)
    }
    .map_err(|e| e.to_string())
}

fn walker(root: &Path) -> ignore::Walk {
    WalkBuilder::new(root)
        .hidden(false)
        .filter_entry(|e| e.file_name() != ".git")
        .build()
}

/// All files in the project (respecting .gitignore), relative to the root.
#[tauri::command]
pub async fn project_list_files(state: State<'_, ProjectState>) -> Result<Vec<String>, String> {
    let root = state.root()?;
    tauri::async_runtime::spawn_blocking(move || {
        walker(&root)
            .filter_map(|e| e.ok())
            .filter(|e| e.file_type().is_some_and(|t| t.is_file()))
            .filter_map(|e| {
                e.path()
                    .strip_prefix(&root)
                    .ok()
                    .map(|p| p.to_string_lossy().into_owned())
            })
            .take(MAX_LISTED_FILES)
            .collect()
    })
    .await
    .map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    path: String,
    rel: String,
    line: usize,
    column: usize,
    text: String,
}

#[tauri::command]
pub async fn project_search(
    state: State<'_, ProjectState>,
    query: String,
    case_sensitive: bool,
) -> Result<Vec<SearchMatch>, String> {
    const MAX_RESULTS: usize = 2_000;
    let root = state.root()?;
    if query.is_empty() {
        return Ok(vec![]);
    }
    tauri::async_runtime::spawn_blocking(move || {
        let needle = if case_sensitive { query.clone() } else { query.to_lowercase() };
        let mut out = Vec::new();
        for entry in walker(&root).filter_map(|e| e.ok()) {
            if !entry.file_type().is_some_and(|t| t.is_file()) {
                continue;
            }
            let Ok(meta) = entry.metadata() else { continue };
            if meta.len() > 2 * 1024 * 1024 {
                continue;
            }
            let Ok(file) = fs::File::open(entry.path()) else { continue };
            let rel = entry
                .path()
                .strip_prefix(&root)
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_default();
            for (i, line) in BufReader::new(file).lines().enumerate() {
                // Stops on the first non-UTF-8 line, which skips binary files.
                let Ok(line) = line else { break };
                let hay = if case_sensitive { line.clone() } else { line.to_lowercase() };
                if let Some(byte_col) = hay.find(&needle) {
                    let column = hay[..byte_col].chars().count() + 1;
                    let text: String = line.trim_end().chars().take(300).collect();
                    out.push(SearchMatch {
                        path: path_str(entry.path()),
                        rel: rel.clone(),
                        line: i + 1,
                        column,
                        text,
                    });
                    if out.len() >= MAX_RESULTS {
                        return out;
                    }
                }
            }
        }
        out
    })
    .await
    .map_err(|e| e.to_string())
}
