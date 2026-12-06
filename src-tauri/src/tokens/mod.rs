pub mod aws_credentials;
pub mod docker_config;
pub mod dotenv;
pub mod generic_file;
pub mod git_repo;
pub mod kube_config;
pub mod npmrc;
pub mod passwords_txt;
pub mod pypirc;
pub mod ssh_keypair;

use crate::domain::token::{TokenKind, TokenSpec};
use crate::error::Result;
use std::path::Path;

pub fn generate(spec: &TokenSpec) -> Result<GeneratedContent> {
    match spec.kind {
        TokenKind::AwsCredentials  => aws_credentials::generate(spec),
        TokenKind::Dotenv          => dotenv::generate(spec),
        TokenKind::SshKeypair      => ssh_keypair::generate(spec),
        TokenKind::GitRepo         => git_repo::generate(spec),
        TokenKind::PasswordsTxt    => passwords_txt::generate(spec),
        TokenKind::KubeConfig      => kube_config::generate(spec),
        TokenKind::DockerConfig    => docker_config::generate(spec),
        TokenKind::Npmrc           => npmrc::generate(spec),
        TokenKind::Pypirc          => pypirc::generate(spec),
        TokenKind::GenericFile     => generic_file::generate(spec),
    }
}

pub struct GeneratedContent {
    pub content: String,
    pub content_hash: String,
}

impl GeneratedContent {
    pub fn new(content: String) -> Self {
        let hash = blake3::hash(content.as_bytes()).to_hex().to_string();
        Self { content, content_hash: hash }
    }
}

pub fn expand_path(raw: &str) -> String {
    let raw = raw.trim();
    if raw == "~" || raw.starts_with("~/") {
        let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".into());
        format!("{}{}", home, &raw[1..])
    } else {
        raw.to_string()
    }
}

pub fn can_create_at(path: &Path) -> bool {
    let mut cur = path.parent();
    while let Some(p) = cur {
        if p.exists() {
            return is_writable(p);
        }
        cur = p.parent();
    }
    false
}

fn is_writable(path: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::ffi::OsStrExt;
        let Ok(c) = std::ffi::CString::new(path.as_os_str().as_bytes()) else { return false };
        unsafe { libc::access(c.as_ptr(), libc::W_OK) == 0 }
    }
    #[cfg(not(unix))]
    {
        let _ = path;
        true
    }
}

pub fn first_free(candidates: &[std::path::PathBuf]) -> Option<std::path::PathBuf> {
    candidates
        .iter()
        .find(|p| !p.exists() && can_create_at(p))
        .cloned()
}

pub fn deploy(spec: &TokenSpec) -> Result<GeneratedContent> {
    let path = Path::new(&spec.path);
    match spec.kind {
        TokenKind::GitRepo => git_repo::create(spec, path),
        _ => {
            let generated = generate(spec)?;
            write_to_disk(path, &generated.content, 0o600)?;
            Ok(generated)
        }
    }
}

pub fn remove_deployed(kind: &TokenKind, path: &str) -> bool {
    let p = Path::new(path);
    let result = match kind {
        TokenKind::GitRepo if p.is_dir() => std::fs::remove_dir_all(p),
        _ if p.is_file() => std::fs::remove_file(p),
        _ => return false,
    };
    match result {
        Ok(()) => true,
        Err(e) => {
            tracing::warn!("Could not remove {path}: {e}");
            false
        }
    }
}

pub fn missing_ancestors(path: &Path) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = path.parent();
    while let Some(p) = cur {
        if p.exists() || p.as_os_str().is_empty() {
            break;
        }
        out.push(p.display().to_string());
        cur = p.parent();
    }
    out
}

pub fn remove_empty_dirs(dirs: &[String]) -> usize {
    dirs.iter().filter(|d| std::fs::remove_dir(d).is_ok()).count()
}

pub fn write_to_disk(path: &Path, content: &str, mode: u32) -> Result<()> {
    use std::fs;
    #[cfg(unix)]
    use std::os::unix::fs::PermissionsExt;

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }

    fs::write(path, content)?;

    #[cfg(unix)]
    {
        let perms = fs::Permissions::from_mode(mode);
        fs::set_permissions(path, perms)?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn first_free_skips_existing_files() {
        let dir = std::env::temp_dir().join(format!("zhp-free-{}", uuid::Uuid::now_v7()));
        std::fs::create_dir_all(&dir).unwrap();
        let taken = dir.join("credentials");
        std::fs::write(&taken, "real secrets").unwrap();
        let picked = first_free(&[taken.clone(), dir.join("credentials.bak")]).unwrap();
        assert_eq!(picked, dir.join("credentials.bak"));
        assert_eq!(std::fs::read_to_string(&taken).unwrap(), "real secrets");
        assert!(first_free(&[taken]).is_none());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn tidies_only_folders_it_created_and_only_when_empty() {
        let root = std::env::temp_dir().join(format!("zhp-dirs-{}", uuid::Uuid::now_v7()));
        std::fs::create_dir_all(&root).unwrap();
        let file = root.join("a/b/c/token.txt");
        let created = missing_ancestors(&file);
        assert_eq!(created, [root.join("a/b/c"), root.join("a/b"), root.join("a")].iter().map(|p| p.display().to_string()).collect::<Vec<_>>());
        write_to_disk(&file, "x", 0o600).unwrap();
        std::fs::write(root.join("a/user-file"), "mine").unwrap();
        assert!(remove_deployed(&TokenKind::GenericFile, &file.display().to_string()));
        assert_eq!(remove_empty_dirs(&created), 2);
        assert!(root.join("a/user-file").exists());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn expands_home_prefix_only() {
        std::env::set_var("HOME", "/home/someone");
        assert_eq!(expand_path("~/.aws/credentials"), "/home/someone/.aws/credentials");
        assert_eq!(expand_path(" /etc/x "), "/etc/x");
        assert_eq!(expand_path("~other/x"), "~other/x");
    }
}
