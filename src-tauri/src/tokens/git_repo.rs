use crate::domain::token::TokenSpec;
use crate::error::{AppError, Result};
use rand::Rng;
use std::path::Path;

use super::aws_credentials::{gen_access_key_id, gen_secret_key};
use super::GeneratedContent;

pub struct RepoPlan {
    pub name: String,
    pub key_id: String,
    pub secret: String,
    pub db_password: String,
}

type Step<'a> = (&'a str, i64, Vec<(&'a str, Option<String>)>);

pub fn plan(spec: &TokenSpec) -> RepoPlan {
    let name = Path::new(&spec.path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("internal-tools")
        .to_string();
    let mut rng = rand::thread_rng();
    let db_password: String = (0..20)
        .map(|_| b"abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[rng.gen_range(0..56)] as char)
        .collect();
    RepoPlan { name, key_id: gen_access_key_id(), secret: gen_secret_key(), db_password }
}

pub fn generate(spec: &TokenSpec) -> Result<GeneratedContent> {
    let p = plan(spec);
    Ok(GeneratedContent::new(manifest(&p)))
}

fn manifest(p: &RepoPlan) -> String {
    format!("{}:{}:{}", p.name, p.key_id, p.secret)
}

fn git_err(e: git2::Error) -> AppError {
    AppError::Other(format!("git: {}", e.message()))
}

pub fn create(spec: &TokenSpec, path: &Path) -> Result<GeneratedContent> {
    use git2::{IndexAddOption, Repository, Signature, Time};

    let p = plan(spec);
    std::fs::create_dir_all(path)?;
    let repo = Repository::init(path).map_err(git_err)?;

    let now = time::OffsetDateTime::now_utc().unix_timestamp();
    let day = 86_400;
    let readme = format!(
        "# {name}\n\nDeployment helpers for the internal API.\n\n## Usage\n\n```sh\n./deploy.sh staging\n```\n\nCredentials come from the environment. Ask ops for access.\n",
        name = p.name
    );
    let deploy_v1 = "#!/usr/bin/env bash\nset -euo pipefail\n\nTARGET=${1:-staging}\nrsync -az ./build/ \"deploy@${TARGET}.internal:/srv/api/\"\n".to_string();
    let deploy_v2 = "#!/usr/bin/env bash\nset -euo pipefail\n\nTARGET=${1:-staging}\n: \"${AWS_ACCESS_KEY_ID:?set AWS_ACCESS_KEY_ID}\"\nrsync -az --delete ./build/ \"deploy@${TARGET}.internal:/srv/api/\"\n".to_string();
    let prod_env = format!(
        "AWS_ACCESS_KEY_ID={}\nAWS_SECRET_ACCESS_KEY={}\nAWS_DEFAULT_REGION=eu-central-1\nDATABASE_URL=postgres://api:{}@db-prod.internal:5432/api\n",
        p.key_id, p.secret, p.db_password
    );

    let steps: Vec<Step> = vec![
        ("Initial commit", 41, vec![("README.md", Some(readme)), (".gitignore", Some("build/\nnode_modules/\n".into()))]),
        ("Add deploy script", 38, vec![("deploy.sh", Some(deploy_v1))]),
        ("Add production config", 30, vec![("config/production.env", Some(prod_env))]),
        ("Move secrets to environment variables", 29, vec![("config/production.env", None), ("deploy.sh", Some(deploy_v2.clone()))]),
        ("Use --delete when syncing build", 12, vec![("deploy.sh", Some(deploy_v2.replace("rsync -az --delete", "rsync -az --delete --exclude .env")))]),
    ];

    for (message, days_ago, files) in steps {
        for (rel, content) in &files {
            let full = path.join(rel);
            match content {
                Some(c) => {
                    if let Some(parent) = full.parent() {
                        std::fs::create_dir_all(parent)?;
                    }
                    std::fs::write(&full, c)?;
                }
                None => {
                    let _ = std::fs::remove_file(&full);
                    if let Some(parent) = full.parent() {
                        let _ = std::fs::remove_dir(parent);
                    }
                }
            }
        }

        let mut index = repo.index().map_err(git_err)?;
        index.add_all(["*"].iter(), IndexAddOption::DEFAULT, None).map_err(git_err)?;
        index.update_all(["*"].iter(), None).map_err(git_err)?;
        index.write().map_err(git_err)?;
        let tree_id = index.write_tree().map_err(git_err)?;
        let tree = repo.find_tree(tree_id).map_err(git_err)?;

        let jitter = rand::thread_rng().gen_range(0..6 * 3600);
        let when = Time::new(now - days_ago * day + jitter, 60);
        let sig = Signature::new("deploy-bot", "deploy-bot@internal.example", &when).map_err(git_err)?;

        let parent = repo.head().ok().and_then(|h| h.peel_to_commit().ok());
        let parents: Vec<&git2::Commit> = parent.iter().collect();
        repo.commit(Some("HEAD"), &sig, &sig, message, &tree, &parents).map_err(git_err)?;
    }

    Ok(GeneratedContent::new(manifest(&p)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::token::{Severity, TokenKind};

    #[test]
    fn builds_repo_with_secret_only_in_history() {
        let dir = std::env::temp_dir().join(format!("zhp-git-{}", uuid::Uuid::now_v7()));
        let spec = TokenSpec {
            kind: TokenKind::GitRepo,
            path: dir.display().to_string(),
            display_name: None,
            metadata: serde_json::json!({}),
            severity: Severity::Warn,
            callback_url: None,
        };
        create(&spec, &dir).expect("repo created");

        let repo = git2::Repository::open(&dir).unwrap();
        let mut walk = repo.revwalk().unwrap();
        walk.push_head().unwrap();
        assert_eq!(walk.count(), 5);
        assert!(!dir.join("config/production.env").exists());

        let leaked = repo
            .revparse_single("HEAD~2:config/production.env")
            .and_then(|o| o.peel_to_blob())
            .expect("secret still reachable in history");
        let text = String::from_utf8_lossy(leaked.content());
        assert!(text.contains("AWS_ACCESS_KEY_ID=AKIA"));

        std::fs::remove_dir_all(&dir).unwrap();
    }
}
